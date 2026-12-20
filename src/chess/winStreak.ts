import type { ChessGameDoc, LocalGameRecord, UserPublicProfile } from './types';

export interface WinStreakEntry {
  uid: string;
  username: string;
  displayName: string;
  rating: number;
  currentStreak: number;
  bestStreak: number;
  wins: number;
  games: number;
  lastPlayedMs: number;
  profile?: UserPublicProfile;
}

function getGameTimestampMs(game: Pick<ChessGameDoc, 'updatedAt' | 'createdAt'>): number {
  const updated = game.updatedAt as { toMillis?: () => number } | number | undefined;
  if (typeof updated === 'number') return Number.isFinite(updated) ? updated : 0;
  if (updated && typeof updated.toMillis === 'function') return updated.toMillis();
  const created = game.createdAt as { toMillis?: () => number } | number | undefined;
  if (typeof created === 'number') return Number.isFinite(created) ? created : 0;
  if (created && typeof created.toMillis === 'function') return created.toMillis();
  return 0;
}

/**
 * Computes consecutive match winning streaks from completed games.
 * Draws and losses end an active winning streak so the ranking reflects pure win runs.
 */
export function computeWinStreakLeaderboard(
  games: readonly ChessGameDoc[],
  profiles: readonly UserPublicProfile[] = [],
): WinStreakEntry[] {
  const profileMap = new Map<string, UserPublicProfile>();
  for (const p of profiles) {
    profileMap.set(p.uid, p);
  }

  const completed = games
    .filter(
      (g) =>
        g.status === 'completed' &&
        (g.result === '1-0' || g.result === '0-1' || g.result === '1/2-1/2') &&
        g.whiteUid &&
        g.blackUid &&
        g.whiteUid !== g.blackUid,
    )
    .slice()
    .sort((a, b) => getGameTimestampMs(a) - getGameTimestampMs(b));

  const map = new Map<string, WinStreakEntry>();

  const ensureEntry = (uid: string, name: string, rating: number): WinStreakEntry => {
    const existing = map.get(uid);
    if (existing) {
      if (rating > 0) existing.rating = Math.max(existing.rating, rating);
      return existing;
    }
    const profile = profileMap.get(uid);
    const created: WinStreakEntry = {
      uid,
      username: profile?.username || name.replace(/^@/, '') || 'player',
      displayName: profile?.displayName || name || 'Player',
      rating: profile?.rating ?? rating ?? 400,
      currentStreak: 0,
      bestStreak: 0,
      wins: 0,
      games: 0,
      lastPlayedMs: 0,
      profile,
    };
    map.set(uid, created);
    return created;
  };

  for (const g of completed) {
    const ts = getGameTimestampMs(g);
    const white = ensureEntry(g.whiteUid, g.whiteName, g.whiteRating);
    const black = ensureEntry(g.blackUid, g.blackName, g.blackRating);

    white.games += 1;
    black.games += 1;
    if (ts > white.lastPlayedMs) white.lastPlayedMs = ts;
    if (ts > black.lastPlayedMs) black.lastPlayedMs = ts;

    if (g.result === '1-0') {
      white.wins += 1;
      white.currentStreak += 1;
      if (white.currentStreak > white.bestStreak) white.bestStreak = white.currentStreak;
      black.currentStreak = 0;
    } else if (g.result === '0-1') {
      black.wins += 1;
      black.currentStreak += 1;
      if (black.currentStreak > black.bestStreak) black.bestStreak = black.currentStreak;
      white.currentStreak = 0;
    } else {
      white.currentStreak = 0;
      black.currentStreak = 0;
    }
  }

  return Array.from(map.values())
    .filter((e) => e.bestStreak > 0 || e.wins > 0)
    .sort((a, b) => {
      if (b.currentStreak !== a.currentStreak) return b.currentStreak - a.currentStreak;
      if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.rating - a.rating;
    });
}

/**
 * Computes the signed-out/local player's current and best win streaks from saved local games.
 * Excludes AI-vs-AI exhibition and pass-and-play games where there is no single human winner.
 */
export function computeLocalWinStreak(
  localGames: readonly LocalGameRecord[],
  humanDisplayName?: string,
): { currentStreak: number; bestStreak: number; wins: number; games: number } {
  const ordered = localGames
    .filter((g) => g.mode === 'ai' || g.mode === 'online' || g.mode === 'friend')
    .filter((g) => g.result === '1-0' || g.result === '0-1' || g.result === '1/2-1/2')
    .slice()
    .sort((a, b) => Date.parse(a.dateIso || '') - Date.parse(b.dateIso || ''));

  const targetLower = (humanDisplayName || 'you').trim().toLowerCase();
  let currentStreak = 0;
  let bestStreak = 0;
  let wins = 0;

  for (const g of ordered) {
    const whiteLower = g.whiteName.trim().toLowerCase();
    const blackLower = g.blackName.trim().toLowerCase();
    const playedAsWhite =
      whiteLower === targetLower ||
      whiteLower === 'you' ||
      (!blackLower.includes('you') && !blackLower.includes(targetLower) && g.mode === 'ai' && !whiteLower.includes('bot'));
    const won =
      (playedAsWhite && g.result === '1-0') || (!playedAsWhite && g.result === '0-1');

    if (won) {
      wins += 1;
      currentStreak += 1;
      if (currentStreak > bestStreak) bestStreak = currentStreak;
    } else {
      currentStreak = 0;
    }
  }

  return { currentStreak, bestStreak, wins, games: ordered.length };
}
