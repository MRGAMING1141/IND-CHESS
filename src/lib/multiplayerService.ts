import { Chess } from 'chess.js';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { ChessGameDoc, GameChatMessage, GameMode, UserPublicProfile } from '../chess/types';
import { generateRoomCode, parseTimeControl, sanitizeChatMessage } from '../chess/validation';
import {
  ABANDON_CLAIM_SERVER_SKEW_MS,
  canOfferDrawNow,
  checkRatedSelfFarming,
  computeMatchEloDeltas,
  computeServerClockRemaining,
  DISCONNECT_TIMEOUT_MS,
  DRAW_OFFER_CLOCK_BUFFER_MS,
  filterFreshLivePublicGames,
  filterOpenPublicWaitingRooms,
  getOpponentDisconnectState,
  MATCHMAKING_TICKET_STALE_MS,
  PUBLIC_ROOM_STALE_MS,
  type AbandonClaimOutcome,
} from '../chess/hardening';
import { pickBestMatchmakingCandidate } from '../chess/matchHelpers';
import { sendMatchInviteNotification } from './socialService';
import {
  getOrCreateDeviceId,
  loadRecentRatedPeers,
  recordRecentRatedMatchPeer,
} from './localStore';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function timestampToMs(val: unknown): number {
  if (!val) return 0;
  if (typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  if (typeof (val as { seconds?: number }).seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

interface ClientFingerprint {
  ipHash: string;
  serverTimeOffsetMs: number;
  fetchedAtMs: number;
}

let cachedFingerprint: ClientFingerprint | null = null;

/** Fetches a salted network hash (never raw IP) + server clock offset for anti-farming & accurate clocks */
export async function getClientFingerprint(): Promise<ClientFingerprint> {
  const now = Date.now();
  if (cachedFingerprint && now - cachedFingerprint.fetchedAtMs < 5 * 60 * 1000) {
    return cachedFingerprint;
  }
  try {
    const t0 = Date.now();
    const res = await fetch('/api/client-fingerprint');
    if (res.ok) {
      const data = (await res.json()) as { ipHash?: string; serverTimeMs?: number };
      const t1 = Date.now();
      const rttHalf = Math.round((t1 - t0) / 2);
      const serverTimeOffsetMs =
        typeof data.serverTimeMs === 'number' ? data.serverTimeMs + rttHalf - t1 : 0;
      cachedFingerprint = {
        ipHash: typeof data.ipHash === 'string' ? data.ipHash.slice(0, 64) : '',
        serverTimeOffsetMs,
        fetchedAtMs: t1,
      };
      return cachedFingerprint;
    }
  } catch {
    // Fallback if offline/serverless unavailable
  }
  return { ipHash: '', serverTimeOffsetMs: 0, fetchedAtMs: now };
}

export function getEstimatedServerNowMs(): number {
  return Date.now() + (cachedFingerprint?.serverTimeOffsetMs ?? 0);
}

export interface CreateRoomOptions {
  mode: GameMode;
  colorChoice: 'white' | 'black' | 'random';
  timeControl: string;
  rated: boolean;
  visibility: 'public' | 'private';
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    const msg = typeof err === 'string' ? err : '';
    return msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions');
  }
  const code = (err as { code?: unknown }).code;
  const msg = (err as { message?: unknown }).message;
  return (
    code === 'permission-denied' ||
    (typeof msg === 'string' &&
      (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')))
  );
}

/** Marks any stale/leftover waiting rooms owned by this host as aborted so ghost rooms disappear */
export async function cleanupOwnWaitingRooms(uid: string): Promise<void> {
  if (!uid) return;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'games'),
        where('participantUids', 'array-contains', uid),
        where('creatorUid', '==', uid),
        where('status', '==', 'waiting'),
        limit(10),
      ),
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    const now = serverTimestamp();
    const roomCodesToClose: string[] = [];
    snap.docs.forEach((d) => {
      const data = d.data() as ChessGameDoc;
      batch.update(d.ref, {
        status: 'aborted',
        resultReason: 'aborted',
        updatedAt: now,
      });
      if (data.roomCode) {
        roomCodesToClose.push(data.roomCode);
      }
    });
    await batch.commit();
    if (roomCodesToClose.length > 0) {
      await Promise.allSettled(
        roomCodesToClose.map((code) => updateDoc(doc(db, 'roomCodes', code), { status: 'closed' })),
      );
    }
  } catch {
    // Non-fatal cleanup
  }
}

export async function createOnlineRoom(
  profile: UserPublicProfile,
  options: CreateRoomOptions,
): Promise<{ gameId: string; roomCode: string }> {
  await cleanupOwnWaitingRooms(profile.uid);
  const gameId = makeId('game');
  const roomCode = generateRoomCode();
  const tc = parseTimeControl(options.timeControl);
  const resolvedColor =
    options.colorChoice === 'random'
      ? Math.random() < 0.5
        ? 'white'
        : 'black'
      : options.colorChoice;

  const initialMs = tc.initialSeconds * 1000;
  const startFen = new Chess().fen();
  const now = serverTimestamp();
  const deviceId = getOrCreateDeviceId();
  const { ipHash } = await getClientFingerprint();

  const gameData = {
    roomCode,
    mode: options.mode,
    visibility: options.visibility,
    rated: options.rated,
    timeControl: tc.label,
    initialSeconds: tc.initialSeconds,
    incrementSeconds: tc.incrementSeconds,
    whiteUid: resolvedColor === 'white' ? profile.uid : '',
    whiteName: resolvedColor === 'white' ? profile.username : 'Waiting for opponent',
    whiteRating: resolvedColor === 'white' ? profile.rating : 400,
    blackUid: resolvedColor === 'black' ? profile.uid : '',
    blackName: resolvedColor === 'black' ? profile.username : 'Waiting for opponent',
    blackRating: resolvedColor === 'black' ? profile.rating : 400,
    whiteDeviceId: resolvedColor === 'white' ? deviceId : '',
    blackDeviceId: resolvedColor === 'black' ? deviceId : '',
    whiteIpHash: resolvedColor === 'white' ? ipHash : '',
    blackIpHash: resolvedColor === 'black' ? ipHash : '',
    fen: startFen,
    pgn: '',
    moveCount: 0,
    lastMoveUci: '',
    turn: 'w',
    whiteTimeMs: initialMs,
    blackTimeMs: initialMs,
    turnStartedAt: now,
    whiteLastSeenAt: now,
    blackLastSeenAt: now,
    drawOfferAt: now,
    status: 'waiting',
    result: '*',
    resultReason: '',
    drawOfferBy: '',
    ratingDeltaWhite: 0,
    ratingDeltaBlack: 0,
    spectatorCount: 0,
    creatorUid: profile.uid,
    participantUids: [profile.uid],
    createdAt: now,
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'games', gameId), gameData);
    batch.set(doc(db, 'roomCodes', roomCode), {
      gameId,
      creatorUid: profile.uid,
      status: 'open',
      createdAt: now,
    });
    await batch.commit();
    return { gameId, roomCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `games/${gameId}`);
  }
}

