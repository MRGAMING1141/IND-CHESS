import type { MoveClassification } from './types';

export interface ReviewableMove {
  plyIndex: number;
  quality: MoveClassification;
  evalDropCp?: number;
}

const SEVERITY_ORDER: Record<string, number> = {
  blunder: 3,
  mistake: 2,
  inaccuracy: 1,
};

export function getCriticalReviewMoves<T extends ReviewableMove>(
  moves: T[],
  options?: { playerColor?: 'w' | 'b' | null },
): T[] {
  return moves.filter((m) => {
    const rank = SEVERITY_ORDER[m.quality] ?? 0;
    if (rank === 0) return false;
    if (options?.playerColor === 'w' && m.plyIndex % 2 !== 0) return false;
    if (options?.playerColor === 'b' && m.plyIndex % 2 !== 1) return false;
    return true;
  });
}

export function findFirstBlunderIndex(
  moves: ReviewableMove[],
  options?: { playerColor?: 'w' | 'b' | null },
): number | null {
  const candidates = getCriticalReviewMoves(moves, options);
  const firstBlunder = candidates.find((m) => m.quality === 'blunder');
  if (firstBlunder) return firstBlunder.plyIndex;
  const firstMistake = candidates.find((m) => m.quality === 'mistake');
  if (firstMistake) return firstMistake.plyIndex;
  return candidates[0]?.plyIndex ?? null;
}

export function getNextCriticalMoveIndex(
  moves: ReviewableMove[],
  currentPlyIndex: number,
  options?: { playerColor?: 'w' | 'b' | null },
): number | null {
  const critical = getCriticalReviewMoves(moves, options);
  if (critical.length === 0) return null;
  const next = critical.find((m) => m.plyIndex > currentPlyIndex);
  return next ? next.plyIndex : critical[0].plyIndex;
}
