import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
  type QueryConstraint,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  getLeaderboardWindowStartMs,
  isPlayerOnline,
  matchesPlayerSearch,
  normalizePlayerSearchQuery,
  sortPlayerSearchResults,
} from '../chess/hardening';
import { DEFAULT_EVENTS_CONFIG } from '../chess/shop';
import {
  CREATOR_MONTHLY_COINS,
  CREATOR_MONTHLY_GEMS,
  canClaimCreatorMonthlyStipend,
  getCurrentUtcMonthKey,
} from '../chess/creatorTick';
import type {
  ActiveEventsConfig,
  AdminLogDoc,
  AnnouncementDoc,
  ChessGameDoc,
  FriendRequestDoc,
  FriendshipDoc,
  NotificationDoc,
  ReportDoc,
  UserPublicProfile,
} from '../chess/types';
import { computeWinStreakLeaderboard, type WinStreakEntry } from '../chess/winStreak';

export const LEADERBOARD_PAGE_SIZE = 20;

export interface LeaderboardPageResult {
  players: UserPublicProfile[];
  lastCursor: DocumentSnapshot | null;
  hasMore: boolean;
}

/**
 * Paginated leaderboard query (limit 20, cursor-based, zero realtime snapshots).
 * Weekly and Monthly views automatically reset using UTC timestamp boundaries (no manual reset).
 */
export async function fetchLeaderboardPage(options: {
  scope: 'global' | 'weekly' | 'monthly' | 'country';
  country?: string;
  cursor?: DocumentSnapshot | null;
}): Promise<LeaderboardPageResult> {
  const { scope, country, cursor } = options;
  const windowStartMs = getLeaderboardWindowStartMs(scope);

  try {
    const constraints: QueryConstraint[] = [where('status', '==', 'active')];
    if (scope === 'country' && country && country !== 'ALL') {
      constraints.push(where('country', '==', country));
    }

    if (windowStartMs !== null) {
      // Automatic timestamp-scoped weekly/monthly reset query
      const startTs = Timestamp.fromMillis(windowStartMs);
      constraints.push(
        where('lastRatedAt', '>=', startTs),
        orderBy('lastRatedAt', 'desc'),
        orderBy('rating', 'desc'),
      );
    } else {
      constraints.push(orderBy('rating', 'desc'));
    }

    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    constraints.push(limit(LEADERBOARD_PAGE_SIZE + 1));

    const snap = await getDocs(query(collection(db, 'users'), ...constraints));
    const hasMore = snap.docs.length > LEADERBOARD_PAGE_SIZE;
    const pageDocs = hasMore ? snap.docs.slice(0, LEADERBOARD_PAGE_SIZE) : snap.docs;
    const players = pageDocs
      .map((d) => d.data() as UserPublicProfile)
      .sort((a, b) => b.rating - a.rating);

    return {
      players,
      lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch {
    // Graceful fallback if composite index is still building: still strictly paginated at limit(20)
    try {
      const fallbackConstraints: QueryConstraint[] = [where('status', '==', 'active')];
      if (scope === 'country' && country && country !== 'ALL') {
        fallbackConstraints.push(where('country', '==', country));
      }
      if (cursor) {
        fallbackConstraints.push(startAfter(cursor));
      }
      fallbackConstraints.push(limit(LEADERBOARD_PAGE_SIZE + 1));
      const snap = await getDocs(query(collection(db, 'users'), ...fallbackConstraints));
      const hasMore = snap.docs.length > LEADERBOARD_PAGE_SIZE;
      const pageDocs = hasMore ? snap.docs.slice(0, LEADERBOARD_PAGE_SIZE) : snap.docs;

      const list = pageDocs
        .map((d) => d.data() as UserPublicProfile)
        .filter((p) => {
          if (windowStartMs === null) return true;
          const ratedMs =
            (p.lastRatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ??
            (p.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ??
            0;
          return ratedMs >= windowStartMs;
        })
        .sort((a, b) => b.rating - a.rating);

      return {
        players: list,
        lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
        hasMore,
      };
    } catch {
      return { players: [], lastCursor: null, hasMore: false };
    }
  }
}

/**
 * Computes the winning streak leaderboard from completed public matches.
 * Uses only existing read rules (no Firestore schema or rules changes).
 */
export async function fetchWinStreakLeaderboard(): Promise<WinStreakEntry[]> {
  let games: ChessGameDoc[] = [];
  try {
    const snap = await getDocs(
      query(
        collection(db, 'games'),
        where('visibility', '==', 'public'),
        where('status', '==', 'completed'),
        limit(200),
      ),
    );
    games = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChessGameDoc, 'id'>) }));
  } catch {
    try {
      const snap = await getDocs(
        query(collection(db, 'games'), where('visibility', '==', 'public'), limit(200)),
      );
      games = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ChessGameDoc, 'id'>) }))
        .filter((g) => g.status === 'completed');
    } catch {
      return [];
    }
  }

  let profiles: UserPublicProfile[] = [];
  try {
    const usersSnap = await getDocs(
      query(collection(db, 'users'), where('status', '==', 'active'), limit(100)),
    );
    profiles = usersSnap.docs.map((d) => d.data() as UserPublicProfile);
  } catch {
    // Non-fatal: streak entries can still render names from game docs
  }

  return computeWinStreakLeaderboard(games, profiles);
}