export async function fetchGameById(gameId: string): Promise<ChessGameDoc | null> {
  try {
    const snap = await getDoc(doc(db, 'games', gameId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<ChessGameDoc, 'id'>) };
  } catch {
    return null;
  }
}

export async function joinRoomByCode(
  rawCode: string,
  profile: UserPublicProfile,
): Promise<string> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 12) {
    throw new Error('Enter a valid 6-character room code.');
  }

  let gameId = '';
  try {
    const codeSnap = await getDoc(doc(db, 'roomCodes', code));
    if (!codeSnap.exists()) {
      throw new Error('Room code not found or already expired.');
    }
    const lookup = codeSnap.data() as { gameId: string; status: string };
    if (lookup.status === 'closed') {
      throw new Error('This room was closed by the host.');
    }
    gameId = lookup.gameId;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Room code not found') || error.message.includes('closed'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `roomCodes/${code}`);
  }

  await joinWaitingGame(gameId, profile);
  try {
    await updateDoc(doc(db, 'roomCodes', code), { status: 'matched' });
  } catch {
    // Best-effort status update
  }
  return gameId;
}

export async function joinWaitingGame(gameId: string, profile: UserPublicProfile): Promise<void> {
  const gameRef = doc(db, 'games', gameId);
  const myDeviceId = getOrCreateDeviceId();
  const { ipHash: myIpHash } = await getClientFingerprint();
  const recentPeers = loadRecentRatedPeers();

  let matchedRoomCode = '';
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) {
        throw new Error('Game room does not exist.');
      }
      const data = snap.data() as ChessGameDoc;
      if (data.participantUids.includes(profile.uid)) {
        return; // Reconnecting participant
      }
      if (data.status !== 'waiting') {
        throw new Error('This match is already full or has ended.');
      }
      const roomFreshMs = timestampToMs(data.updatedAt || data.createdAt);
      if (roomFreshMs > 0 && getEstimatedServerNowMs() - roomFreshMs > PUBLIC_ROOM_STALE_MS) {
        throw new Error('This public room has expired.');
      }
      matchedRoomCode = data.roomCode || '';

      const oppUid = data.whiteUid || data.blackUid;
      const oppDeviceId = data.whiteUid ? data.whiteDeviceId : data.blackDeviceId;
      const oppIpHash = data.whiteUid ? data.whiteIpHash : data.blackIpHash;
      const recentSameIp = myIpHash
        ? recentPeers.find((r) => r.key === `ip:${myIpHash}`)?.timestampMs
        : undefined;

      const farmCheck = checkRatedSelfFarming({
        rated: data.rated,
        uidA: oppUid,
        uidB: profile.uid,
        deviceIdA: oppDeviceId,
        deviceIdB: myDeviceId,
        ipHashA: oppIpHash,
        ipHashB: myIpHash,
        recentSameIpMatchAtMs: recentSameIp,
      });

      if (!farmCheck.allowedRated) {
        console.warn('[Anti-Farming] Blocked rated room join:', farmCheck.code, {
          gameId,
          uid: profile.uid,
        });
        throw new Error(farmCheck.reason || 'Rated match blocked by fair-play anti-farming check.');
      }

      const now = serverTimestamp();
      const updates: Record<string, unknown> = {
        status: 'active',
        participantUids: [...data.participantUids, profile.uid],
        turnStartedAt: now,
        // Reset BOTH players' presence heartbeats when transitioning waiting -> active
        // so a host who waited >20s for a friend/public join is never immediately flagged abandoned.
        whiteLastSeenAt: now,
        blackLastSeenAt: now,
        updatedAt: now,
      };

      if (!data.whiteUid) {
        updates.whiteUid = profile.uid;
        updates.whiteName = profile.username;
        updates.whiteRating = profile.rating;
        updates.whiteDeviceId = myDeviceId;
        updates.whiteIpHash = myIpHash;
      } else if (!data.blackUid) {
        updates.blackUid = profile.uid;
        updates.blackName = profile.username;
        updates.blackRating = profile.rating;
        updates.blackDeviceId = myDeviceId;
        updates.blackIpHash = myIpHash;
      } else {
        throw new Error('Both player seats are already taken.');
      }

      tx.update(gameRef, updates);
    });

    if (matchedRoomCode) {
      void updateDoc(doc(db, 'roomCodes', matchedRoomCode), { status: 'matched' }).catch(() => {});
    }

    if (myIpHash) {
      recordRecentRatedMatchPeer(`ip:${myIpHash}`);
    }
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already') ||
        error.message.includes('expired') ||
        error.message.includes('does not exist') ||
        error.message.includes('Rated match blocked') ||
        error.message.includes('own account'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

async function findEligibleMatchmakingOpponent(
  profile: UserPublicProfile,
  tcLabel: string,
  rated: boolean,
  myDeviceId: string,
  myIpHash: string,
) {
  const recentPeers = loadRecentRatedPeers();
  const q = query(
    collection(db, 'matchmaking'),
    where('status', '==', 'searching'),
    where('timeControl', '==', tcLabel),
    where('rated', '==', rated),
    orderBy('createdAt', 'desc'),
    limit(20),
  );
  const snap = await getDocs(q).catch(() =>
    getDocs(
      query(
        collection(db, 'matchmaking'),
        where('status', '==', 'searching'),
        where('timeControl', '==', tcLabel),
        where('rated', '==', rated),
        limit(20),
      ),
    ),
  );

  const nowServer = getEstimatedServerNowMs();
  const eligibleCandidates = snap.docs
    .filter((d) => {
      const opp = d.data() as {
        uid: string;
        deviceId?: string;
        ipHash?: string;
        createdAt?: unknown;
        updatedAt?: unknown;
      };
      if (opp.uid === profile.uid) return false;

      // Ignore abandoned ghost tickets older than 2 minutes
      const ticketMs = timestampToMs(opp.updatedAt || opp.createdAt);
      if (ticketMs <= 0 || nowServer - ticketMs > MATCHMAKING_TICKET_STALE_MS) {
        return false;
      }

      const recentSameIp = myIpHash
        ? recentPeers.find((r) => r.key === `ip:${myIpHash}`)?.timestampMs
        : undefined;
      const farmCheck = checkRatedSelfFarming({
        rated,
        uidA: opp.uid,
        uidB: profile.uid,
        deviceIdA: opp.deviceId,
        deviceIdB: myDeviceId,
        ipHashA: opp.ipHash,
        ipHashB: myIpHash,
        recentSameIpMatchAtMs: recentSameIp,
      });
      if (!farmCheck.allowedRated) {
        console.warn('[Anti-Farming] Skipped self-farming matchmaking candidate:', farmCheck.code);
        return false;
      }
      return true;
    })
    .map((d) => {
      const data = d.data() as { uid: string; rating?: number; createdAt?: unknown };
      return {
        id: d.id,
        uid: data.uid,
        rating: typeof data.rating === 'number' ? data.rating : 400,
        createdAtMs: timestampToMs(data.createdAt),
        docSnap: d,
      };
    });

  const bestPick = pickBestMatchmakingCandidate(eligibleCandidates, profile.rating);
  return bestPick?.docSnap ?? null;
}

async function claimMatchmakingOpponent(
  profile: UserPublicProfile,
  tc: ReturnType<typeof parseTimeControl>,
  rated: boolean,
  myDeviceId: string,
  myIpHash: string,
  opponentDoc: NonNullable<Awaited<ReturnType<typeof findEligibleMatchmakingOpponent>>>,
  myTicketId?: string,
): Promise<string> {
  const gameId = makeId('match');
  const opp = opponentDoc.data() as {
    uid: string;
    username: string;
    rating: number;
    deviceId?: string;
    ipHash?: string;
  };
  const meWhite = Math.random() < 0.5;
  const initialMs = tc.initialSeconds * 1000;
  const startFen = new Chess().fen();

  const finalGameId = await runTransaction(db, async (tx) => {
    const myTicketRef = myTicketId ? doc(db, 'matchmaking', myTicketId) : null;
    const freshMine = myTicketRef ? await tx.get(myTicketRef) : null;
    if (freshMine?.exists()) {
      const myData = freshMine.data() as { status?: string; matchedGameId?: string };
      if (myData.status === 'matched' && myData.matchedGameId) {
        return myData.matchedGameId;
      }
      if (myData.status !== 'searching') {
        throw new Error('MY_TICKET_INACTIVE');
      }
    }

    const freshOpp = await tx.get(opponentDoc.ref);
    if (!freshOpp.exists() || freshOpp.data().status !== 'searching') {
      throw new Error('OPPONENT_TAKEN');
    }

    const now = serverTimestamp();
    tx.set(doc(db, 'games', gameId), {
      roomCode: '',
      mode: 'online',
      visibility: 'public',
      rated,
      timeControl: tc.label,
      initialSeconds: tc.initialSeconds,
      incrementSeconds: tc.incrementSeconds,
      whiteUid: meWhite ? profile.uid : opp.uid,
      whiteName: meWhite ? profile.username : opp.username,
      whiteRating: meWhite ? profile.rating : opp.rating,
      blackUid: meWhite ? opp.uid : profile.uid,
      blackName: meWhite ? opp.username : profile.username,
      blackRating: meWhite ? opp.rating : profile.rating,
      whiteDeviceId: meWhite ? myDeviceId : (opp.deviceId ?? ''),
      blackDeviceId: meWhite ? (opp.deviceId ?? '') : myDeviceId,
      whiteIpHash: meWhite ? myIpHash : (opp.ipHash ?? ''),
      blackIpHash: meWhite ? (opp.ipHash ?? '') : myIpHash,
      fen: startFen,
      pgn: '',
      moveCount: 0,
      lastMoveUci: '',
      turn: 'w',
      whiteTimeMs: initialMs,
      blackTimeMs: initialMs,
      turnStartedAt: now,
      whiteLastSeenAt: now,
      blackLastSeenAt: now,
      drawOfferAt: now,
      status: 'active',
      result: '*',
      resultReason: '',
      drawOfferBy: '',
      ratingDeltaWhite: 0,
      ratingDeltaBlack: 0,
      spectatorCount: 0,
      creatorUid: profile.uid,
      participantUids: [profile.uid, opp.uid],
      createdAt: now,
      updatedAt: now,
    });
    tx.update(opponentDoc.ref, {
      status: 'matched',
      matchedGameId: gameId,
      updatedAt: now,
    });
    if (myTicketRef && freshMine?.exists()) {
      tx.update(myTicketRef, {
        status: 'cancelled',
        updatedAt: now,
      });
    }
    return gameId;
  });

  if (rated && myIpHash) {
    recordRecentRatedMatchPeer(`ip:${myIpHash}`);
  }
  return finalGameId;
}

export async function enterMatchmaking(
  profile: UserPublicProfile,
  timeControl: string,
  rated: boolean,
): Promise<{ matchedGameId: string | null; ticketId: string | null }> {
  const tc = parseTimeControl(timeControl);
  const myDeviceId = getOrCreateDeviceId();
  const { ipHash: myIpHash } = await getClientFingerprint();

  try {
    const opponentDoc = await findEligibleMatchmakingOpponent(
      profile,
      tc.label,
      rated,
      myDeviceId,
      myIpHash,
    );

    if (opponentDoc) {
      const matchedGameId = await claimMatchmakingOpponent(
        profile,
        tc,
        rated,
        myDeviceId,
        myIpHash,
        opponentDoc,
      );
      return { matchedGameId, ticketId: null };
    }

    // No eligible opponent — enqueue our ticket
    const ticketId = makeId('ticket');
    const now = serverTimestamp();
    await setDoc(doc(db, 'matchmaking', ticketId), {
      uid: profile.uid,
      username: profile.username,
      rating: profile.rating,
      timeControl: tc.label,
      initialSeconds: tc.initialSeconds,
      incrementSeconds: tc.incrementSeconds,
      rated,
      status: 'searching',
      matchedGameId: '',
      deviceId: myDeviceId,
      ipHash: myIpHash,
      createdAt: now,
      updatedAt: now,
    });

    return { matchedGameId: null, ticketId };
  } catch (error) {
    if (error instanceof Error && error.message === 'OPPONENT_TAKEN') {
      return enterMatchmaking(profile, timeControl, rated);
    }
    handleFirestoreError(error, OperationType.WRITE, 'matchmaking');
  }
}

/** Lightweight single-document polling + periodic queue scan to prevent simultaneous-search deadlock */
export function pollMatchmakingTicket(
  ticketId: string,
  onMatched: (gameId: string) => void,
  context?: { profile: UserPublicProfile; timeControl: string; rated: boolean },
): Unsubscribe {
  let stopped = false;
  let pollCount = 0;

  const check = async () => {
    if (stopped) return;
    pollCount += 1;
    try {
      const snap = await getDoc(doc(db, 'matchmaking', ticketId));
      if (!snap.exists() || stopped) return;
      const data = snap.data() as { status: string; matchedGameId: string };
      if (data.status === 'matched' && data.matchedGameId) {
        stopped = true;
        onMatched(data.matchedGameId);
        return;
      }
      if (data.status !== 'searching') {
        stopped = true;
        return;
      }

      // Every ~4 seconds, actively scan for another searching player so simultaneous entrants match cleanly
      if (context && pollCount % 2 === 0) {
        const tc = parseTimeControl(context.timeControl);
        const myDeviceId = getOrCreateDeviceId();
        const { ipHash: myIpHash } = await getClientFingerprint();
        const opponentDoc = await findEligibleMatchmakingOpponent(
          context.profile,
          tc.label,
          context.rated,
          myDeviceId,
          myIpHash,
        );
        if (opponentDoc && !stopped) {
          try {
            const gameId = await claimMatchmakingOpponent(
              context.profile,
              tc,
              context.rated,
              myDeviceId,
              myIpHash,
              opponentDoc,
              ticketId,
            );
            if (!stopped) {
              stopped = true;
              onMatched(gameId);
            }
          } catch {
            // Another player took the ticket first; next poll cycle will inspect our ticket
          }
        }
      }
    } catch {
      // Transient retry on next interval
    }
  };
  const interval = window.setInterval(() => void check(), 2200);
  return () => {
    stopped = true;
    window.clearInterval(interval);
  };
}

export async function cancelMatchmakingTicket(ticketId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'matchmaking', ticketId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ticket may already be matched or cancelled
  }
}

