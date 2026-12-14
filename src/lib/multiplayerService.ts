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
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { ChessGameDoc, GameChatMessage, GameMode, UserPublicProfile } from '../chess/types';
import { generateRoomCode, parseTimeControl, sanitizeChatMessage } from '../chess/validation';
import { calculateEloDelta } from '../chess/elo';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export interface CreateRoomOptions {
  mode: GameMode;
  colorChoice: 'white' | 'black' | 'random';
  timeControl: string;
  rated: boolean;
  visibility: 'public' | 'private';
}

export async function createOnlineRoom(
  profile: UserPublicProfile,
  options: CreateRoomOptions,
): Promise<{ gameId: string; roomCode: string }> {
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
    fen: startFen,
    pgn: '',
    moveCount: 0,
    lastMoveUci: '',
    turn: 'w',
    whiteTimeMs: initialMs,
    blackTimeMs: initialMs,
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
    await setDoc(doc(db, 'games', gameId), gameData);
    await setDoc(doc(db, 'roomCodes', roomCode), {
      gameId,
      creatorUid: profile.uid,
      status: 'open',
      createdAt: now,
    });
    return { gameId, roomCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `games/${gameId}`);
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
    gameId = lookup.gameId;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Room code not found')) throw error;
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

      const updates: Record<string, unknown> = {
        status: 'active',
        participantUids: [...data.participantUids, profile.uid],
        updatedAt: serverTimestamp(),
      };

      if (!data.whiteUid) {
        updates.whiteUid = profile.uid;
        updates.whiteName = profile.username;
        updates.whiteRating = profile.rating;
      } else if (!data.blackUid) {
        updates.blackUid = profile.uid;
        updates.blackName = profile.username;
        updates.blackRating = profile.rating;
      } else {
        throw new Error('Both player seats are already taken.');
      }

      tx.update(gameRef, updates);
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('already') || error.message.includes('does not exist'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

export async function enterMatchmaking(
  profile: UserPublicProfile,
  timeControl: string,
  rated: boolean,
): Promise<{ matchedGameId: string | null; ticketId: string | null }> {
  const tc = parseTimeControl(timeControl);

  // Look for an active searching opponent with matching time control and rated mode
  const q = query(
    collection(db, 'matchmaking'),
    where('status', '==', 'searching'),
    where('timeControl', '==', tc.label),
    where('rated', '==', rated),
    limit(10),
  );

  try {
    const snap = await getDocs(q);
    const opponentDoc = snap.docs.find((d) => (d.data() as { uid: string }).uid !== profile.uid);

    if (opponentDoc) {
      const gameId = makeId('match');
      const opp = opponentDoc.data() as { uid: string; username: string; rating: number };
      const meWhite = Math.random() < 0.5;
      const initialMs = tc.initialSeconds * 1000;
      const startFen = new Chess().fen();

      await runTransaction(db, async (tx) => {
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
          fen: startFen,
          pgn: '',
          moveCount: 0,
          lastMoveUci: '',
          turn: 'w',
          whiteTimeMs: initialMs,
          blackTimeMs: initialMs,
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
      });

      return { matchedGameId: gameId, ticketId: null };
    }

    // No waiting opponent — enqueue our ticket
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

export function subscribeToMatchmakingTicket(
  ticketId: string,
  onMatched: (gameId: string) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'matchmaking', ticketId),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as { status: string; matchedGameId: string };
      if (data.status === 'matched' && data.matchedGameId) {
        onMatched(data.matchedGameId);
      }
    },
    (error) => handleFirestoreError(error, OperationType.GET, `matchmaking/${ticketId}`),
  );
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

export function subscribeToGame(
  gameId: string,
  onUpdate: (game: ChessGameDoc | null) => void,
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
    (error) => handleFirestoreError(error, OperationType.GET, `games/${gameId}`),
  );
}

export async function submitOnlineMove(
  gameDoc: ChessGameDoc,
  from: string,
  to: string,
  promotion: string | undefined,
  whiteTimeMs: number,
  blackTimeMs: number,
  myProfile: UserPublicProfile,
): Promise<boolean> {
  const chess = new Chess();
  if (gameDoc.pgn) {
    chess.loadPgn(gameDoc.pgn);
  } else {
    chess.load(gameDoc.fen);
  }

  const applied = chess.move({ from, to, promotion });
  if (!applied) return false;

  const isGameOver = chess.isGameOver();
  let status: ChessGameDoc['status'] = 'active';
  let result: ChessGameDoc['result'] = '*';
  let resultReason = '';
  let ratingDeltaWhite = 0;
  let ratingDeltaBlack = 0;

  if (isGameOver) {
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

    if (gameDoc.rated) {
      const elo = calculateEloDelta(
        gameDoc.whiteRating,
        gameDoc.blackRating,
        myProfile.gamesPlayed,
        15,
        result,
      );
      ratingDeltaWhite = elo.whiteDelta;
      ratingDeltaBlack = elo.blackDelta;
    }
  }

  // Apply increment to moving side
  const nextWhiteMs =
    applied.color === 'w'
      ? Math.min(7200000, Math.max(0, Math.round(whiteTimeMs + gameDoc.incrementSeconds * 1000)))
      : Math.min(7200000, Math.max(0, Math.round(whiteTimeMs)));
  const nextBlackMs =
    applied.color === 'b'
      ? Math.min(7200000, Math.max(0, Math.round(blackTimeMs + gameDoc.incrementSeconds * 1000)))
      : Math.min(7200000, Math.max(0, Math.round(blackTimeMs)));

  try {
    await updateDoc(doc(db, 'games', gameDoc.id), {
      fen: chess.fen(),
      pgn: chess.pgn().slice(0, 15000),
      moveCount: gameDoc.moveCount + 1,
      lastMoveUci: from + to + (promotion ?? ''),
      turn: chess.turn(),
      whiteTimeMs: nextWhiteMs,
      blackTimeMs: nextBlackMs,
      status,
      result,
      resultReason,
      drawOfferBy: '',
      ratingDeltaWhite,
      ratingDeltaBlack,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameDoc.id}`);
  }
}

export async function resignOnlineGame(
  gameDoc: ChessGameDoc,
  resigningUid: string,
  myProfile: UserPublicProfile,
): Promise<void> {
  const isWhite = gameDoc.whiteUid === resigningUid;
  const result: '1-0' | '0-1' = isWhite ? '0-1' : '1-0';
  let ratingDeltaWhite = 0;
  let ratingDeltaBlack = 0;

  if (gameDoc.rated) {
    const elo = calculateEloDelta(gameDoc.whiteRating, gameDoc.blackRating, myProfile.gamesPlayed, 15, result);
    ratingDeltaWhite = elo.whiteDelta;
    ratingDeltaBlack = elo.blackDelta;
  }

  try {
    await updateDoc(doc(db, 'games', gameDoc.id), {
      status: 'completed',
      result,
      resultReason: 'resignation',
      drawOfferBy: '',
      ratingDeltaWhite,
      ratingDeltaBlack,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameDoc.id}`);
  }
}

export async function offerOnlineDraw(gameId: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'games', gameId), {
      drawOfferBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

export async function acceptOnlineDraw(gameDoc: ChessGameDoc, myProfile: UserPublicProfile): Promise<void> {
  let ratingDeltaWhite = 0;
  let ratingDeltaBlack = 0;
  if (gameDoc.rated) {
    const elo = calculateEloDelta(gameDoc.whiteRating, gameDoc.blackRating, myProfile.gamesPlayed, 15, '1/2-1/2');
    ratingDeltaWhite = elo.whiteDelta;
    ratingDeltaBlack = elo.blackDelta;
  }
  try {
    await updateDoc(doc(db, 'games', gameDoc.id), {
      status: 'completed',
      result: '1/2-1/2',
      resultReason: 'draw_agreement',
      drawOfferBy: '',
      ratingDeltaWhite,
      ratingDeltaBlack,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameDoc.id}`);
  }
}

export async function declineOnlineDraw(gameId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'games', gameId), {
      drawOfferBy: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

export async function claimOnlineTimeout(
  gameDoc: ChessGameDoc,
  flaggedSide: 'w' | 'b',
  myProfile: UserPublicProfile,
): Promise<void> {
  const result: '1-0' | '0-1' = flaggedSide === 'w' ? '0-1' : '1-0';
  let ratingDeltaWhite = 0;
  let ratingDeltaBlack = 0;
  if (gameDoc.rated) {
    const elo = calculateEloDelta(gameDoc.whiteRating, gameDoc.blackRating, myProfile.gamesPlayed, 15, result);
    ratingDeltaWhite = elo.whiteDelta;
    ratingDeltaBlack = elo.blackDelta;
  }
  try {
    await updateDoc(doc(db, 'games', gameDoc.id), {
      status: 'completed',
      result,
      resultReason: 'timeout',
      whiteTimeMs: flaggedSide === 'w' ? 0 : gameDoc.whiteTimeMs,
      blackTimeMs: flaggedSide === 'b' ? 0 : gameDoc.blackTimeMs,
      drawOfferBy: '',
      ratingDeltaWhite,
      ratingDeltaBlack,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameDoc.id}`);
  }
}

export async function applyOwnCompletedGameStats(
  profile: UserPublicProfile,
  outcome: 'win' | 'loss' | 'draw',
  ratingDelta: number,
): Promise<void> {
  const clampedDelta = Math.max(-45, Math.min(45, Math.round(ratingDelta)));
  const newRating = Math.min(3500, Math.max(100, profile.rating + clampedDelta));
  const highestRating = Math.max(profile.highestRating, newRating);

  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      rating: newRating,
      highestRating,
      gamesPlayed: profile.gamesPlayed + 1,
      wins: profile.wins + (outcome === 'win' ? 1 : 0),
      losses: profile.losses + (outcome === 'loss' ? 1 : 0),
      draws: profile.draws + (outcome === 'draw' ? 1 : 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${profile.uid}`);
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

export function subscribeToGameMessages(
  gameId: string,
  onMessages: (messages: GameChatMessage[]) => void,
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
    (error) => handleFirestoreError(error, OperationType.LIST, `games/${gameId}/messages`),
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
      limit(12),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChessGameDoc, 'id'>) }));
  } catch {
    return [];
  }
}

export async function fetchUserGameHistory(uid: string): Promise<ChessGameDoc[]> {
  try {
    const q = query(
      collection(db, 'games'),
      where('participantUids', 'array-contains', uid),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ChessGameDoc, 'id'>) }))
      .sort((a, b) => {
        const ta = (a.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const tb = (b.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return tb - ta;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'games');
  }
}
