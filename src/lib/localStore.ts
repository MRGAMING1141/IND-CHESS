import {
  DEFAULT_SHORTCUTS,
  sanitizeShortcuts,
  type KeyboardShortcutsMap,
} from '../chess/shortcuts';
import type {
  AnimationPackId,
  BoardThemeId,
  ChessLesson,
  ChessPuzzle,
  LocalGameRecord,
  PieceAnimationStyle,
  PieceStyleId,
  ReelModePreference,
  ReelSpeedMode,
  SoundPackId,
  ThemeMode,
} from '../chess/types';
import {
  DEFAULT_BOT_STREAK_STATS,
  type BotMatchOutcome,
  type BotStreakStats,
} from '../chess/adaptiveBot';
import {
  canClaimDailyReward,
  getUtcDateKey,
  INITIAL_PLAYER_WALLET,
  type PlayerWallet,
} from '../chess/progression';
import { DEFAULT_OWNED_SHOP_ITEMS } from '../chess/shop';
import { DEFAULT_STARTING_ELO } from '../chess/validation';
import { ACTIVE_PUZZLES } from '../chess/puzzles';
import { CHESS_LESSONS } from '../chess/lessons';
import {
  createInitialQuestState,
  normalizeQuestState,
  type DailyQuestProgressRecord,
} from '../chess/quests';
import {
  createInitialWeeklyState,
  normalizeWeeklyState,
  type WeeklyChallengeProgressRecord,
} from '../chess/weeklyChallenges';

const KEYS = {
  prefs: 'indchess_prefs_v4',
  legacyPrefs: 'indchess_prefs_v2',
  games: 'indchess_local_games_v2',
  puzzles: 'indchess_puzzle_progress_v2',
  lessons: 'indchess_lessons_done_v2',
  botStats: 'indchess_bot_stats_v1',
  walletPrefix: 'indchess_wallet_v1_',
  ownedShopPrefix: 'indchess_shop_owned_v1_',
  deviceId: 'indchess_device_id_v1',
  activeOnlineSession: 'indchess_active_online_v1',
  recentRatedPeers: 'indchess_recent_rated_peers_v1',
  puzzlesCatalogCache: 'indchess_puzzles_catalog_v1',
  lessonsCatalogCache: 'indchess_lessons_catalog_v1',
  dailyHintsPrefix: 'indchess_daily_hints_v1_',
  dailyQuestsPrefix: 'indchess_daily_quests_v1_',
  weeklyChallengesPrefix: 'indchess_weekly_challenges_v1_',
};

export const PUZZLES_CACHE_VERSION = '2026-12-puzzles-18';
export const LESSONS_CACHE_VERSION = '2026-05-lessons-9';

export interface LocalPreferences {
  theme: ThemeMode;
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  soundPack: SoundPackId;
  animationPack: AnimationPackId;
  soundEnabled: boolean;
  soundVolume: number;
  hapticsEnabled: boolean;
  pieceAnimation: PieceAnimationStyle;
  reelMode: ReelModePreference;
  reelSpeed: ReelSpeedMode;
  showCoordinates: boolean;
  showHintArrows: boolean;
  highContrastBoard: boolean;
  announceMoves: boolean;
  shortcutsEnabled: boolean;
  shortcuts: KeyboardShortcutsMap;
}

export interface LocalPuzzleProgress {
  solvedIds: string[];
  rating: number;
  streak: number;
  bestStreak: number;
  dailyStreak: number;
  bestDailyStreak: number;
  lastDailyDate: string;
  attempts: {
    puzzleId: string;
    title: string;
    category: string;
    solved: boolean;
    dateIso: string;
  }[];
}

