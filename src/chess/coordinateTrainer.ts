export type CoordinateTrainerDuration = 30 | 60;
export type CoordinateOrientation = 'white' | 'black';

export interface CoordinateBestScores {
  white: number;
  black: number;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

export const ALL_SQUARES: readonly string[] = FILES.flatMap((file) =>
  RANKS.map((rank) => `${file}${rank}`),
);

export function pickRandomTargetSquare(
  previousSquare?: string | null,
  rng: () => number = Math.random,
): string {
  const pool = previousSquare
    ? ALL_SQUARES.filter((sq) => sq !== previousSquare)
    : ALL_SQUARES;
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return pool[idx];
}

export function isLightSquare(square: string): boolean {
  if (square.length !== 2) return false;
  const fileIdx = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rankIdx = RANKS.indexOf(square[1] as (typeof RANKS)[number]);
  if (fileIdx === -1 || rankIdx === -1) return false;
  // a1 (0,0) is dark; even sum => dark, odd sum => light
  return (fileIdx + rankIdx) % 2 === 1;
}

export function computeCoordinateAccuracy(hits: number, misses: number): number {
  const total = Math.max(0, hits) + Math.max(0, misses);
  if (total === 0) return 0;
  return Math.round((Math.max(0, hits) / total) * 100);
}

export function formatCoordTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function getDisplayBoardSquares(orientation: CoordinateOrientation): string[] {
  const displayRanks = orientation === 'white' ? [...RANKS].reverse() : [...RANKS];
  const displayFiles = orientation === 'white' ? [...FILES] : [...FILES].reverse();
  const out: string[] = [];
  for (const r of displayRanks) {
    for (const f of displayFiles) {
      out.push(`${f}${r}`);
    }
  }
  return out;
}

export function updateBestCoordinateScore(
  scores: CoordinateBestScores,
  orientation: CoordinateOrientation,
  score: number,
): CoordinateBestScores {
  const safeScore = Math.max(0, Math.floor(score));
  return {
    ...scores,
    [orientation]: Math.max(scores[orientation] ?? 0, safeScore),
  };
}
