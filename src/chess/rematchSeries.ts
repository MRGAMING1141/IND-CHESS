export interface RematchSeriesEntry {
  opponentId: string;
  wins: number;
  losses: number;
  draws: number;
  currentStreak: number;
  lastOutcome: 'win' | 'loss' | 'draw' | null;
  updatedAt: number;
}

export function recordRematchSeriesOutcome(
  existing: RematchSeriesEntry | null | undefined,
  opponentId: string,
  outcome: 'win' | 'loss' | 'draw',
  nowMs: number = Date.now(),
): RematchSeriesEntry {
  const base: RematchSeriesEntry =
    existing && existing.opponentId === opponentId
      ? existing
      : {
          opponentId,
          wins: 0,
          losses: 0,
          draws: 0,
          currentStreak: 0,
          lastOutcome: null,
          updatedAt: nowMs,
        };

  return {
    opponentId,
    wins: base.wins + (outcome === 'win' ? 1 : 0),
    losses: base.losses + (outcome === 'loss' ? 1 : 0),
    draws: base.draws + (outcome === 'draw' ? 1 : 0),
    currentStreak: outcome === 'win' ? base.currentStreak + 1 : 0,
    lastOutcome: outcome,
    updatedAt: nowMs,
  };
}

export function formatRematchSeriesLabel(entry: RematchSeriesEntry | null | undefined): string | null {
  if (!entry) return null;
  const total = entry.wins + entry.losses + entry.draws;
  if (total === 0) return null;
  const score = `${entry.wins}-${entry.losses}${entry.draws > 0 ? `-${entry.draws}` : ''}`;
  if (entry.currentStreak >= 2) {
    return `Series ${score} · ${entry.currentStreak}W streak`;
  }
  return `Series ${score}`;
}