export async function searchPlayerByUsername(rawQuery: string): Promise<UserPublicProfile[]> {
  const normalized = normalizePlayerSearchQuery(rawQuery);
  if (!normalized.valid) return [];

  const found = new Map<string, UserPublicProfile>();
  let succeededCount = 0;
  let lastError: unknown = null;

  const addUser = (data: UserPublicProfile | undefined) => {
    if (data && data.uid && !found.has(data.uid)) {
      found.set(data.uid, data);
    }
  };

  // 1) Exact handle lookup via usernames/{handle} -> users/{uid} (signed-in only per firestore.rules).
  // Works for online, offline, older accounts missing usernameLower, and even suspended/banned handles.
  const exactTask =
    auth.currentUser && normalized.handleClean.length >= 2
      ? (async () => {
          const unameSnap = await getDoc(doc(db, 'usernames', normalized.handleClean));
          succeededCount += 1;
          if (!unameSnap.exists()) return;
          const uid = (unameSnap.data() as { uid?: string }).uid;
          if (!uid) return;
          const userSnap = await getDoc(doc(db, 'users', uid));
          if (userSnap.exists()) {
            addUser(userSnap.data() as UserPublicProfile);
          }
        })().catch((err) => {
          lastError = err;
        })
      : Promise.resolve();

  // 2) Active-status username prefix query (uses existing composite index)
  const prefixTask =
    normalized.handleClean.length >= 2
      ? (async () => {
          const prefixSnap = await getDocs(
            query(
              collection(db, 'users'),
              where('status', '==', 'active'),
              where('usernameLower', '>=', normalized.handleClean),
              where('usernameLower', '<=', `${normalized.handleClean}\uf8ff`),
              limit(20),
            ),
          );
          succeededCount += 1;
          for (const d of prefixSnap.docs) {
            addUser(d.data() as UserPublicProfile);
          }
        })().catch((err) => {
          lastError = err;
        })
      : Promise.resolve();

  await Promise.all([exactTask, prefixTask]);

  // 3) Bounded display-name / substring fallback when needed (keeps normal @username lookups to 1-2 reads)
  if (found.size === 0 || normalized.needsNameFallback) {
    try {
      const scanSnap = await getDocs(
        query(collection(db, 'users'), where('status', '==', 'active'), limit(100)),
      );
      succeededCount += 1;
      for (const d of scanSnap.docs) {
        const u = d.data() as UserPublicProfile;
        if (matchesPlayerSearch(u, normalized)) {
          addUser(u);
        }
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (found.size === 0 && succeededCount === 0 && lastError) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Unable to search players right now.');
  }

  return sortPlayerSearchResults(Array.from(found.values()), normalized).slice(0, 20);
}

export async function fetchActivePlayers(excludeUid?: string): Promise<UserPublicProfile[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'users'), where('status', '==', 'active'), limit(20)),
    );
    return snap.docs
      .map((d) => d.data() as UserPublicProfile)
      .filter((u) => u.uid !== excludeUid)
      .sort(
        (a, b) =>
          Number(Boolean(b.verified)) - Number(Boolean(a.verified)) ||
          Number(isPlayerOnline(b.isOnline, b.lastSeenAt)) -
            Number(isPlayerOnline(a.isOnline, a.lastSeenAt)) ||
          b.rating - a.rating,
      );
  } catch {
    return [];
  }
}

export async function cancelFriendRequest(requestId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendRequests', requestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `friendRequests/${requestId}`);
  }
}

async function checkExistingRelationshipState(
  myUid: string,
  targetUid: string,
  friendshipId: string,
  reqId: string,
  reverseReqId: string,
): Promise<{
  isAlreadyFriends: boolean;
  existingStatus: string | null;
  reverseStatus: string | null;
}> {
  try {
    const [friendSnap, existingSnap, reverseSnap] = await Promise.all([
      getDoc(doc(db, 'friendships', friendshipId)),
      getDoc(doc(db, 'friendRequests', reqId)),
      getDoc(doc(db, 'friendRequests', reverseReqId)),
    ]);
    return {
      isAlreadyFriends: friendSnap.exists(),
      existingStatus: existingSnap.exists()
        ? ((existingSnap.data() as { status?: string }).status ?? null)
        : null,
      reverseStatus: reverseSnap.exists()
        ? ((reverseSnap.data() as { status?: string }).status ?? null)
        : null,
    };
  } catch {
    // Fallback to scoped allow-list queries if direct missing-doc getDoc is blocked
    const [friendListSnap, outgoingSnap, incomingSnap] = await Promise.all([
      getDocs(query(collection(db, 'friendships'), where('uids', 'array-contains', myUid), limit(50))).catch(
        () => null,
      ),
      getDocs(query(collection(db, 'friendRequests'), where('fromUid', '==', myUid), limit(50))).catch(
        () => null,
      ),
      getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', myUid), limit(50))).catch(
        () => null,
      ),
    ]);

    const isAlreadyFriends = Boolean(
      friendListSnap?.docs.some((d) => {
        const data = d.data() as { uids?: string[] };
        return Array.isArray(data.uids) && data.uids.includes(targetUid);
      }),
    );
    const outgoingDoc = outgoingSnap?.docs.find(
      (d) => (d.data() as { toUid?: string }).toUid === targetUid,
    );
    const incomingDoc = incomingSnap?.docs.find(
      (d) => (d.data() as { fromUid?: string }).fromUid === targetUid,
    );

    return {
      isAlreadyFriends,
      existingStatus: outgoingDoc ? ((outgoingDoc.data() as { status?: string }).status ?? null) : null,
      reverseStatus: incomingDoc ? ((incomingDoc.data() as { status?: string }).status ?? null) : null,
    };
  }
}

