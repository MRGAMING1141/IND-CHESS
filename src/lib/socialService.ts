import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
  type QueryConstraint,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getLeaderboardWindowStartMs } from '../chess/hardening';
import { DEFAULT_EVENTS_CONFIG } from '../chess/shop';
import type {
  ActiveEventsConfig,
  AdminLogDoc,
  AnnouncementDoc,
  FriendRequestDoc,
  FriendshipDoc,
  NotificationDoc,
  ReportDoc,
  UserPublicProfile,
} from '../chess/types';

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

export async function searchPlayerByUsername(rawQuery: string): Promise<UserPublicProfile[]> {
  const trimmed = rawQuery.trim().toLowerCase();
  const clean = trimmed.replace(/[^a-z0-9_]/g, '');
  if (trimmed.length < 2) return [];
  try {
    const prefixSnap =
      clean.length >= 2
        ? await getDocs(
            query(
              collection(db, 'users'),
              where('status', '==', 'active'),
              where('usernameLower', '>=', clean),
              where('usernameLower', '<=', `${clean}\uf8ff`),
              limit(20),
            ),
          )
        : null;

    const results = prefixSnap ? prefixSnap.docs.map((d) => d.data() as UserPublicProfile) : [];
    return results
      .sort((a, b) => Number(Boolean(b.verified)) - Number(Boolean(a.verified)) || b.rating - a.rating)
      .slice(0, 20);
  } catch {
    return [];
  }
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
          Number(b.isOnline) - Number(a.isOnline) ||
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
    const [friendSnap, existingSnap, reverseSnap] = await Promise.all([
      getDoc(doc(db, 'friendships', friendshipId)),
      getDoc(doc(db, 'friendRequests', reqId)),
      getDoc(doc(db, 'friendRequests', reverseReqId)),
    ]);

    if (friendSnap.exists()) {
      throw new Error(`You are already friends with @${target.username}.`);
    }
    if (reverseSnap.exists() && (reverseSnap.data() as { status?: string }).status === 'pending') {
      throw new Error(`@${target.username} already sent you a friend request — check incoming requests!`);
    }
    if (existingSnap.exists()) {
      const status = (existingSnap.data() as { status?: string }).status;
      if (status === 'pending') {
        throw new Error(`Friend request already sent to @${target.username}.`);
      }
      // Cleanly remove prior rejected/stale request doc before re-creating
      await deleteDoc(doc(db, 'friendRequests', reqId));
    }

    const now = serverTimestamp();
    await setDoc(doc(db, 'friendRequests', reqId), {
      fromUid: me.uid,
      fromUsername: me.username,
      toUid: target.uid,
      toUsername: target.username,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    await addDoc(collection(db, 'notifications'), {
      toUid: target.uid,
      fromUid: me.uid,
      type: 'friend_request',
      title: 'New friend request',
      body: `${me.username} wants to connect with you on IND Chess.`,
      linkGameId: '',
      read: false,
      createdAt: now,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already') || error.message.includes('cannot add'))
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
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `friendRequests/${req.id}`);
  }
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendships', friendshipId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `friendships/${friendshipId}`);
  }
}

export async function fetchFriendsAndRequests(uid: string): Promise<{
  friends: (FriendshipDoc & { peerProfile?: UserPublicProfile })[];
  incoming: FriendRequestDoc[];
  outgoing: FriendRequestDoc[];
}> {
  try {
    const [friendSnap, incSnap, outSnap] = await Promise.all([
      getDocs(query(collection(db, 'friendships'), where('uids', 'array-contains', uid), limit(20))),
      getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', uid), limit(20))),
      getDocs(query(collection(db, 'friendRequests'), where('fromUid', '==', uid), limit(20))),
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

/** Paginated one-time fetch for notifications (replaces persistent onSnapshot to save Firestore reads) */
export async function fetchNotifications(
  uid: string,
  pageLimit: number = 20,
): Promise<NotificationDoc[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('toUid', '==', uid),
      limit(pageLimit),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) }))
      .sort((a, b) => {
        const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return tb - ta;
      });
  } catch {
    return [];
  }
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

export async function recordPuzzleAttemptToCloud(
  profile: UserPublicProfile,
  payload: {
    puzzleId: string;
    category: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced' | 'Master';
    solved: boolean;
    hintsUsed: number;
    ratingDelta: number;
  },
): Promise<void> {
  const clampedDelta = Math.max(-40, Math.min(40, Math.round(payload.ratingDelta)));
  const now = serverTimestamp();
  try {
    await addDoc(collection(db, 'puzzleAttempts'), {
      uid: profile.uid,
      puzzleId: payload.puzzleId,
      category: payload.category,
      difficulty: payload.difficulty,
      solved: payload.solved,
      hintsUsed: Math.min(20, Math.max(0, payload.hintsUsed)),
      ratingDelta: clampedDelta,
      createdAt: now,
    });
    await updateDoc(doc(db, 'users', profile.uid), {
      puzzleRating: Math.min(3500, Math.max(100, profile.puzzleRating + clampedDelta)),
      puzzleStreak: payload.solved ? profile.puzzleStreak + 1 : 0,
      puzzlesSolved: profile.puzzlesSolved + (payload.solved ? 1 : 0),
      updatedAt: now,
    });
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

// --- Admin Operations (Enforced Server-Side by firestore.rules isAdmin()) ---

export async function fetchAdminDashboardData(): Promise<{
  users: UserPublicProfile[];
  reports: ReportDoc[];
  announcements: AnnouncementDoc[];
  logs: AdminLogDoc[];
}> {
  try {
    const [uSnap, rSnap, aSnap, lSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(20))),
      getDocs(query(collection(db, 'reports'), limit(20))),
      getDocs(query(collection(db, 'announcements'), limit(20))),
      getDocs(query(collection(db, 'adminLogs'), limit(20))),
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
    await updateDoc(doc(db, 'users', targetUid), { status, updatedAt: now });
    await addDoc(collection(db, 'adminLogs'), {
      adminUid,
      action: `USER_${status.toUpperCase()}`,
      targetId: targetUid,
      summary: `Set account status of ${targetUid} to ${status}.`,
      createdAt: now,
    });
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
    await updateDoc(doc(db, 'users', targetUid), { verified, updatedAt: now });
    await addDoc(collection(db, 'adminLogs'), {
      adminUid,
      action: verified ? 'USER_VERIFIED' : 'USER_UNVERIFIED',
      targetId: targetUid,
      summary: `${verified ? 'Granted' : 'Removed'} verified blue tick for ${targetUid}.`,
      createdAt: now,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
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
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      resolutionNote: resolutionNote.trim().slice(0, 300),
      updatedAt: now,
    });
    await addDoc(collection(db, 'adminLogs'), {
      adminUid,
      action: `REPORT_${status.toUpperCase()}`,
      targetId: reportId,
      summary: `Marked report ${reportId} as ${status}.`,
      createdAt: now,
    });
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
    const ref = await addDoc(collection(db, 'announcements'), {
      title: payload.title.trim().slice(0, 100),
      body: payload.body.trim().slice(0, 1000),
      category: payload.category,
      published: true,
      authorUid: adminUid,
      createdAt: now,
      updatedAt: now,
    });
    await addDoc(collection(db, 'adminLogs'), {
      adminUid,
      action: 'ANNOUNCEMENT_CREATED',
      targetId: ref.id,
      summary: `Published announcement: ${payload.title.trim().slice(0, 80)}`,
      createdAt: now,
    });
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
    await setDoc(doc(db, 'appConfig', 'events'), {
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
    await addDoc(collection(db, 'adminLogs'), {
      adminUid,
      action: 'EVENT_UPDATED',
      targetId: 'events',
      summary: `${cleanTitle || 'Live Event'}: ${activeFlags || 'No active multipliers'}`,
      createdAt: now,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'appConfig/events');
  }
}
