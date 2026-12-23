import type { ChessPuzzle } from './types';

export type PuzzleStatusFilter = 'all' | 'unsolved' | 'solved' | 'missed';

export interface PuzzleAttemptLike {
  puzzleId: string;
  solved: boolean;
  dateIso: string;
}

/**
 * Computes puzzles that were missed and have not been solved more recently than their latest miss.
 */
export function getMissedPuzzleIds(
  attempts: PuzzleAttemptLike[],
  solvedIds?: string[],
): string[] {
  const latestById = new Map<string, { solved: boolean; ts: number }>();
  const everMissed = new Set<string>();

  for (const a of attempts) {
    if (!a.puzzleId) continue;
    if (!a.solved) everMissed.add(a.puzzleId);
    const ts = Date.parse(a.dateIso) || 0;
    const prev = latestById.get(a.puzzleId);
    if (!prev || ts >= prev.ts) {
      latestById.set(a.puzzleId, { solved: a.solved, ts });
    }
  }

  const solvedSet = new Set(solvedIds ?? []);
  const out: string[] = [];
  for (const id of everMissed) {
    const latest = latestById.get(id);
    // Keep in review list if latest attempt was a miss, or if it was missed and never solved cleanly
    if (latest && !latest.solved) {
      out.push(id);
    } else if (!latest && !solvedSet.has(id)) {
      out.push(id);
    }
  }
  return out;
}

/**
 * Counts failed attempts per puzzle ID for displaying mistake-review badges.
 */
export function getMissedAttemptCounts(attempts: PuzzleAttemptLike[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const a of attempts) {
    if (!a.puzzleId || a.solved) continue;
    counts[a.puzzleId] = (counts[a.puzzleId] ?? 0) + 1;
  }
  return counts;
}

export interface PuzzleFilterCriteria {
  category: string;
  difficulty: string;
  status: PuzzleStatusFilter;
  dailyPuzzleId: string;
  solvedIds: string[];
  missedIds: string[];
  dailyCompletedToday?: boolean;
}

/**
 * Filters puzzles by theme/category, difficulty level, and completion/mistake-review status.
 */
export function filterPuzzlesByCriteria<T extends Pick<ChessPuzzle, 'id' | 'category' | 'difficulty'>>(
  puzzles: T[],
  criteria: PuzzleFilterCriteria,
): T[] {
  const solvedSet = new Set(criteria.solvedIds);
  const missedSet = new Set(criteria.missedIds);

  return puzzles.filter((p) => {
    const isDaily = p.id === criteria.dailyPuzzleId;
    if (criteria.category === 'Daily') {
      return isDaily;
    }
    if (criteria.category !== 'All' && p.category !== criteria.category) return false;
    if (criteria.difficulty !== 'All' && p.difficulty !== criteria.difficulty) return false;

    const isSolved = solvedSet.has(p.id) || (isDaily && Boolean(criteria.dailyCompletedToday));
    const isMissed = missedSet.has(p.id);

    if (criteria.status === 'solved') return isSolved;
    if (criteria.status === 'unsolved') return !isSolved;
    if (criteria.status === 'missed') return isMissed;
    return true;
  });
}
