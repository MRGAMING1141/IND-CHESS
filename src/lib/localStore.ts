import type { BoardThemeId, LocalGameRecord, ThemeMode } from '../chess/types';
import { DEFAULT_STARTING_ELO } from '../chess/validation';

const KEYS = {
  prefs: 'indchess_prefs_v2',
  games: 'indchess_local_games_v2',
  puzzles: 'indchess_puzzle_progress_v2',
  lessons: 'indchess_lessons_done_v2',
};

export interface LocalPreferences {
  theme: ThemeMode;
  boardTheme: BoardThemeId;
  soundEnabled: boolean;
  showCoordinates: boolean;
}

export interface LocalPuzzleProgress {
  solvedIds: string[];
  rating: number;
  streak: number;
  bestStreak: number;
  attempts: {
    puzzleId: string;
    title: string;
    category: string;
    solved: boolean;
    dateIso: string;
  }[];
}

const DEFAULT_PREFS: LocalPreferences = {
  theme: 'dark',
  boardTheme: 'forest',
  soundEnabled: true,
  showCoordinates: true,
};

const DEFAULT_PUZZLES: LocalPuzzleProgress = {
  solvedIds: [],
  rating: DEFAULT_STARTING_ELO,
  streak: 0,
  bestStreak: 0,
  attempts: [],
};

export function loadLocalPrefs(): LocalPreferences {
  try {
    const raw = localStorage.getItem(KEYS.prefs);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<LocalPreferences>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      boardTheme:
        parsed.boardTheme === 'walnut' || parsed.boardTheme === 'slate' || parsed.boardTheme === 'marble'
          ? parsed.boardTheme
          : 'forest',
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      showCoordinates: typeof parsed.showCoordinates === 'boolean' ? parsed.showCoordinates : true,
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
