import { BOT_PERSONALITIES, type BotPersonalityId } from './bots';
import { detectOpeningFromMoves } from './openings';
import type { LocalGameRecord } from './types';

function extractSanTokens(pgn: string): string[] {
  const withoutHeaders = pgn.replace(/^\[.*\]\s*$/gm, '').replace(/\{[^}]*\}/g, ' ');
  return withoutHeaders
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(
      (t) =>
        t.length > 0 &&
        !/^\d+\.+$/.test(t) &&
        t !== '1-0' &&
        t !== '0-1' &&
        t !== '1/2-1/2' &&
        t !== '*',
    );
}

export interface OpeningStatRow {
  openingName: string;
  eco: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRatePct: number;
}

export interface TimeControlStatRow {
  category: 'Bullet' | 'Blitz' | 'Rapid' | 'Classical' | 'Unlimited' | 'Bot';
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRatePct: number;
  netRatingDelta: number;
}

export interface ActivityDayCell {
  dateKey: string; // YYYY-MM-DD (UTC)
  gamesCount: number;
  puzzlesCount: number;
  total: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface RatingPoint {
  index: number;
  label: string;
  rating: number;
}

export type BotMasteryTier = 'none' | 'bronze' | 'silver' | 'gold' | 'crown';

export interface BotMasteryEntry {
  wins: number;
  draws: number;
  losses: number;
}

export type BotMasteryMap = Partial<Record<BotPersonalityId, BotMasteryEntry>>;

function resolvePlayerOutcome(
  game: LocalGameRecord,
  playerName?: string,
): 'win' | 'loss' | 'draw' | null {
  if (game.result === '1/2-1/2') return 'draw';
  if (game.result !== '1-0' && game.result !== '0-1') return null;

  const target = (playerName ?? '').trim().toLowerCase();
  const wName = (game.whiteName ?? '').trim().toLowerCase();
  const bName = (game.blackName ?? '').trim().toLowerCase();

  let isBlack = false;
  if (target && bName === target && wName !== target) {
    isBlack = true;
  } else if (
    !target &&
    (bName.includes('you') || bName === 'guest' || bName === 'player 2') &&
    !wName.includes('you') &&
    wName !== 'guest'
  ) {
    isBlack = true;
  } else if (wName.startsWith('bot ') || wName.includes('(bot)')) {
    isBlack = true;
  }

  if (game.result === '1-0') return isBlack ? 'loss' : 'win';
  return isBlack ? 'win' : 'loss';
}

export function classifyTimeControlBucket(
  game: Pick<LocalGameRecord, 'mode' | 'timeControl'>,
): TimeControlStatRow['category'] {
  if (game.mode === 'ai') return 'Bot';
  const tc = (game.timeControl || '').trim();
  if (!tc || tc === '∞' || tc.toLowerCase().includes('unlimited')) return 'Unlimited';
  const baseStr = tc.split('+')[0].trim();
  const baseMinutes = Number(baseStr);
  if (!Number.isFinite(baseMinutes) || baseMinutes <= 0) return 'Unlimited';
  if (baseMinutes < 3) return 'Bullet';
  if (baseMinutes < 10) return 'Blitz';
  if (baseMinutes < 30) return 'Rapid';
  return 'Classical';
}

export function computeOpeningWinRates(
  games: LocalGameRecord[],
  playerName?: string,
  limit = 6,
): OpeningStatRow[] {
  const map = new Map<string, OpeningStatRow>();

  for (const g of games) {
    const outcome = resolvePlayerOutcome(g, playerName);
    if (!outcome) continue;
    const detected = g.pgn ? detectOpeningFromMoves(extractSanTokens(g.pgn)) : null;
    const openingName = detected?.name ?? 'Open Play';
    const eco = detected?.eco ?? '—';
    const key = `${eco}:${openingName}`;
    const row =
      map.get(key) ?? {
        openingName,
        eco,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        winRatePct: 0,
      };
    row.games += 1;
    if (outcome === 'win') row.wins += 1;
    else if (outcome === 'draw') row.draws += 1;
    else row.losses += 1;
    row.winRatePct = Math.round(((row.wins + row.draws * 0.5) / row.games) * 100);
    map.set(key, row);
  }

  return Array.from(map.values())
    .sort((a, b) => b.games - a.games || b.winRatePct - a.winRatePct)
    .slice(0, limit);
}

export function computeTimeControlBreakdown(
  games: LocalGameRecord[],
  playerName?: string,
): TimeControlStatRow[] {
  const order: TimeControlStatRow['category'][] = [
    'Bullet',
    'Blitz',
    'Rapid',
    'Classical',
    'Bot',
    'Unlimited',
  ];
  const map = new Map<TimeControlStatRow['category'], TimeControlStatRow>();

  for (const g of games) {
    const outcome = resolvePlayerOutcome(g, playerName);
    if (!outcome) continue;
    const category = classifyTimeControlBucket(g);
    const row =
      map.get(category) ?? {
        category,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        winRatePct: 0,
        netRatingDelta: 0,
      };
    row.games += 1;
    if (outcome === 'win') row.wins += 1;
    else if (outcome === 'draw') row.draws += 1;
    else row.losses += 1;
    row.netRatingDelta += Number.isFinite(g.ratingDelta) ? g.ratingDelta : 0;
    row.winRatePct = Math.round(((row.wins + row.draws * 0.5) / row.games) * 100);
    map.set(category, row);
  }

  return order
    .map((cat) => map.get(cat))
    .filter((row): row is TimeControlStatRow => Boolean(row));
}

export function buildRatingTrendSeries(
  games: LocalGameRecord[],
  currentRating: number,
  maxPoints = 16,
): RatingPoint[] {
  const chronological = [...games]
    .filter((g) => g.result !== '*')
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  if (chronological.length === 0) {
    return [{ index: 0, label: 'Now', rating: Math.round(currentRating) }];
  }

  // Work backward from current rating using recorded deltas for an honest trend line
  const deltas = chronological.map((g) => (Number.isFinite(g.ratingDelta) ? g.ratingDelta : 0));
  const ratings: number[] = new Array(chronological.length + 1);
  ratings[chronological.length] = Math.round(currentRating);
  for (let i = chronological.length - 1; i >= 0; i -= 1) {
    ratings[i] = Math.max(100, Math.round(ratings[i + 1] - deltas[i]));
  }

  const slicedStart = Math.max(0, ratings.length - maxPoints);
  const points: RatingPoint[] = [];
  for (let i = slicedStart; i < ratings.length; i += 1) {
    const label =
      i === ratings.length - 1
        ? 'Now'
        : chronological[i]?.dateIso
          ? chronological[i].dateIso.slice(5, 10)
          : `G${i + 1}`;
    points.push({ index: i - slicedStart, label, rating: ratings[i] });
  }
  return points;
}

export function buildActivityHeatmap(
  games: Pick<LocalGameRecord, 'dateIso'>[],
  puzzleAttempts: { dateIso: string; solved?: boolean }[],
  days = 84,
  nowMs: number = Date.now(),
): ActivityDayCell[] {
  const counts = new Map<string, { games: number; puzzles: number }>();

  const addDay = (iso: string, kind: 'games' | 'puzzles') => {
    if (!iso || iso.length < 10) return;
    const key = iso.slice(0, 10);
    const entry = counts.get(key) ?? { games: 0, puzzles: 0 };
    entry[kind] += 1;
    counts.set(key, entry);
  };

  for (const g of games) addDay(g.dateIso, 'games');
  for (const p of puzzleAttempts) addDay(p.dateIso, 'puzzles');

  const safeDays = Math.max(7, Math.floor(days));
  const endUtc = new Date(nowMs);
  endUtc.setUTCHours(0, 0, 0, 0);

  const cells: ActivityDayCell[] = [];
  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const d = new Date(endUtc.getTime() - offset * 86_400_000);
    const dateKey = d.toISOString().slice(0, 10);
    const entry = counts.get(dateKey) ?? { games: 0, puzzles: 0 };
    const total = entry.games + entry.puzzles;
    const level: 0 | 1 | 2 | 3 | 4 =
      total === 0 ? 0 : total === 1 ? 1 : total <= 3 ? 2 : total <= 5 ? 3 : 4;
    cells.push({
      dateKey,
      gamesCount: entry.games,
      puzzlesCount: entry.puzzles,
      total,
      level,
    });
  }
  return cells;
}