/** Realtime subscription — ONLY used for the active game room */
export function subscribeToGame(
  gameId: string,
  onUpdate: (game: ChessGameDoc | null) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'games', gameId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate({ id: snap.id, ...(snap.data() as Omit<ChessGameDoc, 'id'>) });
    },
    (error) => {
      if (onError) {
        onError(error);
        return;
      }
      handleFirestoreError(error, OperationType.GET, `games/${gameId}`);
    },
  );
}

/** Sends a lightweight serverTimestamp presence heartbeat for disconnect detection (20s rule) */
export async function sendOnlineHeartbeat(
  gameId: string,
  side: 'w' | 'b',
): Promise<'ok' | 'permission_denied' | 'error'> {
  try {
    const now = serverTimestamp();
    await updateDoc(doc(db, 'games', gameId), {
      [side === 'w' ? 'whiteLastSeenAt' : 'blackLastSeenAt']: now,
      updatedAt: now,
    });
    return 'ok';
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      console.warn('[Multiplayer] Presence heartbeat permission denied for game:', gameId);
      return 'permission_denied';
    }
    return 'error';
  }
}

/** Atomic transactional move submission with server-timestamp clock deduction & never-negative clamp */
export async function submitOnlineMove(
  gameId: string,
  from: string,
  to: string,
  promotion: string | undefined,
  myProfile: UserPublicProfile,
): Promise<boolean> {
  const gameRef = doc(db, 'games', gameId);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return false;
      const fresh = { id: snap.id, ...(snap.data() as Omit<ChessGameDoc, 'id'>) };
      if (fresh.status !== 'active') return false;

      const isMyTurn =
        (fresh.turn === 'w' && fresh.whiteUid === myProfile.uid) ||
        (fresh.turn === 'b' && fresh.blackUid === myProfile.uid);
      if (!isMyTurn) return false;

      const chess = new Chess();
      if (fresh.pgn) {
        try {
          chess.loadPgn(fresh.pgn);
        } catch {
          chess.load(fresh.fen);
        }
      } else {
        chess.load(fresh.fen);
      }

      const applied = chess.move({ from, to, promotion });
      if (!applied) return false;

      const isUnlimited = fresh.initialSeconds === 0;
      const clock = computeServerClockRemaining({
        whiteTimeMs: fresh.whiteTimeMs,
        blackTimeMs: fresh.blackTimeMs,
        turn: fresh.turn,
        turnStartedAtMs: timestampToMs(fresh.turnStartedAt || fresh.updatedAt),
        nowMs: getEstimatedServerNowMs(),
        isActive: true,
        moveCount: fresh.moveCount,
        isUnlimited,
      });

      let status: ChessGameDoc['status'] = 'active';
      let result: ChessGameDoc['result'] = '*';
      let resultReason = '';
      let ratingDeltaWhite = 0;
      let ratingDeltaBlack = 0;

      const nextWhiteMs = isUnlimited
        ? 0
        : applied.color === 'w'
          ? Math.min(7200000, Math.max(0, Math.round(clock.whiteMs + fresh.incrementSeconds * 1000)))
          : Math.min(7200000, Math.max(0, Math.round(clock.whiteMs)));
      const nextBlackMs = isUnlimited
        ? 0
        : applied.color === 'b'
          ? Math.min(7200000, Math.max(0, Math.round(clock.blackMs + fresh.incrementSeconds * 1000)))
          : Math.min(7200000, Math.max(0, Math.round(clock.blackMs)));

      if (chess.isGameOver()) {
        status = 'completed';
        if (chess.isCheckmate()) {
          result = applied.color === 'w' ? '1-0' : '0-1';
          resultReason = 'checkmate';
        } else if (chess.isStalemate()) {
          result = '1/2-1/2';
          resultReason = 'stalemate';
        } else if (chess.isThreefoldRepetition()) {
          result = '1/2-1/2';
          resultReason = 'repetition';
        } else if (chess.isInsufficientMaterial()) {
          result = '1/2-1/2';
          resultReason = 'insufficient';
        } else {
          result = '1/2-1/2';
          resultReason = 'fifty_move';
        }

        if (fresh.rated) {
          const elo = computeMatchEloDeltas({
            whiteRating: fresh.whiteRating,
            blackRating: fresh.blackRating,
            myGamesPlayed: myProfile.gamesPlayed,
            myUid: myProfile.uid,
            whiteUid: fresh.whiteUid,
            blackUid: fresh.blackUid,
            result,
          });
          ratingDeltaWhite = elo.whiteDelta;
          ratingDeltaBlack = elo.blackDelta;
        }
      }

      const now = serverTimestamp();
      tx.update(gameRef, {
        fen: chess.fen(),
        pgn: chess.pgn().slice(0, 15000),
        moveCount: fresh.moveCount + 1,
        lastMoveUci: from + to + (promotion ?? ''),
        turn: chess.turn(),
        whiteTimeMs: nextWhiteMs,
        blackTimeMs: nextBlackMs,
        turnStartedAt: now,
        [applied.color === 'w' ? 'whiteLastSeenAt' : 'blackLastSeenAt']: now,
        status,
        result,
        resultReason,
        drawOfferBy: '',
        ratingDeltaWhite,
        ratingDeltaBlack,
        updatedAt: now,
      });
      return true;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

/** Transactional resignation — strictly own side only, ends game strictly once */
export async function resignOnlineGame(
  gameId: string,
  resigningUid: string,
  myProfile: UserPublicProfile,
): Promise<boolean> {
  const gameRef = doc(db, 'games', gameId);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return false;
      const fresh = snap.data() as ChessGameDoc;
      if (fresh.status !== 'active') return false;

      const isWhite = fresh.whiteUid === resigningUid;
      const isBlack = fresh.blackUid === resigningUid;
      if (!isWhite && !isBlack) return false;

      const result: '1-0' | '0-1' = isWhite ? '0-1' : '1-0';
      let ratingDeltaWhite = 0;
      let ratingDeltaBlack = 0;

      if (fresh.rated) {
        const elo = computeMatchEloDeltas({
          whiteRating: fresh.whiteRating,
          blackRating: fresh.blackRating,
          myGamesPlayed: myProfile.gamesPlayed,
          myUid: myProfile.uid,
          whiteUid: fresh.whiteUid,
          blackUid: fresh.blackUid,
          result,
        });
        ratingDeltaWhite = elo.whiteDelta;
        ratingDeltaBlack = elo.blackDelta;
      }

      tx.update(gameRef, {
        status: 'completed',
        result,
        resultReason: 'resignation',
        drawOfferBy: '',
        ratingDeltaWhite,
        ratingDeltaBlack,
        updatedAt: serverTimestamp(),
      });
      return true;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

/** Transactional draw offer — max 1 pending at a time + 30s server cooldown */
export async function offerOnlineDraw(gameId: string, uid: string): Promise<void> {
  const gameRef = doc(db, 'games', gameId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) throw new Error('Game not found.');
      const fresh = snap.data() as ChessGameDoc;
      if (fresh.status !== 'active') throw new Error('Game is no longer active.');

      const check = canOfferDrawNow(
        fresh.drawOfferBy,
        timestampToMs(fresh.drawOfferAt),
        timestampToMs(fresh.createdAt),
        getEstimatedServerNowMs() - DRAW_OFFER_CLOCK_BUFFER_MS,
      );
      if (!check.allowed) {
        throw new Error(check.reason || 'Draw offer is on cooldown.');
      }

      const now = serverTimestamp();
      tx.update(gameRef, {
        drawOfferBy: uid,
        drawOfferAt: now,
        updatedAt: now,
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Wait') || error.message.includes('pending'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

/** Transactional draw acceptance — only non-offerer can accept, ends game once */
export async function acceptOnlineDraw(
  gameId: string,
  myProfile: UserPublicProfile,
): Promise<boolean> {
  const gameRef = doc(db, 'games', gameId);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return false;
      const fresh = snap.data() as ChessGameDoc;
      if (fresh.status !== 'active') return false;
      if (!fresh.drawOfferBy || fresh.drawOfferBy === myProfile.uid) return false;

      let ratingDeltaWhite = 0;
      let ratingDeltaBlack = 0;
      if (fresh.rated) {
        const elo = computeMatchEloDeltas({
          whiteRating: fresh.whiteRating,
          blackRating: fresh.blackRating,
          myGamesPlayed: myProfile.gamesPlayed,
          myUid: myProfile.uid,
          whiteUid: fresh.whiteUid,
          blackUid: fresh.blackUid,
          result: '1/2-1/2',
        });
        ratingDeltaWhite = elo.whiteDelta;
        ratingDeltaBlack = elo.blackDelta;
      }

      tx.update(gameRef, {
        status: 'completed',
        result: '1/2-1/2',
        resultReason: 'draw_agreement',
        drawOfferBy: '',
        ratingDeltaWhite,
        ratingDeltaBlack,
        updatedAt: serverTimestamp(),
      });
      return true;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

export async function declineOnlineDraw(gameId: string): Promise<void> {
  const gameRef = doc(db, 'games', gameId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return;
      const fresh = snap.data() as ChessGameDoc;
      if (fresh.status !== 'active' || !fresh.drawOfferBy) return;
      tx.update(gameRef, {
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

/** Transactional timeout claim verified against server timestamp turnStartedAt (works in background tabs) */
export async function claimOnlineTimeout(
  gameId: string,
  myProfile: UserPublicProfile,
): Promise<boolean> {
  const gameRef = doc(db, 'games', gameId);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return false;
      const fresh = snap.data() as ChessGameDoc;
      if (fresh.status !== 'active' || fresh.initialSeconds === 0 || fresh.moveCount <= 0) {
        return false;
      }

      const clock = computeServerClockRemaining({
        whiteTimeMs: fresh.whiteTimeMs,
        blackTimeMs: fresh.blackTimeMs,
        turn: fresh.turn,
        turnStartedAtMs: timestampToMs(fresh.turnStartedAt || fresh.updatedAt),
        nowMs: getEstimatedServerNowMs(),
        isActive: true,
        moveCount: fresh.moveCount,
        isUnlimited: false,
      });

      if (!clock.flaggedSide) return false;
      const flaggedSide = clock.flaggedSide;
      const result: '1-0' | '0-1' = flaggedSide === 'w' ? '0-1' : '1-0';

      let ratingDeltaWhite = 0;
      let ratingDeltaBlack = 0;
      if (fresh.rated) {
        const elo = computeMatchEloDeltas({
          whiteRating: fresh.whiteRating,
          blackRating: fresh.blackRating,
          myGamesPlayed: myProfile.gamesPlayed,
          myUid: myProfile.uid,
          whiteUid: fresh.whiteUid,
          blackUid: fresh.blackUid,
          result,
        });
        ratingDeltaWhite = elo.whiteDelta;
        ratingDeltaBlack = elo.blackDelta;
      }

      tx.update(gameRef, {
        status: 'completed',
        result,
        resultReason: 'timeout',
        whiteTimeMs: flaggedSide === 'w' ? 0 : fresh.whiteTimeMs,
        blackTimeMs: flaggedSide === 'b' ? 0 : fresh.blackTimeMs,
        drawOfferBy: '',
        ratingDeltaWhite,
        ratingDeltaBlack,
        updatedAt: serverTimestamp(),
      });
      return true;
    });
  } catch {
    return false;
  }
}

/** Transactional 20-second disconnect claim ("Opponent left") — awards win once with server skew guard */
export async function claimOnlineAbandonment(
  gameId: string,
  myProfile: UserPublicProfile,
): Promise<AbandonClaimOutcome> {
  const gameRef = doc(db, 'games', gameId);
  try {
    const outcome = await runTransaction(db, async (tx): Promise<AbandonClaimOutcome> => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return 'not_ready';
      const fresh = snap.data() as ChessGameDoc;
      if (fresh.status !== 'active') return 'not_ready';

      const amWhite = fresh.whiteUid === myProfile.uid;
      const amBlack = fresh.blackUid === myProfile.uid;
      if (!amWhite && !amBlack) return 'permission_denied';

      const oppLastSeenMs = timestampToMs(amWhite ? fresh.blackLastSeenAt : fresh.whiteLastSeenAt);
      const disconnect = getOpponentDisconnectState(
        oppLastSeenMs,
        getEstimatedServerNowMs(),
        DISCONNECT_TIMEOUT_MS + ABANDON_CLAIM_SERVER_SKEW_MS,
        {
          moveCount: fresh.moveCount,
          turnStartedAtMs: timestampToMs(fresh.turnStartedAt || fresh.updatedAt),
        },
      );
      if (!disconnect.disconnected) return 'not_ready';

      const result: '1-0' | '0-1' = amWhite ? '1-0' : '0-1';
      let ratingDeltaWhite = 0;
      let ratingDeltaBlack = 0;
      if (fresh.rated) {
        const elo = computeMatchEloDeltas({
          whiteRating: fresh.whiteRating,
          blackRating: fresh.blackRating,
          myGamesPlayed: myProfile.gamesPlayed,
          myUid: myProfile.uid,
          whiteUid: fresh.whiteUid,
          blackUid: fresh.blackUid,
          result,
        });
        ratingDeltaWhite = elo.whiteDelta;
        ratingDeltaBlack = elo.blackDelta;
      }

      tx.update(gameRef, {
        status: 'completed',
        result,
        resultReason: 'abandoned',
        drawOfferBy: '',
        ratingDeltaWhite,
        ratingDeltaBlack,
        updatedAt: serverTimestamp(),
      });
      return 'claimed';
    });
    return outcome;
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      console.warn('[Multiplayer] Abandonment claim denied for game:', gameId);
      return 'permission_denied';
    }
    return 'error';
  }
}

/**
 * Applies ELO strictly ONCE per completed rated game inside a Firestore transaction,
 * backed by immutable eloClaims/{gameId}_{uid}. Immune to page refresh & double-clicks.
 * Casual / guest / local / AI games receive 0 ELO and never touch rating.
 */
export async function applyOwnCompletedGameStats(
  gameDoc: ChessGameDoc,
  myUid: string,
): Promise<{ applied: boolean; delta: number }> {
  if (!gameDoc.rated || gameDoc.status !== 'completed' || gameDoc.result === '*') {
    return { applied: false, delta: 0 };
  }
  if (gameDoc.mode !== 'online' && gameDoc.mode !== 'friend' && gameDoc.mode !== 'custom') {
    return { applied: false, delta: 0 };
  }
  if (!gameDoc.whiteUid || !gameDoc.blackUid || gameDoc.whiteUid === gameDoc.blackUid) {
    return { applied: false, delta: 0 };
  }

  const amWhite = gameDoc.whiteUid === myUid;
  const amBlack = gameDoc.blackUid === myUid;
  if (!amWhite && !amBlack) {
    return { applied: false, delta: 0 };
  }

  const claimId = `${gameDoc.id}_${myUid}`;
  const claimRef = doc(db, 'eloClaims', claimId);
  const userRef = doc(db, 'users', myUid);

  const outcome: 'win' | 'loss' | 'draw' =
    gameDoc.result === '1/2-1/2'
      ? 'draw'
      : (gameDoc.result === '1-0' && amWhite) || (gameDoc.result === '0-1' && amBlack)
        ? 'win'
        : 'loss';

  const delta = Math.max(
    -45,
    Math.min(45, Math.round(amWhite ? gameDoc.ratingDeltaWhite : gameDoc.ratingDeltaBlack)),
  );

  try {
    const applied = await runTransaction(db, async (tx) => {
      const [claimSnap, userSnap] = await Promise.all([tx.get(claimRef), tx.get(userRef)]);
      if (claimSnap.exists() || !userSnap.exists()) {
        return false; // Already applied (e.g. refresh or double trigger)
      }

      const current = userSnap.data() as UserPublicProfile;
      if (current.lastRatedGameId === gameDoc.id) {
        return false;
      }

      const newRating = Math.min(3500, Math.max(100, current.rating + delta));
      const highestRating = Math.max(current.highestRating, newRating);
      const now = serverTimestamp();

      tx.set(claimRef, {
        gameId: gameDoc.id,
        uid: myUid,
        delta,
        outcome,
        createdAt: now,
      });

      tx.update(userRef, {
        rating: newRating,
        highestRating,
        gamesPlayed: current.gamesPlayed + 1,
        wins: current.wins + (outcome === 'win' ? 1 : 0),
        losses: current.losses + (outcome === 'loss' ? 1 : 0),
        draws: current.draws + (outcome === 'draw' ? 1 : 0),
        lastRatedGameId: gameDoc.id,
        lastRatedAt: now,
        updatedAt: now,
      });

      return true;
    });

    return { applied, delta };
  } catch {
    return { applied: false, delta: 0 };
  }
}

export async function archiveFinishedSoloGame(
  profile: UserPublicProfile,
  payload: {
    mode: GameMode;
    whiteName: string;
    blackName: string;
    timeControl: string;
    initialSeconds: number;
    incrementSeconds: number;
    fen: string;
    pgn: string;
    moveCount: number;
    result: '1-0' | '0-1' | '1/2-1/2';
    resultReason: string;
    playerIsWhite: boolean;
  },
): Promise<void> {
  const gameId = makeId('arch');
  const now = serverTimestamp();
  try {
    await setDoc(doc(db, 'games', gameId), {
      roomCode: '',
      mode: payload.mode,
      visibility: 'public',
      rated: false,
      timeControl: payload.timeControl,
      initialSeconds: payload.initialSeconds,
      incrementSeconds: payload.incrementSeconds,
      whiteUid: payload.playerIsWhite ? profile.uid : '',
      whiteName: payload.whiteName.slice(0, 40),
      whiteRating: payload.playerIsWhite ? profile.rating : 400,
      blackUid: payload.playerIsWhite ? '' : profile.uid,
      blackName: payload.blackName.slice(0, 40),
      blackRating: payload.playerIsWhite ? 400 : profile.rating,
      fen: payload.fen,
      pgn: payload.pgn.slice(0, 15000),
      moveCount: payload.moveCount,
      lastMoveUci: '',
      turn: 'w',
      whiteTimeMs: 0,
      blackTimeMs: 0,
      status: 'completed',
      result: payload.result,
      resultReason: payload.resultReason.slice(0, 40),
      drawOfferBy: '',
      ratingDeltaWhite: 0,
      ratingDeltaBlack: 0,
      spectatorCount: 0,
      creatorUid: profile.uid,
      participantUids: [profile.uid],
      createdAt: now,
      updatedAt: now,
    });
  } catch {
    // Non-fatal archive failure
  }
}

/** Realtime chat subscription — ONLY active inside the game room */
export function subscribeToGameMessages(
  gameId: string,
  onMessages: (messages: GameChatMessage[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'games', gameId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      onMessages(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GameChatMessage, 'id'>) })),
      );
    },
    (error) => {
      if (onError) {
        onError(error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, `games/${gameId}/messages`);
    },
  );
}

export async function sendGameChatMessage(
  gameId: string,
  profile: UserPublicProfile,
  rawText: string,
): Promise<void> {
  const check = sanitizeChatMessage(rawText);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid chat message.');
  }
  try {
    await addDoc(collection(db, 'games', gameId, 'messages'), {
      senderUid: profile.uid,
      senderName: profile.username,
      text: check.text,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `games/${gameId}/messages`);
  }
}

export async function fetchLivePublicGames(): Promise<ChessGameDoc[]> {
  try {
    const q = query(
      collection(db, 'games'),
      where('visibility', '==', 'public'),
      where('status', '==', 'active'),
      orderBy('updatedAt', 'desc'),
      limit(12),
    );
    const snap = await getDocs(q).catch(() =>
      getDocs(
        query(
          collection(db, 'games'),
          where('visibility', '==', 'public'),
          where('status', '==', 'active'),
          limit(12),
        ),
      ),
    );
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChessGameDoc, 'id'>) }));
    return filterFreshLivePublicGames(items, { nowMs: getEstimatedServerNowMs() });
  } catch {
    return [];
  }
}

