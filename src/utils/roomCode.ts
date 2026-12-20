export const ROOM_WAITING_TTL_MS = 15 * 60 * 1000;
export const HOST_STALE_WAITING_TTL_MS = 10 * 60 * 1000;

export type NormalizedRoomStatus = 'waiting' | 'playing' | 'finished' | 'abandoned';

export type JoinErrorCode =
  | 'INVALID_CODE'
  | 'ROOM_NOT_FOUND'
  | 'OWN_ROOM'
  | 'ALREADY_IN_ROOM'
  | 'ROOM_PLAYING'
  | 'ROOM_FINISHED'
  | 'ROOM_ABANDONED'
  | 'ROOM_FULL'
  | 'ANTI_FARM_BLOCKED'
  | 'ROOM_PERMISSION_DENIED';

export interface RoomJoinDiagnostic {
  codeEntered: string;
  codeNormalized: string;
  roomFound: boolean;
  roomStatus: string | null;
  hostId: string | null;
  myUid: string | null;
  isAlreadyInRoom: boolean;
  firestoreErrorCode: string | null;
  firestoreErrorMessage: string | null;
}

export class RoomJoinError extends Error {
  readonly code: JoinErrorCode;
  readonly gameId?: string;
  readonly roomCode?: string;
  readonly roomStatus?: string;

  constructor(
    code: JoinErrorCode,
    message: string,
    details?: { gameId?: string; roomCode?: string; roomStatus?: string },
  ) {
    super(message);
    this.name = 'RoomJoinError';
    this.code = code;
    this.gameId = details?.gameId;
    this.roomCode = details?.roomCode;
    this.roomStatus = details?.roomStatus;
  }
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidNormalizedRoomCode(code: string): boolean {
  return /^[A-Z0-9]{4,12}$/.test(code);
}

export function toLogicalRoomStatus(rawStatus: string): NormalizedRoomStatus {
  if (rawStatus === 'waiting') return 'waiting';
  if (rawStatus === 'active' || rawStatus === 'playing') return 'playing';
  if (rawStatus === 'completed' || rawStatus === 'finished') return 'finished';
  return 'abandoned';
}

export function isWaitingRoomExpired(
  createdAtMs: number,
  updatedAtMs: number,
  nowMs: number = Date.now(),
  ttlMs: number = ROOM_WAITING_TTL_MS,
): boolean {
  const refMs = createdAtMs > 0 ? createdAtMs : updatedAtMs;
  if (!Number.isFinite(refMs) || refMs <= 0) return false;
  return nowMs - refMs > ttlMs;
}

export interface RoomJoinEvaluation {
  canJoin: boolean;
  errorCode?: JoinErrorCode;
  message?: string;
  isAlreadyInRoom: boolean;
  isExpired: boolean;
  logicalStatus: NormalizedRoomStatus;
}

export function evaluateRoomJoinState(input: {
  status: string;
  creatorUid: string;
  whiteUid: string;
  blackUid: string;
  participantUids: string[];
  myUid: string;
  createdAtMs: number;
  updatedAtMs: number;
  nowMs?: number;
}): RoomJoinEvaluation {
  const logicalStatus = toLogicalRoomStatus(input.status);
  const isParticipant =
    input.participantUids.includes(input.myUid) ||
    input.whiteUid === input.myUid ||
    input.blackUid === input.myUid;

  if (logicalStatus === 'finished') {
    return {
      canJoin: false,
      errorCode: 'ROOM_FINISHED',
      message: 'This room is finished. Create new room',
      isAlreadyInRoom: isParticipant,
      isExpired: false,
      logicalStatus,
    };
  }

  if (logicalStatus === 'abandoned') {
    return {
      canJoin: false,
      errorCode: 'ROOM_ABANDONED',
      message: 'Room expired',
      isAlreadyInRoom: isParticipant,
      isExpired: true,
      logicalStatus,
    };
  }

  if (logicalStatus === 'playing') {
    if (isParticipant) {
      return {
        canJoin: false,
        errorCode: 'ALREADY_IN_ROOM',
        message: 'You are already in this room',
        isAlreadyInRoom: true,
        isExpired: false,
        logicalStatus,
      };
    }
    return {
      canJoin: false,
      errorCode: 'ROOM_PLAYING',
      message: 'This game already started',
      isAlreadyInRoom: false,
      isExpired: false,
      logicalStatus,
    };
  }

  // Status is 'waiting'
  const expired = isWaitingRoomExpired(input.createdAtMs, input.updatedAtMs, input.nowMs);
  if (expired) {
    return {
      canJoin: false,
      errorCode: 'ROOM_ABANDONED',
      message: 'Room expired',
      isAlreadyInRoom: isParticipant,
      isExpired: true,
      logicalStatus: 'abandoned',
    };
  }

  if (input.creatorUid === input.myUid) {
    return {
      canJoin: false,
      errorCode: 'OWN_ROOM',
      message: 'This is your room, wait for opponent',
      isAlreadyInRoom: true,
      isExpired: false,
      logicalStatus,
    };
  }

  if (isParticipant) {
    return {
      canJoin: false,
      errorCode: 'ALREADY_IN_ROOM',
      message: 'You are already in this room',
      isAlreadyInRoom: true,
      isExpired: false,
      logicalStatus,
    };
  }

  const hasOpenSeat = !input.whiteUid || !input.blackUid;
  if (!hasOpenSeat) {
    return {
      canJoin: false,
      errorCode: 'ROOM_FULL',
      message: 'This game already started',
      isAlreadyInRoom: false,
      isExpired: false,
      logicalStatus,
    };
  }

  return {
    canJoin: true,
    isAlreadyInRoom: false,
    isExpired: false,
    logicalStatus,
  };
}

export function logRoomJoinDiagnostic(diag: RoomJoinDiagnostic): void {
  const isDev =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev) {
    console.debug('[IND Chess RoomJoin]', diag);
  }
}
