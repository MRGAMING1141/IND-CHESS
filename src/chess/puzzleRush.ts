import type { ChessPuzzle } from './types';

export const PUZZLE_RUSH_DURATION_SEC = 180;
export const PUZZLE_RUSH_MAX_STRIKES = 3;

export type PuzzleRushMode = '3min' | '5min' | 'survival';

export interface PuzzleRushModeMeta {
  id: PuzzleRushMode;
  label: string;
  durationSec: number | null; // null = untimed survival
  description: string;
}

export const PUZZLE_RUSH_MODES: readonly PuzzleRushModeMeta[] = [
  { id: '3min', label: '3 min', durationSec: 180, description: '3:00 blitz tactics · 3 strikes' },
  { id: '5min', label: '5 min', durationSec: 300, description: '5:00 rapid tactics · 3 strikes' },
  { id: 'survival', label: 'Survival', durationSec: null, description: 'Untimed climb · 3 strikes' },
];

export function getRushDurationForMode(mode: PuzzleRushMode): number | null {
  if (mode === '5min') return 300;
  if (mode === 'survival') return null;
  return PUZZLE_RUSH_DURATION_SEC;
}

export interface PuzzleRushState {
  phase: 'idle' | 'active' | 'finished';
  mode: PuzzleRushMode;
  endReason: 'timeout' | 'strikes' | 'completed' | null;
  score: number;
  streak: number;
  bestStreakInRun: number;
  strikes: number;
  secondsRemaining: number;
  queueIds: string[];
  queueIndex: number;
}

export function buildPuzzleRushQueue(puzzles: Pick<ChessPuzzle, 'id' | 'rating'>[]): string[] {
  return [...puzzles]
    .sort((a, b) => a.rating - b.rating)
    .map((p) => p.id);
}

export function createInitialRushState(
  puzzles: Pick<ChessPuzzle, 'id' | 'rating'>[],
  mode: PuzzleRushMode = '3min',
): PuzzleRushState {
  const duration = getRushDurationForMode(mode);
  return {
    phase: 'idle',
    mode,
    endReason: null,
    score: 0,
    streak: 0,
    bestStreakInRun: 0,
    strikes: 0,
    secondsRemaining: duration ?? 0,
    queueIds: buildPuzzleRushQueue(puzzles),
    queueIndex: 0,
  };
}

export function startPuzzleRush(
  puzzles: Pick<ChessPuzzle, 'id' | 'rating'>[],
  mode: PuzzleRushMode = '3min',
): PuzzleRushState {
  const queueIds = buildPuzzleRushQueue(puzzles);
  const duration = getRushDurationForMode(mode);
  return {
    phase: queueIds.length > 0 ? 'active' : 'finished',
    mode,
    endReason: queueIds.length > 0 ? null : 'completed',
    score: 0,
    streak: 0,
    bestStreakInRun: 0,
    strikes: 0,
    secondsRemaining: duration ?? 0,
    queueIds,
    queueIndex: 0,
  };
}

export function tickPuzzleRush(state: PuzzleRushState, deltaSec = 1): PuzzleRushState {
  if (state.phase !== 'active') return state;
  // Survival mode has no countdown clock
  if (state.mode === 'survival') return state;
  const nextSeconds = Math.max(0, state.secondsRemaining - Math.max(0, deltaSec));
  if (nextSeconds === 0) {
    return {
      ...state,
      secondsRemaining: 0,
      phase: 'finished',
      endReason: 'timeout',
    };
  }
  return { ...state, secondsRemaining: nextSeconds };
}

export function recordRushSolve(state: PuzzleRushState): PuzzleRushState {
  if (state.phase !== 'active') return state;
  const nextScore = state.score + 1;
  const nextStreak = state.streak + 1;
  const nextBestStreak = Math.max(state.bestStreakInRun, nextStreak);
  const nextIndex = state.queueIndex + 1;
  if (nextIndex >= state.queueIds.length) {
    return {
      ...state,
      score: nextScore,
      streak: nextStreak,
      bestStreakInRun: nextBestStreak,
      queueIndex: state.queueIndex,
      phase: 'finished',
      endReason: 'completed',
    };
  }
  return {
    ...state,
    score: nextScore,
    streak: nextStreak,
    bestStreakInRun: nextBestStreak,
    queueIndex: nextIndex,
  };
}

export function recordRushStrike(state: PuzzleRushState): PuzzleRushState {
  if (state.phase !== 'active') return state;
  const nextStrikes = state.strikes + 1;
  if (nextStrikes >= PUZZLE_RUSH_MAX_STRIKES) {
    return {
      ...state,
      strikes: PUZZLE_RUSH_MAX_STRIKES,
      streak: 0,
      phase: 'finished',
      endReason: 'strikes',
    };
  }
  const nextIndex = state.queueIndex + 1;
  if (nextIndex >= state.queueIds.length) {
    return {
      ...state,
      strikes: nextStrikes,
      streak: 0,
      phase: 'finished',
      endReason: 'completed',
    };
  }
  return {
    ...state,
    strikes: nextStrikes,
    streak: 0,
    queueIndex: nextIndex,
  };
}

export function formatRushClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