/** Bounded one-time query for open public rooms waiting for an opponent (no onSnapshot) */
export async function fetchOpenWaitingRooms(excludeUid?: string): Promise<ChessGameDoc[]> {
  try {
    const q = query(
      collection(db, 'games'),
      where('visibility', '==', 'public'),
      where('status', '==', 'waiting'),
      orderBy('updatedAt', 'desc'),
      limit(15),
    );
    const snap = await getDocs(q).catch(() =>
      getDocs(
        query(
          collection(db, 'games'),
          where('visibility', '==', 'public'),
          where('status', '==', 'waiting'),
          limit(15),
        ),
      ),
    );
    const rooms = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChessGameDoc, 'id'>) }));
    return filterOpenPublicWaitingRooms(rooms, {
      excludeUid,
      nowMs: getEstimatedServerNowMs(),
    });
  } catch {
    return [];
  }
}

/** Creates a color-swapped rematch room and notifies the previous opponent automatically */
export async function createRematchRoom(
  me: UserPublicProfile,
  previousGame: ChessGameDoc,
): Promise<{ gameId: string; roomCode: string }> {
  const wasWhite = previousGame.whiteUid === me.uid;
  const nextColor: 'white' | 'black' = wasWhite ? 'black' : 'white';
  const oppUid = wasWhite ? previousGame.blackUid : previousGame.whiteUid;

  const created = await createOnlineRoom(me, {
    mode: 'friend',
    colorChoice: nextColor,
    timeControl: previousGame.timeControl || '10+0',
    rated: previousGame.rated,
    visibility: 'private',
  });

  if (oppUid && oppUid !== me.uid) {
    void sendMatchInviteNotification(
      me,
      oppUid,
      created.gameId,
      created.roomCode,
      previousGame.timeControl || '10+0',
    ).catch(() => {});
  }
  return created;
}

