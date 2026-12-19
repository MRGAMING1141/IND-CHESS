import { Chess } from 'chess.js';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromServer,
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
import { auth, db, handleFirestoreError, OperationType } from './firebase';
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
  type AbandonClaimOutcome,
} from '../chess/hardening';
import { pickBestMatchmakingCandidate } from '../chess/matchHelpers';
import { sendMatchInviteNotification } from './socialService';
import {
  getOrCreateDeviceId,
  loadRecentRatedPeers,
  recordRecentRatedMatchPeer,
} from './localStore';
import {
  evaluateRoomJoinState,
  HOST_STALE_WAITING_TTL_MS,
  isValidNormalizedRoomCode,
  isWaitingRoomExpired,
  logRoomJoinDiagnostic,
  normalizeRoomCode,
  ROOM_WAITING_TTL_MS,
  RoomJoinError,
} from '../utils/roomCode';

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
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    let res: Response;
    try {
      res = await fetch('/api/client-fingerprint', { signal: controller.signal });
    } finally {
      window.clearTimeout(timeoutId);
    }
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

function extractFirestoreErrorMeta(err: unknown): { code: string | null; message: string } {
  if (!err || typeof err !== 'object') {
    return { code: null, message: typeof err === 'string' ? err : String(err) };
  }
  const code = typeof (err as { code?: unknown }).code === 'string' ? ((err as { code: string }).code) : null;
  const message =
    err instanceof Error
      ? err.message
      : typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : String(err);
  return { code, message };
}

/** Finds an active (<15m) waiting room owned by this user, auto-abandoning any expired (>15m) ones */
export async function findUserOpenWaitingRoom(uid: string): Promise<ChessGameDoc | null> {
  if (!uid) return null;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'games'),
        where('creatorUid', '==', uid),
        limit(15),
      ),
    );
    if (snap.empty) return null;
    const nowServer = getEstimatedServerNowMs();
    const expiredDocs: { ref: (typeof snap.docs)[number]['ref']; roomCode: string }[] = [];
    let freshRoom: ChessGameDoc | null = null;

    for (const d of snap.docs) {
      const data = { id: d.id, ...(d.data() as Omit<ChessGameDoc, 'id'>) };
      if (data.status !== 'waiting') continue;
      const createdMs = timestampToMs(data.createdAt);
      const updatedMs = timestampToMs(data.updatedAt);
      if (isWaitingRoomExpired(createdMs, updatedMs, nowServer, ROOM_WAITING_TTL_MS)) {
        expiredDocs.push({ ref: d.ref, roomCode: data.roomCode });
      } else if (!freshRoom) {
        freshRoom = data;
      }
    }

    if (expiredDocs.length > 0) {
      const batch = writeBatch(db);
      const now = serverTimestamp();
      expiredDocs.forEach(({ ref }) => {
        batch.update(ref, { status: 'aborted', resultReason: 'aborted', updatedAt: now });
      });
      await batch.commit().catch(() => {});
      await Promise.allSettled(
        expiredDocs
          .filter((x) => Boolean(x.roomCode))
          .map((x) => updateDoc(doc(db, 'roomCodes', x.roomCode), { status: 'closed' })),
      );
    }

    return freshRoom;
  } catch {
    return null;
  }
}