export const VALID_BOARDS = new Set<BoardThemeId>([
  'forest',
  'walnut',
  'slate',
  'marble',
  'obsidian_gold',
  'sandstone',
  'royal_crimson',
  'midnight_indigo',
  'cherry_blossom',
  'cyber_carbon',
  'oceanic_teal',
  'sunset_terracotta',
  'arctic_frost',
  'imperial_amethyst',
  'lotus_jade',
  'champagne_bronze',
  'vintage_mahogany',
  'emerald_obsidian',
  'gilded_marble',
  'grandmaster_noir',
  'reel_pink',
]);
export const VALID_PIECE_STYLES = new Set<PieceStyleId>([
  'classic',
  'royal_gold',
  'neo_minimal',
  'jade_emperor',
  'ivory_walnut',
  'obsidian_ruby',
  'sapphire_silver',
  'rose_copper',
  'frost_crystal',
  'imperial_bronze',
  'onyx_ivory',
  'amethyst_crown',
  'gilded_platinum',
]);
export const VALID_SOUND_PACKS = new Set<SoundPackId>([
  'classic_wood',
  'marble_click',
  'studio_bass',
  'crystal_chime',
  'blitz_percussion',
  'grandmaster_felt',
  'bamboo_tap',
  'vinyl_snap',
  'brass_bell',
  'thunder_board',
  'oak_tournament',
  'porcelain_click',
  'imperial_gong',
]);
export const VALID_ANIMATION_PACKS = new Set<AnimationPackId>([
  'standard',
  'cinema_reel',
  'emerald_surge',
  'royal_lightning',
  'sapphire_nova',
  'amber_comet',
  'aurora_pulse',
  'solar_crown',
  'crimson_eclipse',
  'obsidian_legend',
]);
export const VALID_ANIMATIONS = new Set<PieceAnimationStyle>(['slide', 'jump', 'off']);

export const DEFAULT_PREFS: LocalPreferences = {
  theme: 'dark',
  boardTheme: 'forest',
  pieceStyle: 'classic',
  soundPack: 'classic_wood',
  animationPack: 'standard',
  soundEnabled: true,
  soundVolume: 0.8,
  hapticsEnabled: true,
  pieceAnimation: 'slide',
  reelMode: 'auto',
  reelSpeed: 'fast',
  showCoordinates: true,
  showHintArrows: true,
  highContrastBoard: false,
  announceMoves: true,
  shortcutsEnabled: true,
  shortcuts: { ...DEFAULT_SHORTCUTS },
};

const DEFAULT_PUZZLES: LocalPuzzleProgress = {
  solvedIds: [],
  rating: DEFAULT_STARTING_ELO,
  streak: 0,
  bestStreak: 0,
  dailyStreak: 0,
  bestDailyStreak: 0,
  lastDailyDate: '',
  attempts: [],
};