export async function sendFriendRequest(
  me: UserPublicProfile,
  target: UserPublicProfile,
): Promise<void> {
  if (me.uid === target.uid) {
    throw new Error('You cannot add yourself as a friend.');
  }
  const reqId = `${me.uid}_${target.uid}`;
  const reverseReqId = `${target.uid}_${me.uid}`;
  const [uidA, uidB] = [me.uid, target.uid].sort();
  const friendshipId = `${uidA}_${uidB}`;

  try {
    const state = await checkExistingRelationshipState(
      me.uid,
      target.uid,
      friendshipId,
      reqId,
      reverseReqId,
    );

    if (state.isAlreadyFriends) {
      throw new Error(`You are already friends with @${target.username}.`);
    }
    if (state.reverseStatus === 'pending') {
      throw new Error(`@${target.username} already sent you a friend request — check incoming requests!`);
    }
    if (state.existingStatus === 'pending') {
      throw new Error(`Friend request already sent to @${target.username}.`);
    }

    const reqRef = doc(db, 'friendRequests', reqId);
    const now = serverTimestamp();
    const batch = writeBatch(db);

    if (state.existingStatus === 'rejected') {
      batch.update(reqRef, {
        fromUsername: me.username,
        toUsername: target.username,
        status: 'pending',
        updatedAt: now,
      });
    } else {
      if (state.existingStatus !== null) {
        await deleteDoc(reqRef).catch(() => {});
      }
      batch.set(reqRef, {
        fromUid: me.uid,
        fromUsername: me.username,
        toUid: target.uid,
        toUsername: target.username,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });
    }

    const notifRef = doc(collection(db, 'notifications'));
    batch.set(notifRef, {
      toUid: target.uid,
      fromUid: me.uid,
      type: 'friend_request',
      title: 'New friend request',
      body: `${me.username} wants to connect with you on IND Chess.`,
      linkGameId: '',
      read: false,
      createdAt: now,
    });
    await batch.commit();
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already') ||
        error.message.includes('cannot add') ||
        error.message.includes('pending'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `friendRequests/${reqId}`);
  }
}

export async function respondFriendRequest(
  req: FriendRequestDoc,
  accept: boolean,
): Promise<void> {
  const batch = writeBatch(db);
  const now = serverTimestamp();
  const reqRef = doc(db, 'friendRequests', req.id);

  batch.update(reqRef, {
    status: accept ? 'accepted' : 'rejected',
    updatedAt: now,
  });

  if (accept) {
    const [uidA, uidB] = [req.fromUid, req.toUid].sort();
    const isFromFirst = uidA === req.fromUid;
    const friendshipId = `${uidA}_${uidB}`;
    batch.set(doc(db, 'friendships', friendshipId), {
      uids: [uidA, uidB],
      uidA,
      uidB,
      usernameA: isFromFirst ? req.fromUsername : req.toUsername,
      usernameB: isFromFirst ? req.toUsername : req.fromUsername,
      createdAt: now,
    });
    const confirmNotifRef = doc(collection(db, 'notifications'));
    batch.set(confirmNotifRef, {
      toUid: req.fromUid,
      fromUid: req.toUid,
      type: 'announcement',
      title: 'Friend request accepted',
      body: `@${req.toUsername} accepted your friend request on IND Chess.`,
      linkGameId: '',
      read: false,
      createdAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `friendRequests/${req.id}`);
  }
}

export async function respondFriendRequestByUsers(
  myUid: string,
  fromUid: string,
  accept: boolean,
): Promise<{ status: 'accepted' | 'rejected' | 'not_pending' }> {
  const reqId = `${fromUid}_${myUid}`;
  const snap = await getDoc(doc(db, 'friendRequests', reqId));
  if (!snap.exists()) {
    return { status: 'not_pending' };
  }
  const data = snap.data() as Omit<FriendRequestDoc, 'id'>;
  if (data.status !== 'pending' || data.toUid !== myUid) {
    return { status: 'not_pending' };
  }
  await respondFriendRequest({ id: snap.id, ...data }, accept);
  return { status: accept ? 'accepted' : 'rejected' };
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendships', friendshipId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `friendships/${friendshipId}`);
  }
}