export function getBotMasteryTier(entry?: BotMasteryEntry): BotMasteryTier {
  const wins = entry?.wins ?? 0;
  if (wins >= 5) return 'crown';
  if (wins >= 3) return 'gold';
  if (wins >= 2) return 'silver';
  if (wins >= 1) return 'bronze';
  return 'none';
}

export function getBotMasteryLabel(tier: BotMasteryTier): string {
  if (tier === 'crown') return 'Crowned';
  if (tier === 'gold') return 'Gold';
  if (tier === 'silver') return 'Silver';
  if (tier === 'bronze') return 'Bronze';
  return 'Unbeaten';
}

export function recordBotMasteryOutcome(
  map: BotMasteryMap,
  botId: BotPersonalityId,
  outcome: 'win' | 'draw' | 'loss',
): BotMasteryMap {
  const current = map[botId] ?? { wins: 0, draws: 0, losses: 0 };
  const updated: BotMasteryEntry = {
    wins: current.wins + (outcome === 'win' ? 1 : 0),
    draws: current.draws + (outcome === 'draw' ? 1 : 0),
    losses: current.losses + (outcome === 'loss' ? 1 : 0),
  };
  return { ...map, [botId]: updated };
}

export function countMasteredBots(map: BotMasteryMap): number {
  return BOT_PERSONALITIES.filter((b) => (map[b.id]?.wins ?? 0) >= 1).length;
}