export async function abortWaitingGame(
  gameId: string,
  roomCode: string | undefined,
  uid: string,
): Promise<void> {
  const gameRef = doc(db, 'games', gameId);
  const codeRef = roomCode ? doc(db, 'roomCodes', roomCode) : null;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return;
      const fresh = snap.data() as ChessGameDoc;
      if (fresh.status !== 'waiting' || fresh.creatorUid !== uid) return;
      const codeSnap = codeRef ? await tx.get(codeRef) : null;
      tx.update(gameRef, {
        status: 'aborted',
        resultReason: 'aborted',
        updatedAt: serverTimestamp(),
      });
      if (codeRef && codeSnap?.exists()) {
        const lookup = codeSnap.data() as { creatorUid?: string; status?: string };
        if (lookup.creatorUid === uid && lookup.status !== 'closed') {
          tx.update(codeRef, { status: 'closed' });
        }
      }
    });
  } catch {
    // Non-fatal cancel
  }
}

export interface GameHistoryPageResult {
  games: ChessGameDoc[];
  lastCursor: DocumentSnapshot | null;
  hasMore: boolean;
}

export async function fetchUserGameHistory(
  uid: string,
  options?: { cursor?: DocumentSnapshot | null; pageSize?: number },
): Promise<GameHistoryPageResult> {
  const pageSize = options?.pageSize ?? 20;
  const cursor = options?.cursor ?? null;
  try {
    const constraints = [
      where('participantUids', 'array-contains', uid),
      orderBy('updatedAt', 'desc'),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(pageSize + 1),
    ];
    const snap = await getDocs(query(collection(db, 'games'), ...constraints));
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      games: pageDocs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChessGameDoc, 'id'>) })),
      lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch {
    try {
      const q = query(
        collection(db, 'games'),
        where('participantUids', 'array-contains', uid),
        limit(pageSize),
      );
      const snap = await getDocs(q);
      const games = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ChessGameDoc, 'id'>) }))
        .sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt));
      return { games, lastCursor: null, hasMore: false };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'games');
    }
  }
}