export function loadLocalPrefs(): LocalPreferences {
  try {
    const raw = localStorage.getItem(KEYS.prefs) ?? localStorage.getItem(KEYS.legacyPrefs);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<LocalPreferences>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      boardTheme:
        parsed.boardTheme && VALID_BOARDS.has(parsed.boardTheme) ? parsed.boardTheme : 'forest',
      pieceStyle:
        parsed.pieceStyle && VALID_PIECE_STYLES.has(parsed.pieceStyle)
          ? parsed.pieceStyle
          : 'classic',
      soundPack:
        parsed.soundPack && VALID_SOUND_PACKS.has(parsed.soundPack)
          ? parsed.soundPack
          : 'classic_wood',
      animationPack:
        parsed.animationPack && VALID_ANIMATION_PACKS.has(parsed.animationPack)
          ? parsed.animationPack
          : 'standard',
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      hapticsEnabled: typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
      soundVolume:
        typeof parsed.soundVolume === 'number' && Number.isFinite(parsed.soundVolume)
          ? Math.min(1, Math.max(0, parsed.soundVolume))
          : 0.8,
      pieceAnimation:
        parsed.pieceAnimation && VALID_ANIMATIONS.has(parsed.pieceAnimation)
          ? parsed.pieceAnimation
          : 'slide',
      reelMode:
        parsed.reelMode === 'on' || parsed.reelMode === 'off' || parsed.reelMode === 'auto'
          ? parsed.reelMode
          : 'auto',
      reelSpeed: parsed.reelSpeed === 'cinematic' ? 'cinematic' : 'fast',
      showCoordinates: typeof parsed.showCoordinates === 'boolean' ? parsed.showCoordinates : true,
      showHintArrows: typeof parsed.showHintArrows === 'boolean' ? parsed.showHintArrows : true,
      highContrastBoard: typeof parsed.highContrastBoard === 'boolean' ? parsed.highContrastBoard : false,
      announceMoves: typeof parsed.announceMoves === 'boolean' ? parsed.announceMoves : true,
      shortcutsEnabled: typeof parsed.shortcutsEnabled === 'boolean' ? parsed.shortcutsEnabled : true,
      shortcuts: sanitizeShortcuts(parsed.shortcuts),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveLocalPrefs(prefs: LocalPreferences): void {
  try {
    localStorage.setItem(KEYS.prefs, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOwnedShopItems(uid?: string | null): string[] {
  const key = `${KEYS.ownedShopPrefix}${uid || 'guest'}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [...DEFAULT_OWNED_SHOP_ITEMS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_OWNED_SHOP_ITEMS];
    const clean = parsed.filter((id): id is string => typeof id === 'string');
    return Array.from(new Set([...DEFAULT_OWNED_SHOP_ITEMS, ...clean]));
  } catch {
    return [...DEFAULT_OWNED_SHOP_ITEMS];
  }
}

export function saveOwnedShopItems(items: string[], uid?: string | null): void {
  const key = `${KEYS.ownedShopPrefix}${uid || 'guest'}`;
  try {
    const clean = Array.from(new Set([...DEFAULT_OWNED_SHOP_ITEMS, ...items]));
    localStorage.setItem(key, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPlayerWallet(uid?: string | null, baselineExp: number = 0): PlayerWallet {
  const key = `${KEYS.walletPrefix}${uid || 'guest'}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return {
        ...INITIAL_PLAYER_WALLET,
        exp: Math.max(0, Math.floor(baselineExp)),
      };
    }
    const parsed = JSON.parse(raw) as Partial<PlayerWallet>;
    const savedExp = typeof parsed.exp === 'number' && parsed.exp >= 0 ? Math.floor(parsed.exp) : 0;
    return {
      coins:
        typeof parsed.coins === 'number' && parsed.coins >= 0
          ? Math.floor(parsed.coins)
          : INITIAL_PLAYER_WALLET.coins,
      gems:
        typeof parsed.gems === 'number' && parsed.gems >= 0
          ? Math.floor(parsed.gems)
          : INITIAL_PLAYER_WALLET.gems,
      exp: Math.max(savedExp, Math.max(0, Math.floor(baselineExp))),
      lastDailyClaimDate:
        typeof parsed.lastDailyClaimDate === 'string' ? parsed.lastDailyClaimDate : '',
    };
  } catch {
    return {
      ...INITIAL_PLAYER_WALLET,
      exp: Math.max(0, Math.floor(baselineExp)),
    };
  }
}

export function savePlayerWallet(wallet: PlayerWallet, uid?: string | null): void {
  const key = `${KEYS.walletPrefix}${uid || 'guest'}`;
  try {
    localStorage.setItem(key, JSON.stringify(wallet));
  } catch {
    // Ignore storage quota errors
  }
}

export interface StoredDailyHints {
  dateUtc: string;
  usedToday: number;
}

export function loadDailyHints(uid?: string | null): StoredDailyHints {
  const key = `${KEYS.dailyHintsPrefix}${uid || 'guest'}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { dateUtc: '', usedToday: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredDailyHints>;
    return {
      dateUtc: typeof parsed.dateUtc === 'string' ? parsed.dateUtc : '',
      usedToday:
        typeof parsed.usedToday === 'number' && parsed.usedToday >= 0
          ? Math.floor(parsed.usedToday)
          : 0,
    };
  } catch {
    return { dateUtc: '', usedToday: 0 };
  }
}

export function saveDailyHints(hints: StoredDailyHints, uid?: string | null): void {
  const key = `${KEYS.dailyHintsPrefix}${uid || 'guest'}`;
  try {
    localStorage.setItem(key, JSON.stringify(hints));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDailyQuests(uid?: string | null, nowMs: number = Date.now()): DailyQuestProgressRecord {
  const key = `${KEYS.dailyQuestsPrefix}${uid || 'guest'}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return createInitialQuestState(nowMs);
    const parsed = JSON.parse(raw) as Partial<DailyQuestProgressRecord>;
    return normalizeQuestState(parsed, nowMs);
  } catch {
    return createInitialQuestState(nowMs);
  }
}

export function saveDailyQuests(state: DailyQuestProgressRecord, uid?: string | null): void {
  const key = `${KEYS.dailyQuestsPrefix}${uid || 'guest'}`;
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWeeklyChallenges(
  uid?: string | null,
  nowMs: number = Date.now(),
): WeeklyChallengeProgressRecord {
  const key = `${KEYS.weeklyChallengesPrefix}${uid || 'guest'}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return createInitialWeeklyState(nowMs);
    const parsed = JSON.parse(raw) as Partial<WeeklyChallengeProgressRecord>;
    return normalizeWeeklyState(parsed, nowMs);
  } catch {
    return createInitialWeeklyState(nowMs);
  }
}

export function saveWeeklyChallenges(
  state: WeeklyChallengeProgressRecord,
  uid?: string | null,
): void {
  const key = `${KEYS.weeklyChallengesPrefix}${uid || 'guest'}`;
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyDailyClaimToWallet(
  wallet: PlayerWallet,
  nowMs: number = Date.now(),
): { nextWallet: PlayerWallet; claimed: boolean } {
  if (!canClaimDailyReward(wallet.lastDailyClaimDate, nowMs)) {
    return { nextWallet: wallet, claimed: false };
  }
  const nextWallet: PlayerWallet = {
    coins: wallet.coins + 60,
    gems: wallet.gems + 12,
    exp: wallet.exp + 35,
    lastDailyClaimDate: getUtcDateKey(nowMs),
  };
  return { nextWallet, claimed: true };
}

export function loadLocalGames(): LocalGameRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.games);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalGameRecord[]).slice(0, 100) : [];
  } catch {
    return [];
  }
}

export function appendLocalGame(record: LocalGameRecord): LocalGameRecord[] {
  const existing = loadLocalGames().filter((g) => g.id !== record.id);
  const next = [record, ...existing].slice(0, 100);
  try {
    localStorage.setItem(KEYS.games, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function loadLocalPuzzleProgress(): LocalPuzzleProgress {
  try {
    const raw = localStorage.getItem(KEYS.puzzles);
    if (!raw) return DEFAULT_PUZZLES;
    const parsed = JSON.parse(raw) as Partial<LocalPuzzleProgress>;
    return {
      solvedIds: Array.isArray(parsed.solvedIds) ? parsed.solvedIds : [],
      rating: typeof parsed.rating === 'number' ? parsed.rating : DEFAULT_STARTING_ELO,
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      dailyStreak:
        typeof parsed.dailyStreak === 'number' && parsed.dailyStreak >= 0
          ? Math.floor(parsed.dailyStreak)
          : 0,
      bestDailyStreak:
        typeof parsed.bestDailyStreak === 'number' && parsed.bestDailyStreak >= 0
          ? Math.floor(parsed.bestDailyStreak)
          : 0,
      lastDailyDate:
        typeof parsed.lastDailyDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastDailyDate)
          ? parsed.lastDailyDate
          : '',
      attempts: Array.isArray(parsed.attempts) ? parsed.attempts.slice(0, 50) : [],
    };
  } catch {
    return DEFAULT_PUZZLES;
  }
}

export function saveLocalPuzzleProgress(progress: LocalPuzzleProgress): void {
  try {
    localStorage.setItem(KEYS.puzzles, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCompletedLessons(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.lessons);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export function markLessonCompleted(lessonId: string): string[] {
  const existing = new Set(loadCompletedLessons());
  existing.add(lessonId);
  const next = Array.from(existing);
  try {
    localStorage.setItem(KEYS.lessons, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function loadBotStreakStats(): BotStreakStats {
  try {
    const raw = localStorage.getItem(KEYS.botStats);
    if (!raw) return DEFAULT_BOT_STREAK_STATS;
    const parsed = JSON.parse(raw) as Partial<BotStreakStats>;
    return {
      winStreak: typeof parsed.winStreak === 'number' && parsed.winStreak >= 0 ? parsed.winStreak : 0,
      lossStreak: typeof parsed.lossStreak === 'number' && parsed.lossStreak >= 0 ? parsed.lossStreak : 0,
      wins: typeof parsed.wins === 'number' && parsed.wins >= 0 ? parsed.wins : 0,
      losses: typeof parsed.losses === 'number' && parsed.losses >= 0 ? parsed.losses : 0,
      draws: typeof parsed.draws === 'number' && parsed.draws >= 0 ? parsed.draws : 0,
      practiceElo:
        typeof parsed.practiceElo === 'number' && parsed.practiceElo >= DEFAULT_STARTING_ELO
          ? parsed.practiceElo
          : DEFAULT_STARTING_ELO,
      recentResults: Array.isArray(parsed.recentResults)
        ? (parsed.recentResults.filter((r) => r === 'win' || r === 'loss' || r === 'draw') as BotMatchOutcome[]).slice(0, 10)
        : [],
    };
  } catch {
    return DEFAULT_BOT_STREAK_STATS;
  }
}

export function saveBotStreakStats(stats: BotStreakStats): void {
  try {
    localStorage.setItem(KEYS.botStats, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

let memoryEphemeralDeviceId: string | null = null;

/** Persistent per-device identifier used to prevent same-device rated self-farming */
export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(KEYS.deviceId);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
    const next = `dev_${randomPart.slice(0, 32)}`;
    localStorage.setItem(KEYS.deviceId, next);
    return next;
  } catch {
    if (!memoryEphemeralDeviceId) {
      const randomPart =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '')
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
      memoryEphemeralDeviceId = `dev_eph_${randomPart.slice(0, 28)}`;
    }
    return memoryEphemeralDeviceId;
  }
}

/** Reconnect session store: allows automatic rejoin if the player refreshes within 30s */
export interface ActiveOnlineSession {
  gameId: string;
  uid: string;
  savedAtMs: number;
}

export function saveActiveOnlineGameSession(gameId: string, uid: string): void {
  try {
    const payload: ActiveOnlineSession = { gameId, uid, savedAtMs: Date.now() };
    localStorage.setItem(KEYS.activeOnlineSession, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveOnlineGameSession(
  uid: string,
  maxAgeMs: number = 30_000,
): string | null {
  try {
    const raw = localStorage.getItem(KEYS.activeOnlineSession);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveOnlineSession>;
    if (!parsed.gameId || parsed.uid !== uid || typeof parsed.savedAtMs !== 'number') {
      return null;
    }
    if (Date.now() - parsed.savedAtMs > maxAgeMs) {
      localStorage.removeItem(KEYS.activeOnlineSession);
      return null;
    }
    return parsed.gameId;
  } catch {
    return null;
  }
}

export function clearActiveOnlineGameSession(): void {
  try {
    localStorage.removeItem(KEYS.activeOnlineSession);
  } catch {
    // Ignore storage quota errors
  }
}

/** 10-minute recent rated match peer cache for same-IP / same-device anti-farming checks */
export interface RecentPeerRecord {
  key: string;
  timestampMs: number;
}

export function loadRecentRatedPeers(nowMs: number = Date.now(), windowMs: number = 600_000): RecentPeerRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.recentRatedPeers);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as RecentPeerRecord[]).filter(
      (r) => typeof r.key === 'string' && typeof r.timestampMs === 'number' && nowMs - r.timestampMs <= windowMs,
    );
  } catch {
    return [];
  }
}

export function recordRecentRatedMatchPeer(key: string, nowMs: number = Date.now()): void {
  if (!key) return;
  try {
    const active = loadRecentRatedPeers(nowMs).filter((r) => r.key !== key);
    const next = [{ key, timestampMs: nowMs }, ...active].slice(0, 20);
    localStorage.setItem(KEYS.recentRatedPeers, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

/** Versioned localStorage cache for static 12 puzzles and 9 lessons (only refreshes when version changes) */
interface VersionedCache<T> {
  version: string;
  items: T[];
}

export function loadCachedPuzzles(): ChessPuzzle[] {
  try {
    const raw = localStorage.getItem(KEYS.puzzlesCatalogCache);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<VersionedCache<ChessPuzzle>>;
      if (parsed.version === PUZZLES_CACHE_VERSION && Array.isArray(parsed.items) && parsed.items.length === ACTIVE_PUZZLES.length) {
        return parsed.items;
      }
    }
    const fresh: VersionedCache<ChessPuzzle> = {
      version: PUZZLES_CACHE_VERSION,
      items: ACTIVE_PUZZLES,
    };
    localStorage.setItem(KEYS.puzzlesCatalogCache, JSON.stringify(fresh));
    return ACTIVE_PUZZLES;
  } catch {
    return ACTIVE_PUZZLES;
  }
}

export function loadCachedLessons(): ChessLesson[] {
  try {
    const raw = localStorage.getItem(KEYS.lessonsCatalogCache);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<VersionedCache<ChessLesson>>;
      if (parsed.version === LESSONS_CACHE_VERSION && Array.isArray(parsed.items) && parsed.items.length === CHESS_LESSONS.length) {
        return parsed.items;
      }
    }
    const fresh: VersionedCache<ChessLesson> = {
      version: LESSONS_CACHE_VERSION,
      items: CHESS_LESSONS,
    };
    localStorage.setItem(KEYS.lessonsCatalogCache, JSON.stringify(fresh));
    return CHESS_LESSONS;
  } catch {
    return CHESS_LESSONS;
  }
}
