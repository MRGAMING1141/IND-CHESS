export interface MinimalMatchRecord {
  whiteUid?: string | null;
  blackUid?: string | null;
  whiteName?: string;
  blackName?: string;
  result?: string; // '1-0' | '0-1' | '1/2-1/2' | 'draw' | 'white' | 'black'
  playedAt?: number;
}

export interface HeadToHeadStats {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  scorePct: number;
  lastOutcome: 'win' | 'loss' | 'draw' | null;
}

function normalizeResult(result: string | undefined): 'w' | 'b' | 'd' | null {
  const r = (result ?? '').trim().toLowerCase();
  if (r === '1-0' || r === 'white' || r === 'win_white') return 'w';
  if (r === '0-1' || r === 'black' || r === 'win_black') return 'b';
  if (r === '1/2-1/2' || r === 'draw' || r === '½-½') return 'd';
  return null;
}

export function computeHeadToHeadStats(
  games: MinimalMatchRecord[],
  myUid: string,
  opponentUid: string,
): HeadToHeadStats {
  if (!myUid || !opponentUid || myUid === opponentUid) {
    return { games: 0, wins: 0, losses: 0, draws: 0, scorePct: 0, lastOutcome: null };
  }

  let wins = 0;
  let losses = 0;
  let draws = 0;
  let latestTs = -1;
  let lastOutcome: 'win' | 'loss' | 'draw' | null = null;

  for (const g of games) {
    const isMyWhite = g.whiteUid === myUid && g.blackUid === opponentUid;
    const isMyBlack = g.blackUid === myUid && g.whiteUid === opponentUid;
    if (!isMyWhite && !isMyBlack) continue;

    const normalized = normalizeResult(g.result);
    if (!normalized) continue;

    let outcome: 'win' | 'loss' | 'draw';
    if (normalized === 'd') {
      draws += 1;
      outcome = 'draw';
    } else if ((isMyWhite && normalized === 'w') || (isMyBlack && normalized === 'b')) {
      wins += 1;
      outcome = 'win';
    } else {
      losses += 1;
      outcome = 'loss';
    }

    const ts = typeof g.playedAt === 'number' && Number.isFinite(g.playedAt) ? g.playedAt : 0;
    if (ts >= latestTs) {
      latestTs = ts;
      lastOutcome = outcome;
    }
  }

  const total = wins + losses + draws;
  const scorePct = total > 0 ? Math.round(((wins + draws * 0.5) / total) * 100) : 0;

  return {
    games: total,
    wins,
    losses,
    draws,
    scorePct,
    lastOutcome,
  };
}