export async function fetchSocialCounts(uid: string): Promise<{
  friendsCount: number;
  pendingRequestsCount: number;
}> {
  try {
    const [friendsCountSnap, pendingCountSnap] = await Promise.all([
      getCountFromServer(query(collection(db, 'friendships'), where('uids', 'array-contains', uid))),
      getCountFromServer(
        query(
          collection(db, 'friendRequests'),
          where('toUid', '==', uid),
          where('status', '==', 'pending'),
        ),
      ),
    ]);
    return {
      friendsCount: friendsCountSnap.data().count,
      pendingRequestsCount: pendingCountSnap.data().count,
    };
  } catch {
    try {
      const [friendsSnap, pendingSnap] = await Promise.all([
        getDocs(query(collection(db, 'friendships'), where('uids', 'array-contains', uid), limit(50))),
        getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', uid), limit(30))),
      ]);
      const pendingRequestsCount = pendingSnap.docs.filter(
        (d) => (d.data() as { status?: string }).status === 'pending',
      ).length;
      return {
        friendsCount: friendsSnap.size,
        pendingRequestsCount,
      };
    } catch {
      return { friendsCount: 0, pendingRequestsCount: 0 };
    }
  }
}

export async function fetchFriendsAndRequests(uid: string): Promise<{
  friends: (FriendshipDoc & { peerProfile?: UserPublicProfile })[];
  incoming: FriendRequestDoc[];
  outgoing: FriendRequestDoc[];
}> {
  try {
    const [friendSnap, incSnap, outSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'friendships'),
          where('uids', 'array-contains', uid),
          orderBy('createdAt', 'desc'),
          limit(25),
        ),
      ).catch(() =>
        getDocs(query(collection(db, 'friendships'), where('uids', 'array-contains', uid), limit(25))),
      ),
      getDocs(
        query(
          collection(db, 'friendRequests'),
          where('toUid', '==', uid),
          where('status', '==', 'pending'),
          orderBy('createdAt', 'desc'),
          limit(20),
        ),
      ).catch(() =>
        getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', uid), limit(25))),
      ),
      getDocs(
        query(
          collection(db, 'friendRequests'),
          where('fromUid', '==', uid),
          where('status', '==', 'pending'),
          orderBy('createdAt', 'desc'),
          limit(20),
        ),
      ).catch(() =>
        getDocs(query(collection(db, 'friendRequests'), where('fromUid', '==', uid), limit(25))),
      ),
    ]);

    const friendships = friendSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<FriendshipDoc, 'id'>),
    }));

    const enriched = await Promise.all(
      friendships.map(async (f) => {
        const peerUid = f.uidA === uid ? f.uidB : f.uidA;
        try {
          const snap = await getDoc(doc(db, 'users', peerUid));
          return {
            ...f,
            peerProfile: snap.exists() ? (snap.data() as UserPublicProfile) : undefined,
          };
        } catch {
          return f;
        }
      }),
    );

    const incoming = incSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequestDoc, 'id'>) }))
      .filter((r) => r.status === 'pending');
    const outgoing = outSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequestDoc, 'id'>) }))
      .filter((r) => r.status === 'pending');

    return { friends: enriched, incoming, outgoing };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'friendships');
  }
}

export async function sendMatchInviteNotification(
  me: UserPublicProfile,
  targetUid: string,
  gameId: string,
  roomCode: string,
  timeControl: string,
): Promise<void> {
  if (!targetUid || me.uid === targetUid) {
    throw new Error('Cannot send a match challenge to yourself.');
  }
  try {
    await addDoc(collection(db, 'notifications'), {
      toUid: targetUid,
      fromUid: me.uid,
      type: 'match_invite',
      title: `Match challenge from ${me.username}`,
      body: `Join room ${roomCode} (${timeControl}) to play.`,
      linkGameId: gameId,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'notifications');
  }
}

export interface NotificationsPageResult {
  notifications: NotificationDoc[];
  lastCursor: DocumentSnapshot | null;
  hasMore: boolean;
}

/** Ordered + cursor-paginated one-time fetch for notifications */
export async function fetchNotificationsPage(
  uid: string,
  options?: { pageLimit?: number; cursor?: DocumentSnapshot | null },
): Promise<NotificationsPageResult> {
  const pageLimit = options?.pageLimit ?? 20;
  const cursor = options?.cursor ?? null;
  try {
    const constraints: QueryConstraint[] = [
      where('toUid', '==', uid),
      orderBy('createdAt', 'desc'),
    ];
    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    constraints.push(limit(pageLimit + 1));

    const snap = await getDocs(query(collection(db, 'notifications'), ...constraints));
    const hasMore = snap.docs.length > pageLimit;
    const pageDocs = hasMore ? snap.docs.slice(0, pageLimit) : snap.docs;
    return {
      notifications: pageDocs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) })),
      lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch {
    try {
      const snap = await getDocs(
        query(collection(db, 'notifications'), where('toUid', '==', uid), limit(pageLimit)),
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) }))
        .sort((a, b) => {
          const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          return tb - ta;
        });
      return { notifications: list, lastCursor: null, hasMore: false };
    } catch {
      return { notifications: [], lastCursor: null, hasMore: false };
    }
  }
}