/** Marks stale/leftover waiting rooms owned by this host as aborted so ghost rooms disappear */
export async function cleanupOwnWaitingRooms(
  uid: string,
  options?: { onlyOlderThanMs?: number },
): Promise<void> {
  if (!uid) return;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'games'),
        where('creatorUid', '==', uid),
        limit(15),
      ),
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    const now = serverTimestamp();
    const nowMs = getEstimatedServerNowMs();
    const roomCodesToClose: string[] = [];
    let updatesCount = 0;

    snap.docs.forEach((d) => {
      const data = d.data() as ChessGameDoc;
      if (data.status !== 'waiting') return;
      if (options?.onlyOlderThanMs) {
        const refMs = timestampToMs(data.createdAt || data.updatedAt);
        if (refMs > 0 && nowMs - refMs <= options.onlyOlderThanMs) {
          return;
        }
      }
      batch.update(d.ref, {
        status: 'aborted',
        resultReason: 'aborted',
        updatedAt: now,
      });
      updatesCount += 1;
      if (data.roomCode) {
        roomCodesToClose.push(data.roomCode);
      }
    });

    if (updatesCount === 0) return;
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
): Promise<{ gameId: string; roomCode: string; reused?: boolean }> {
  const tc = parseTimeControl(options.timeControl);

  // Expire genuinely stale rooms first. Only reuse a fresh waiting room if the
  // requested settings match; otherwise close the old room before creating the new one.
  await cleanupOwnWaitingRooms(profile.uid, { onlyOlderThanMs: HOST_STALE_WAITING_TTL_MS });
  const existingRoom = await findUserOpenWaitingRoom(profile.uid);
  if (existingRoom) {
    const matchesRequest =
      existingRoom.mode === options.mode &&
      existingRoom.visibility === options.visibility &&
      existingRoom.timeControl === tc.label &&
      existingRoom.rated === options.rated;
    if (matchesRequest) {
      return { gameId: existingRoom.id, roomCode: existingRoom.roomCode, reused: true };
    }
    await abortWaitingGame(existingRoom.id, existingRoom.roomCode, profile.uid);
  }

  const gameId = makeId('game');
  const roomCode = normalizeRoomCode(generateRoomCode());
  const roomCodeLower = roomCode.toLowerCase();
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

  const safeUsername = (profile.username || 'Player').trim().slice(0, 40) || 'Player';
  const safeRating = Math.min(3500, Math.max(100, Math.round(Number(profile.rating) || 400)));

  const gameData = {
    roomCode,
    roomCodeLower,
    mode: options.mode,
    visibility: options.visibility,
    rated: options.rated,
    timeControl: tc.label,
    initialSeconds: tc.initialSeconds,
    incrementSeconds: tc.incrementSeconds,
    whiteUid: resolvedColor === 'white' ? profile.uid : '',
    whiteName: resolvedColor === 'white' ? safeUsername : 'Waiting for opponent',
    whiteRating: resolvedColor === 'white' ? safeRating : 400,
    blackUid: resolvedColor === 'black' ? profile.uid : '',
    blackName: resolvedColor === 'black' ? safeUsername : 'Waiting for opponent',
    blackRating: resolvedColor === 'black' ? safeRating : 400,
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
      codeLower: roomCodeLower,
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

async function resolveGameIdFromCode(
  normalizedCode: string,
): Promise<{ gameId: string | null; lookupStatus: string | null; lookupCreatorUid: string | null }> {
  try {
    const codeSnap = await getDoc(doc(db, 'roomCodes', normalizedCode));
    if (codeSnap.exists()) {
      const lookup = codeSnap.data() as { gameId?: string; status?: string; creatorUid?: string };
      if (lookup.gameId) {
        return {
          gameId: lookup.gameId,
          lookupStatus: lookup.status ?? null,
          lookupCreatorUid: lookup.creatorUid ?? null,
        };
      }
    }
  } catch {
    // Fall through to direct query by normalized roomCode
  }

  // Fallback query directly against games collection (supports rooms without roomCodes doc)
  const pickBestDoc = (docs: { id: string; data: () => unknown }[]) => {
    const sorted = [...docs].sort((a, b) => {
      const da = a.data() as ChessGameDoc;
      const dbData = b.data() as ChessGameDoc;
      const rank = (s?: string) => (s === 'waiting' ? 0 : s === 'active' ? 1 : 2);
      const rankDiff = rank(da.status) - rank(dbData.status);
      if (rankDiff !== 0) return rankDiff;
      return timestampToMs(dbData.updatedAt) - timestampToMs(da.updatedAt);
    });
    const best = sorted[0];
    const data = best.data() as ChessGameDoc;
    return {
      gameId: best.id,
      lookupStatus: data.status ?? null,
      lookupCreatorUid: data.creatorUid ?? null,
    };
  };

  try {
    const gamesSnap = await getDocs(
      query(collection(db, 'games'), where('roomCode', '==', normalizedCode), limit(5)),
    );
    if (!gamesSnap.empty) {
      return pickBestDoc(gamesSnap.docs);
    }
  } catch {
    // Try roomCodeLower fallback before bubbling error
  }

  try {
    const gamesLowerSnap = await getDocs(
      query(collection(db, 'games'), where('roomCodeLower', '==', normalizedCode.toLowerCase()), limit(5)),
    );
    if (!gamesLowerSnap.empty) {
      return pickBestDoc(gamesLowerSnap.docs);
    }
  } catch {
    // Non-fatal fallback
  }

  return { gameId: null, lookupStatus: null, lookupCreatorUid: null };
}

export async function joinRoomByCode(
  rawCode: string,
  profile: UserPublicProfile,
): Promise<string> {
  const codeNormalized = normalizeRoomCode(rawCode);
  if (!isValidNormalizedRoomCode(codeNormalized)) {
    logRoomJoinDiagnostic({
      codeEntered: rawCode,
      codeNormalized,
      roomFound: false,
      roomStatus: null,
      hostId: null,
      myUid: profile.uid,
      isAlreadyInRoom: false,
      firestoreErrorCode: 'INVALID_CODE',
      firestoreErrorMessage: 'Enter a valid 6-character room code.',
    });
    throw new RoomJoinError('INVALID_CODE', 'Enter a valid 6-character room code.', {
      roomCode: codeNormalized,
    });
  }

  let resolved: { gameId: string | null; lookupStatus: string | null; lookupCreatorUid: string | null };
  try {
    resolved = await resolveGameIdFromCode(codeNormalized);
  } catch (error) {
    const meta = extractFirestoreErrorMeta(error);
    logRoomJoinDiagnostic({
      codeEntered: rawCode,
      codeNormalized,
      roomFound: false,
      roomStatus: null,
      hostId: null,
      myUid: profile.uid,
      isAlreadyInRoom: false,
      firestoreErrorCode: meta.code,
      firestoreErrorMessage: meta.message,
    });
    handleFirestoreError(error, OperationType.GET, `roomCodes/${codeNormalized}`);
  }

  if (!resolved.gameId) {
    logRoomJoinDiagnostic({
      codeEntered: rawCode,
      codeNormalized,
      roomFound: false,
      roomStatus: null,
      hostId: null,
      myUid: profile.uid,
      isAlreadyInRoom: false,
      firestoreErrorCode: 'ROOM_NOT_FOUND',
      firestoreErrorMessage: 'Room not found. Check the code and try again.',
    });
    throw new RoomJoinError('ROOM_NOT_FOUND', 'Room not found. Check the code and try again.', {
      roomCode: codeNormalized,
    });
  }

  await joinWaitingGame(resolved.gameId, profile, {
    codeEntered: rawCode,
    codeNormalized,
  });

  return resolved.gameId;
}

function buildSeatJoinUpdates(
  data: Pick<ChessGameDoc, 'whiteUid' | 'blackUid' | 'participantUids' | 'creatorUid'>,
  profile: UserPublicProfile,
  myDeviceId: string,
  myIpHash: string,
  now: ReturnType<typeof serverTimestamp>,
  gameId: string,
  normalizedRoomCode: string,
  roomStatus: string,
): Record<string, unknown> {
  const existingParticipants = Array.isArray(data.participantUids)
    ? data.participantUids.filter((u): u is string => typeof u === 'string' && u.length > 0)
    : data.creatorUid
      ? [data.creatorUid]
      : [];
  const nextParticipants = Array.from(new Set([...existingParticipants, profile.uid])).slice(0, 2);
  const safeUsername = (profile.username || 'Player').trim().slice(0, 40) || 'Player';
  const safeRating = Math.min(3500, Math.max(100, Math.round(Number(profile.rating) || 400)));
  const safeDeviceId = (myDeviceId || '').slice(0, 64);
  const safeIpHash = (myIpHash || '').slice(0, 64);

  const updates: Record<string, unknown> = {
    status: 'active',
    participantUids: nextParticipants,
    turnStartedAt: now,
    // Reset BOTH players' presence heartbeats when transitioning waiting -> active
    // so a host who waited >20s for a friend/public join is never immediately flagged abandoned.
    whiteLastSeenAt: now,
    blackLastSeenAt: now,
    updatedAt: now,
  };

  if (!data.whiteUid) {
    updates.whiteUid = profile.uid;
    updates.whiteName = safeUsername;
    updates.whiteRating = safeRating;
    updates.whiteDeviceId = safeDeviceId;
    updates.whiteIpHash = safeIpHash;
  } else if (!data.blackUid) {
    updates.blackUid = profile.uid;
    updates.blackName = safeUsername;
    updates.blackRating = safeRating;
    updates.blackDeviceId = safeDeviceId;
    updates.blackIpHash = safeIpHash;
  } else {
    throw new RoomJoinError('ROOM_FULL', 'This game already started', {
      gameId,
      roomCode: normalizedRoomCode,
      roomStatus,
    });
  }

  return updates;
}

async function readGameFresh(gameRef: ReturnType<typeof doc>) {
  try {
    return await getDocFromServer(gameRef);
  } catch {
    return getDoc(gameRef);
  }
}

export async function joinWaitingGame(
  gameId: string,
  profile: UserPublicProfile,
  context?: { codeEntered?: string; codeNormalized?: string },
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== profile.uid) {
    throw new RoomJoinError(
      'ROOM_PERMISSION_DENIED',
      'Could not join room: your sign-in session expired. Please sign out and sign in again.',
      { gameId, roomCode: context?.codeNormalized },
    );
  }

  const gameRef = doc(db, 'games', gameId);
  const myDeviceId = getOrCreateDeviceId();
  let myIpHash = '';
  const recentPeers = loadRecentRatedPeers();

  let diagSnapshot: RoomJoinDiagnosticSnapshot = {
    roomFound: false,
    roomStatus: null,
    hostId: null,
    isAlreadyInRoom: false,
  };

  let matchedRoomCode = '';
  let expiredRoomCode = '';

  try {
    // Check ownership directly from server before any join-side work or transaction.
    // A host must never be submitted as Player 2 in their own waiting room.
    const initialSnap = await readGameFresh(gameRef);
    if (!initialSnap.exists()) {
      throw new RoomJoinError('ROOM_NOT_FOUND', 'Room not found. Check the code and try again.', {
        gameId,
        roomCode: context?.codeNormalized,
      });
    }
    const initialData = initialSnap.data() as ChessGameDoc;
    const initialEvaluation = evaluateRoomJoinState({
      status: initialData.status,
      creatorUid: initialData.creatorUid,
      whiteUid: initialData.whiteUid,
      blackUid: initialData.blackUid,
      participantUids: Array.isArray(initialData.participantUids) ? initialData.participantUids : [],
      myUid: profile.uid,
      createdAtMs: timestampToMs(initialData.createdAt),
      updatedAtMs: timestampToMs(initialData.updatedAt),
      nowMs: getEstimatedServerNowMs(),
    });
    diagSnapshot = {
      roomFound: true,
      roomStatus: initialData.status,
      hostId: initialData.creatorUid,
      isAlreadyInRoom: initialEvaluation.isAlreadyInRoom,
    };
    if (!initialEvaluation.canJoin) {
      logRoomJoinDiagnostic({
        codeEntered: context?.codeEntered ?? context?.codeNormalized ?? gameId,
        codeNormalized: context?.codeNormalized ?? normalizeRoomCode(initialData.roomCode || ''),
        roomFound: true,
        roomStatus: initialData.status,
        hostId: initialData.creatorUid,
        myUid: profile.uid,
        isAlreadyInRoom: initialEvaluation.isAlreadyInRoom,
        firestoreErrorCode: initialEvaluation.errorCode ?? 'ROOM_UNAVAILABLE',
        firestoreErrorMessage: initialEvaluation.message ?? 'This room is unavailable.',
      });
      throw new RoomJoinError(
        initialEvaluation.errorCode ?? 'ROOM_PLAYING',
        initialEvaluation.message ?? 'This room is unavailable.',
        { gameId, roomCode: initialData.roomCode, roomStatus: initialData.status },
      );
    }

    const fingerprint = await getClientFingerprint();
    myIpHash = fingerprint.ipHash;
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) {
        throw new RoomJoinError('ROOM_NOT_FOUND', 'Room not found. Check the code and try again.', {
          gameId,
          roomCode: context?.codeNormalized,
        });
      }

      const data = snap.data() as ChessGameDoc;
      const normalizedRoomCode = normalizeRoomCode(data.roomCode || context?.codeNormalized || '');
      const existingParticipants = Array.isArray(data.participantUids)
        ? data.participantUids.filter((u): u is string => typeof u === 'string' && u.length > 0)
        : data.creatorUid
          ? [data.creatorUid]
          : [];

      const evaluation = evaluateRoomJoinState({
        status: data.status,
        creatorUid: data.creatorUid,
        whiteUid: data.whiteUid,
        blackUid: data.blackUid,
        participantUids: existingParticipants,
        myUid: profile.uid,
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
        nowMs: getEstimatedServerNowMs(),
      });

      diagSnapshot = {
        roomFound: true,
        roomStatus: data.status,
        hostId: data.creatorUid,
        isAlreadyInRoom: evaluation.isAlreadyInRoom,
      };

      if (!evaluation.canJoin) {
        if (evaluation.isExpired && data.status === 'waiting') {
          expiredRoomCode = normalizedRoomCode;
          try {
            tx.update(gameRef, {
              status: 'aborted',
              resultReason: 'aborted',
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Non-fatal expiration marker
          }
        }
        throw new RoomJoinError(
          evaluation.errorCode ?? 'ROOM_PLAYING',
          evaluation.message ?? 'This game already started',
          {
            gameId,
            roomCode: normalizedRoomCode,
            roomStatus: data.status,
          },
        );
      }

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
        throw new RoomJoinError(
          'ANTI_FARM_BLOCKED',
          farmCheck.reason || 'Rated match blocked by fair-play anti-farming check.',
          {
            gameId,
            roomCode: normalizedRoomCode,
            roomStatus: data.status,
          },
        );
      }

      const updates = buildSeatJoinUpdates(
        data,
        profile,
        myDeviceId,
        myIpHash,
        serverTimestamp(),
        gameId,
        normalizedRoomCode,
        data.status,
      );

      tx.update(gameRef, updates);
      matchedRoomCode = normalizedRoomCode;
    });

    // Best-effort lookup status sync after primary game join succeeds (never aborts room join)
    if (isValidNormalizedRoomCode(matchedRoomCode)) {
      void updateDoc(doc(db, 'roomCodes', matchedRoomCode), { status: 'matched' }).catch(() => {});
    }

    if (myIpHash) {
      recordRecentRatedMatchPeer(`ip:${myIpHash}`);
    }
  } catch (error) {
    if (isValidNormalizedRoomCode(expiredRoomCode)) {
      void updateDoc(doc(db, 'roomCodes', expiredRoomCode), { status: 'closed' }).catch(() => {});
    }
    const meta = extractFirestoreErrorMeta(error);
    logRoomJoinDiagnostic({
      codeEntered: context?.codeEntered ?? context?.codeNormalized ?? gameId,
      codeNormalized: context?.codeNormalized ?? gameId,
      roomFound: diagSnapshot.roomFound,
      roomStatus: diagSnapshot.roomStatus,
      hostId: diagSnapshot.hostId,
      myUid: profile.uid,
      isAlreadyInRoom: diagSnapshot.isAlreadyInRoom,
      firestoreErrorCode: error instanceof RoomJoinError ? error.code : meta.code,
      firestoreErrorMessage: meta.message,
    });

    if (error instanceof RoomJoinError) {
      throw error;
    }

    // Handle concurrent race or permission rejection honestly by checking latest live server state
    if (isPermissionDeniedError(error) || meta.code === 'aborted' || meta.code === 'failed-precondition') {
      try {
        const latestSnap = await readGameFresh(gameRef);
        if (latestSnap.exists()) {
          const latest = latestSnap.data() as ChessGameDoc;
          const latestCode = normalizeRoomCode(latest.roomCode || context?.codeNormalized || '');
          const postEval = evaluateRoomJoinState({
            status: latest.status,
            creatorUid: latest.creatorUid,
            whiteUid: latest.whiteUid,
            blackUid: latest.blackUid,
            participantUids: Array.isArray(latest.participantUids) ? latest.participantUids : [],
            myUid: profile.uid,
            createdAtMs: timestampToMs(latest.createdAt),
            updatedAtMs: timestampToMs(latest.updatedAt),
            nowMs: getEstimatedServerNowMs(),
          });
          if (!postEval.canJoin) {
            throw new RoomJoinError(
              postEval.errorCode ?? 'ROOM_FULL',
              postEval.message ?? 'This game already started',
              { gameId, roomCode: latest.roomCode, roomStatus: latest.status },
            );
          }

          const oppDeviceId = latest.whiteUid ? latest.whiteDeviceId : latest.blackDeviceId;
          if (latest.rated && oppDeviceId && myDeviceId && oppDeviceId === myDeviceId) {
            throw new RoomJoinError(
              'ANTI_FARM_BLOCKED',
              'Rated match blocked: both players appear to be on the same device. Switch to Casual (Unrated) or use a second device.',
              { gameId, roomCode: latest.roomCode, roomStatus: latest.status },
            );
          }

          // Refresh ID token once and retry via direct updateDoc (no transaction wrapper)
          // in case mobile auth token went stale or transaction hit contention.
          try {
            await auth.currentUser?.getIdToken(true).catch(() => {});
            const fallbackUpdates = buildSeatJoinUpdates(
              latest,
              profile,
              myDeviceId,
              myIpHash,
              serverTimestamp(),
              gameId,
              latestCode,
              latest.status,
            );
            await updateDoc(gameRef, fallbackUpdates);
            if (isValidNormalizedRoomCode(latestCode)) {
              void updateDoc(doc(db, 'roomCodes', latestCode), { status: 'matched' }).catch(() => {});
            }
            if (myIpHash) {
              recordRecentRatedMatchPeer(`ip:${myIpHash}`);
            }
            return;
          } catch (retryErr) {
            const retryMeta = extractFirestoreErrorMeta(retryErr);
            const openSeat = !latest.whiteUid ? 'white' : !latest.blackUid ? 'black' : 'none';
            const authMatch = auth.currentUser?.uid === profile.uid;
            throw new RoomJoinError(
              'ROOM_PERMISSION_DENIED',
              `Join blocked by Firestore (${retryMeta.code || meta.code || 'access-denied'} · room=${latest.status} · rated=${latest.rated ? 'yes' : 'no'} · seat=${openSeat} · auth=${authMatch ? 'ok' : 'mismatch'}).`,
              { gameId, roomCode: latest.roomCode, roomStatus: latest.status },
            );
          }
        }
      } catch (postErr) {
        if (postErr instanceof RoomJoinError) {
          throw postErr;
        }
      }
    }

    if (isPermissionDeniedError(error)) {
      const authMatch = auth.currentUser?.uid === profile.uid;
      throw new RoomJoinError(
        'ROOM_PERMISSION_DENIED',
        `Join blocked by Firestore (${meta.code || 'access-denied'} · room=${diagSnapshot.roomStatus || 'unknown'} · auth=${authMatch ? 'ok' : 'mismatch'}).`,
        { gameId, roomCode: context?.codeNormalized },
      );
    }

    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

interface RoomJoinDiagnosticSnapshot {
  roomFound: boolean;
  roomStatus: string | null;
  hostId: string | null;
  isAlreadyInRoom: boolean;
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
    const safeMyName = (profile.username || 'Player').trim().slice(0, 40) || 'Player';
    const safeOppName = (opp.username || 'Player').trim().slice(0, 40) || 'Player';
    const safeMyRating = Math.min(3500, Math.max(100, Math.round(Number(profile.rating) || 400)));
    const safeOppRating = Math.min(3500, Math.max(100, Math.round(Number(opp.rating) || 400)));
    const safeMyDevice = (myDeviceId || '').slice(0, 64);
    const safeOppDevice = (opp.deviceId ?? '').slice(0, 64);
    const safeMyIp = (myIpHash || '').slice(0, 64);
    const safeOppIp = (opp.ipHash ?? '').slice(0, 64);
    tx.set(doc(db, 'games', gameId), {
      roomCode: '',
      mode: 'online',
      visibility: 'public',
      rated,
      timeControl: tc.label,
      initialSeconds: tc.initialSeconds,
      incrementSeconds: tc.incrementSeconds,
      whiteUid: meWhite ? profile.uid : opp.uid,
      whiteName: meWhite ? safeMyName : safeOppName,
      whiteRating: meWhite ? safeMyRating : safeOppRating,
      blackUid: meWhite ? opp.uid : profile.uid,
      blackName: meWhite ? safeOppName : safeMyName,
      blackRating: meWhite ? safeOppRating : safeMyRating,
      whiteDeviceId: meWhite ? safeMyDevice : safeOppDevice,
      blackDeviceId: meWhite ? safeOppDevice : safeMyDevice,
      whiteIpHash: meWhite ? safeMyIp : safeOppIp,
      blackIpHash: meWhite ? safeOppIp : safeMyIp,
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
    const rawTicketName = (profile.username || 'Player').trim().slice(0, 20);
    const safeTicketName = rawTicketName.length >= 3 ? rawTicketName : rawTicketName.padEnd(3, '_');
    const safeTicketRating = Math.min(3500, Math.max(100, Math.round(Number(profile.rating) || 400)));
    await setDoc(doc(db, 'matchmaking', ticketId), {
      uid: profile.uid,
      username: safeTicketName,
      rating: safeTicketRating,
      timeControl: tc.label,
      initialSeconds: tc.initialSeconds,
      incrementSeconds: tc.incrementSeconds,
      rated,
      status: 'searching',
      matchedGameId: '',
      deviceId: (myDeviceId || '').slice(0, 64),
      ipHash: (myIpHash || '').slice(0, 64),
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
  const colRef = collection(db, 'games', gameId, 'messages');
  let activeUnsub: Unsubscribe | null = null;
  let cancelled = false;
  let usedFallback = false;

  const mapDocs = (snapDocs: { id: string; data: () => unknown }[]) => {
    const mapped = snapDocs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<GameChatMessage, 'id'>),
    }));
    mapped.sort((a, b) => {
      const ta = timestampToMs(a.createdAt) || Number.MAX_SAFE_INTEGER;
      const tb = timestampToMs(b.createdAt) || Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });
    return mapped;
  };

  const attachFallback = () => {
    if (cancelled || usedFallback) return;
    usedFallback = true;
    const fallbackQ = query(colRef, limit(60));
    activeUnsub = onSnapshot(
      fallbackQ,
      (snap) => onMessages(mapDocs(snap.docs)),
      (error) => {
        if (onError) {
          onError(error);
          return;
        }
        handleFirestoreError(error, OperationType.LIST, `games/${gameId}/messages`);
      },
    );
  };

  const orderedQ = query(colRef, orderBy('createdAt', 'desc'), limit(60));
  activeUnsub = onSnapshot(
    orderedQ,
    (snap) => {
      onMessages(mapDocs(snap.docs));
    },
    (error) => {
      if (!usedFallback) {
        attachFallback();
        return;
      }
      if (onError) {
        onError(error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, `games/${gameId}/messages`);
    },
  );

  return () => {
    cancelled = true;
    if (activeUnsub) activeUnsub();
  };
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
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return;
      const fresh = snap.data() as ChessGameDoc;
      if (fresh.status !== 'waiting' || fresh.creatorUid !== uid) return;
      tx.update(gameRef, {
        status: 'aborted',
        resultReason: 'aborted',
        updatedAt: serverTimestamp(),
      });
    });
    const normalized = roomCode ? normalizeRoomCode(roomCode) : '';
    if (isValidNormalizedRoomCode(normalized)) {
      await updateDoc(doc(db, 'roomCodes', normalized), { status: 'closed' }).catch(() => {});
    }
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