export async function fetchNotifications(
  uid: string,
  pageLimit: number = 20,
): Promise<NotificationDoc[]> {
  const res = await fetchNotificationsPage(uid, { pageLimit });
  return res.notifications;
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of ids.slice(0, 25)) {
      batch.update(doc(db, 'notifications', id), { read: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export async function deleteNotification(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notifications', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `notifications/${id}`);
  }
}

/** Deletes 1v1 challenge/rematch notifications whose game room was aborted, completed, filled, or >20m stale */
export async function cleanupStaleChallengeNotifications(
  myUid: string,
  notifications: NotificationDoc[],
): Promise<string[]> {
  const challengeNotifs = notifications.filter(
    (n) => (n.type === 'match_invite' || n.type === 'rematch') && n.linkGameId,
  );
  if (challengeNotifs.length === 0) return [];

  const staleIds: string[] = [];
  const nowMs = Date.now();
  const STALE_CHALLENGE_MS = 20 * 60 * 1000;

  await Promise.all(
    challengeNotifs.slice(0, 15).map(async (n) => {
      try {
        const gameSnap = await getDoc(doc(db, 'games', n.linkGameId));
        if (!gameSnap.exists()) {
          staleIds.push(n.id);
          return;
        }
        const g = gameSnap.data() as {
          status?: string;
          participantUids?: string[];
          updatedAt?: { toMillis?: () => number };
          createdAt?: { toMillis?: () => number };
        };
        if (g.status === 'aborted' || g.status === 'completed') {
          staleIds.push(n.id);
          return;
        }
        if (
          g.status === 'active' &&
          (!Array.isArray(g.participantUids) || !g.participantUids.includes(myUid))
        ) {
          staleIds.push(n.id);
          return;
        }
        const gameMs =
          g.updatedAt?.toMillis?.() ||
          g.createdAt?.toMillis?.() ||
          (n.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ||
          0;
        if (gameMs > 0 && nowMs - gameMs > STALE_CHALLENGE_MS && g.status === 'waiting') {
          staleIds.push(n.id);
        }
      } catch {
        // Ignore read failures on individual rooms
      }
    }),
  );

  if (staleIds.length > 0) {
    try {
      const batch = writeBatch(db);
      staleIds.forEach((id) => batch.delete(doc(db, 'notifications', id)));
      await batch.commit();
    } catch {
      // Non-fatal cleanup
    }
  }
  return staleIds;
}

export async function recordPuzzleAttemptToCloud(
  profile: UserPublicProfile,
  payload: {
    puzzleId: string;
    category: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced' | 'Master';
    solved: boolean;
    hintsUsed: number;
    ratingDelta: number;
    dailyStreak?: {
      dailyPuzzleStreak: number;
      bestDailyPuzzleStreak: number;
      lastDailyPuzzleDate: string;
    };
  },
): Promise<void> {
  const clampedDelta = Math.max(-40, Math.min(40, Math.round(payload.ratingDelta)));
  const now = serverTimestamp();
  try {
    const batch = writeBatch(db);
    const attemptRef = doc(collection(db, 'puzzleAttempts'));
    batch.set(attemptRef, {
      uid: profile.uid,
      puzzleId: payload.puzzleId,
      category: payload.category,
      difficulty: payload.difficulty,
      solved: payload.solved,
      hintsUsed: Math.min(20, Math.max(0, payload.hintsUsed)),
      ratingDelta: clampedDelta,
      createdAt: now,
    });
    const userUpdates: Record<string, unknown> = {
      puzzleRating: Math.min(3500, Math.max(100, profile.puzzleRating + clampedDelta)),
      puzzleStreak: payload.solved ? profile.puzzleStreak + 1 : 0,
      puzzlesSolved: profile.puzzlesSolved + (payload.solved ? 1 : 0),
      updatedAt: now,
    };
    if (payload.solved && payload.dailyStreak) {
      const currentCloudStreak = Math.max(0, Math.floor(profile.dailyPuzzleStreak ?? 0));
      const safeStreak = Math.min(
        currentCloudStreak + 1,
        Math.max(0, Math.floor(payload.dailyStreak.dailyPuzzleStreak)),
      );
      userUpdates.dailyPuzzleStreak = safeStreak;
      userUpdates.bestDailyPuzzleStreak = Math.max(
        safeStreak,
        Math.floor(profile.bestDailyPuzzleStreak ?? 0),
        Math.floor(payload.dailyStreak.bestDailyPuzzleStreak),
      );
      userUpdates.lastDailyPuzzleDate = payload.dailyStreak.lastDailyPuzzleDate;
    }
    batch.update(doc(db, 'users', profile.uid), userUpdates);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'puzzleAttempts');
  }
}

export async function submitAbuseReport(payload: {
  reporterUid: string;
  reportedUid: string;
  gameId: string;
  category: ReportDoc['category'];
  details: string;
}): Promise<void> {
  const cleanDetails = payload.details.trim().slice(0, 600);
  if (cleanDetails.length < 5) {
    throw new Error('Please provide at least 5 characters of details.');
  }
  const now = serverTimestamp();
  try {
    await addDoc(collection(db, 'reports'), {
      reporterUid: payload.reporterUid,
      reportedUid: payload.reportedUid.slice(0, 128),
      gameId: payload.gameId.slice(0, 128),
      category: payload.category,
      details: cleanDetails,
      status: 'open',
      resolutionNote: '',
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'reports');
  }
}

export async function fetchPublishedAnnouncements(): Promise<AnnouncementDoc[]> {
  try {
    const q = query(
      collection(db, 'announcements'),
      where('published', '==', true),
      orderBy('createdAt', 'desc'),
      limit(10),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementDoc, 'id'>) }));
  } catch {
    try {
      const q = query(collection(db, 'announcements'), where('published', '==', true), limit(10));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementDoc, 'id'>) }))
        .sort((a, b) => {
          const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          return tb - ta;
        });
    } catch {
      return [];
    }
  }
}

// --- Admin Operations (Enforced Server-Side by firestore.rules isAdmin()) ---

export async function fetchAdminDashboardData(): Promise<{
  users: UserPublicProfile[];
  reports: ReportDoc[];
  announcements: AnnouncementDoc[];
  logs: AdminLogDoc[];
}> {
  try {
    const [uSnap, rSnap, aSnap, lSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(20))).catch(() =>
        getDocs(query(collection(db, 'users'), limit(20))),
      ),
      getDocs(query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(20))).catch(() =>
        getDocs(query(collection(db, 'reports'), limit(20))),
      ),
      getDocs(query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(20))).catch(
        () => getDocs(query(collection(db, 'announcements'), limit(20))),
      ),
      getDocs(query(collection(db, 'adminLogs'), orderBy('createdAt', 'desc'), limit(20))).catch(() =>
        getDocs(query(collection(db, 'adminLogs'), limit(20))),
      ),
    ]);
    return {
      users: uSnap.docs.map((d) => d.data() as UserPublicProfile),
      reports: rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportDoc, 'id'>) })),
      announcements: aSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementDoc, 'id'>) })),
      logs: lSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminLogDoc, 'id'>) })),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin');
  }
}

export async function adminSetUserStatus(
  adminUid: string,
  targetUid: string,
  status: 'active' | 'suspended' | 'banned',
): Promise<void> {
  const now = serverTimestamp();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUid), { status, updatedAt: now });
    batch.set(doc(collection(db, 'adminLogs')), {
      adminUid,
      action: `USER_${status.toUpperCase()}`,
      targetId: targetUid,
      summary: `Set account status of ${targetUid} to ${status}.`,
      createdAt: now,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminSetUserVerified(
  adminUid: string,
  targetUid: string,
  verified: boolean,
): Promise<void> {
  const now = serverTimestamp();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUid), { verified, updatedAt: now });
    batch.set(doc(collection(db, 'adminLogs')), {
      adminUid,
      action: verified ? 'USER_VERIFIED' : 'USER_UNVERIFIED',
      targetId: targetUid,
      summary: `${verified ? 'Granted' : 'Removed'} verified blue tick for ${targetUid}.`,
      createdAt: now,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminSetUserCreatorTick(
  adminUid: string,
  adminName: string,
  targetUid: string,
  enabled: boolean,
): Promise<{ coinsGranted: number; gemsGranted: number }> {
  const now = serverTimestamp();
  const nowMs = Date.now();
  const currentMonth = getCurrentUtcMonthKey(nowMs);
  let coinsGranted = 0;
  let gemsGranted = 0;

  try {
    await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', targetUid);
      const privRef = doc(db, 'userPrivate', targetUid);
      const [userSnap, privSnap] = await Promise.all([tx.get(userRef), tx.get(privRef)]);
      if (!userSnap.exists()) {
        throw new Error('Target player profile not found.');
      }

      const userData = userSnap.data() as UserPublicProfile;
      const privData = privSnap.exists() ? (privSnap.data() as { walletCoins?: number; walletGems?: number }) : null;
      const prevClaimAtMs =
        (userData.lastCreatorClaimAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;

      const shouldGrantInitial =
        enabled &&
        canClaimCreatorMonthlyStipend({
          creatorTick: true,
          lastCreatorClaimMonth: userData.lastCreatorClaimMonth,
          lastCreatorClaimAtMs: prevClaimAtMs,
          nowMs,
        });

      const baseUserCoins = typeof userData.coins === 'number' ? userData.coins : 0;
      const baseUserGems = typeof userData.gems === 'number' ? userData.gems : 0;
      const basePrivCoins = typeof privData?.walletCoins === 'number' ? privData.walletCoins : 0;
      const basePrivGems = typeof privData?.walletGems === 'number' ? privData.walletGems : 0;

      if (shouldGrantInitial) {
        coinsGranted = CREATOR_MONTHLY_COINS;
        gemsGranted = CREATOR_MONTHLY_GEMS;
        const nextUserCoins = Math.min(10_000_000, Math.max(baseUserCoins, basePrivCoins) + CREATOR_MONTHLY_COINS);
        const nextUserGems = Math.min(1_000_000, Math.max(baseUserGems, basePrivGems) + CREATOR_MONTHLY_GEMS);

        tx.update(userRef, {
          creatorTick: true,
          creatorTickGrantedAt: userData.creatorTickGrantedAt ?? now,
          lastCreatorClaimMonth: currentMonth,
          lastCreatorClaimAt: now,
          coins: nextUserCoins,
          gems: nextUserGems,
          lastEconomyUpdate: now,
          updatedAt: now,
        });

        if (privSnap.exists()) {
          tx.update(privRef, {
            walletCoins: nextUserCoins,
            walletGems: nextUserGems,
            updatedAt: now,
          });
        }

        if (targetUid !== adminUid) {
          const cleanAdminName = (adminName || 'Admin').slice(0, 60);
          tx.set(doc(collection(db, 'economy_logs')), {
            adminId: adminUid,
            adminName: cleanAdminName,
            targetUid,
            targetUsername: userData.username,
            type: 'coins',
            action: 'add',
            amount: CREATOR_MONTHLY_COINS,
            reason: `Content Creator Tick monthly stipend (${currentMonth})`,
            oldBalance: baseUserCoins,
            newBalance: nextUserCoins,
            createdAt: now,
          });
          tx.set(doc(collection(db, 'economy_logs')), {
            adminId: adminUid,
            adminName: cleanAdminName,
            targetUid,
            targetUsername: userData.username,
            type: 'gems',
            action: 'add',
            amount: CREATOR_MONTHLY_GEMS,
            reason: `Content Creator Tick monthly stipend (${currentMonth})`,
            oldBalance: baseUserGems,
            newBalance: nextUserGems,
            createdAt: now,
          });
          tx.set(doc(collection(db, `users/${targetUid}/economyLog`)), {
            adminId: adminUid,
            adminName: cleanAdminName,
            targetUid,
            targetUsername: userData.username,
            type: 'coins',
            action: 'add',
            amount: CREATOR_MONTHLY_COINS,
            reason: `Content Creator Tick stipend (${currentMonth})`,
            oldBalance: baseUserCoins,
            newBalance: nextUserCoins,
            createdAt: now,
          });
          tx.set(doc(collection(db, 'notifications')), {
            toUid: targetUid,
            fromUid: adminUid,
            type: 'announcement',
            title: 'Content Creator Tick Unlocked!',
            body: 'You received the Gold Creator Tick + 40,000 Coins & 3,000 Gems!',
            linkGameId: '',
            read: false,
            createdAt: now,
          });
        }
      } else {
        tx.update(userRef, {
          creatorTick: enabled,
          creatorTickGrantedAt: enabled ? (userData.creatorTickGrantedAt ?? now) : null,
          updatedAt: now,
        });
      }

      tx.set(doc(collection(db, 'adminLogs')), {
        adminUid,
        action: enabled ? 'CREATOR_TICK_GRANTED' : 'CREATOR_TICK_REVOKED',
        targetId: targetUid,
        summary: enabled
          ? `Granted Gold Content Creator tick to @${userData.username}${shouldGrantInitial ? ' (+40k Coins, +3k Gems)' : ''}.`
          : `Removed Content Creator tick from @${userData.username}.`,
        createdAt: now,
      });
    });

    return { coinsGranted, gemsGranted };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function claimCreatorMonthlyStipend(uid: string): Promise<{
  claimed: boolean;
  coins?: number;
  gems?: number;
  nextCoins?: number;
  nextGems?: number;
  lastCreatorClaimMonth?: string;
}> {
  const now = serverTimestamp();
  const nowMs = Date.now();
  const currentMonth = getCurrentUtcMonthKey(nowMs);

  try {
    return await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const privRef = doc(db, 'userPrivate', uid);
      const [userSnap, privSnap] = await Promise.all([tx.get(userRef), tx.get(privRef)]);
      if (!userSnap.exists()) return { claimed: false };

      const userData = userSnap.data() as UserPublicProfile;
      const prevClaimAtMs =
        (userData.lastCreatorClaimAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;

      if (
        !canClaimCreatorMonthlyStipend({
          creatorTick: userData.creatorTick,
          lastCreatorClaimMonth: userData.lastCreatorClaimMonth,
          lastCreatorClaimAtMs: prevClaimAtMs,
          nowMs,
        })
      ) {
        return { claimed: false };
      }

      const baseUserCoins = typeof userData.coins === 'number' ? userData.coins : 0;
      const baseUserGems = typeof userData.gems === 'number' ? userData.gems : 0;
      const nextUserCoins = baseUserCoins + CREATOR_MONTHLY_COINS;
      const nextUserGems = baseUserGems + CREATOR_MONTHLY_GEMS;

      tx.update(userRef, {
        coins: nextUserCoins,
        gems: nextUserGems,
        lastCreatorClaimMonth: currentMonth,
        lastCreatorClaimAt: now,
        lastEconomyUpdate: now,
        updatedAt: now,
      });

      let walletCoinsAfter = nextUserCoins;
      let walletGemsAfter = nextUserGems;
      if (privSnap.exists()) {
        const privData = privSnap.data() as { walletCoins?: number; walletGems?: number };
        walletCoinsAfter = Math.max(privData.walletCoins ?? 0, baseUserCoins) + CREATOR_MONTHLY_COINS;
        walletGemsAfter = Math.max(privData.walletGems ?? 0, baseUserGems) + CREATOR_MONTHLY_GEMS;
        tx.update(privRef, {
          walletCoins: walletCoinsAfter,
          walletGems: walletGemsAfter,
          updatedAt: now,
        });
      }

      return {
        claimed: true,
        coins: CREATOR_MONTHLY_COINS,
        gems: CREATOR_MONTHLY_GEMS,
        nextCoins: walletCoinsAfter,
        nextGems: walletGemsAfter,
        lastCreatorClaimMonth: currentMonth,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function adminResolveReport(
  adminUid: string,
  reportId: string,
  status: 'reviewing' | 'resolved' | 'dismissed',
  resolutionNote: string,
): Promise<void> {
  const now = serverTimestamp();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'reports', reportId), {
      status,
      resolutionNote: resolutionNote.trim().slice(0, 300),
      updatedAt: now,
    });
    batch.set(doc(collection(db, 'adminLogs')), {
      adminUid,
      action: `REPORT_${status.toUpperCase()}`,
      targetId: reportId,
      summary: `Marked report ${reportId} as ${status}.`,
      createdAt: now,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function adminPublishAnnouncement(
  adminUid: string,
  payload: { title: string; body: string; category: AnnouncementDoc['category'] },
): Promise<void> {
  const now = serverTimestamp();
  try {
    const batch = writeBatch(db);
    const annRef = doc(collection(db, 'announcements'));
    batch.set(annRef, {
      title: payload.title.trim().slice(0, 100),
      body: payload.body.trim().slice(0, 1000),
      category: payload.category,
      published: true,
      authorUid: adminUid,
      createdAt: now,
      updatedAt: now,
    });
    batch.set(doc(collection(db, 'adminLogs')), {
      adminUid,
      action: 'ANNOUNCEMENT_CREATED',
      targetId: annRef.id,
      summary: `Published announcement: ${payload.title.trim().slice(0, 80)}`,
      createdAt: now,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'announcements');
  }
}

export async function fetchActiveEvents(): Promise<ActiveEventsConfig> {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'events'));
    if (!snap.exists()) return DEFAULT_EVENTS_CONFIG;
    const raw = snap.data() as Partial<ActiveEventsConfig>;
    return {
      doubleCoins: Boolean(raw.doubleCoins),
      doubleExp: Boolean(raw.doubleExp),
      doubleGems: Boolean(raw.doubleGems),
      eventTitle: typeof raw.eventTitle === 'string' ? raw.eventTitle : '',
      updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : undefined,
      updatedAt: raw.updatedAt,
    };
  } catch {
    return DEFAULT_EVENTS_CONFIG;
  }
}

export async function adminUpdateActiveEvents(
  adminUid: string,
  config: Pick<ActiveEventsConfig, 'doubleCoins' | 'doubleExp' | 'doubleGems' | 'eventTitle'>,
): Promise<void> {
  const now = serverTimestamp();
  const cleanTitle = config.eventTitle.trim().slice(0, 80);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'appConfig', 'events'), {
      doubleCoins: Boolean(config.doubleCoins),
      doubleExp: Boolean(config.doubleExp),
      doubleGems: Boolean(config.doubleGems),
      eventTitle: cleanTitle,
      updatedBy: adminUid,
      updatedAt: now,
    });
    const activeFlags = [
      config.doubleCoins ? '2x Coins' : '',
      config.doubleExp ? '2x EXP' : '',
      config.doubleGems ? '2x Gems' : '',
    ]
      .filter(Boolean)
      .join(', ');
    batch.set(doc(collection(db, 'adminLogs')), {
      adminUid,
      action: 'EVENT_UPDATED',
      targetId: 'events',
      summary: `${cleanTitle || 'Live Event'}: ${activeFlags || 'No active multipliers'}`,
      createdAt: now,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'appConfig/events');
  }
}
