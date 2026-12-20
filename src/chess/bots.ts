import type { AiDifficulty } from './types';

export type BotPersonalityId = 'rohan' | 'meera' | 'vikram' | 'arjun' | 'kabir' | 'rhea';

export interface BotEvalBias {
  centerWeight: number;
  attackWeight: number;
  endgameWeight: number;
  bishopPairBonus: number;
  knightOutpostBonus: number;
}

export interface BotPersonality {
  id: BotPersonalityId;
  name: string;
  title: string;
  elo: number;
  difficulty: AiDifficulty;
  styleTag: string;
  description: string;
  avatarCode: string;
  accentHex: string;
  evalBias: BotEvalBias;
  preferredOpenings: Record<string, string[]>;
}

const START_FEN_KEY = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const AFTER_E4_KEY = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';
const AFTER_D4_KEY = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -';
const AFTER_E4_E5_KEY = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -';
const AFTER_E4_E5_NF3_NC6_KEY = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -';
const AFTER_D4_D5_KEY = 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -';
const AFTER_E4_C5_KEY = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -';
const AFTER_D4_NF6_KEY = 'rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -';

export const BOT_PERSONALITIES: BotPersonality[] = [
  {
    id: 'rohan',
    name: 'Rohan',
    title: 'Friendly Learner',
    elo: 450,
    difficulty: 'Beginner',
    styleTag: 'Open Games',
    description: 'Plays simple classical moves and leaves occasional tactical chances.',
    avatarCode: 'RH',
    accentHex: '#779952',
    evalBias: {
      centerWeight: 1.0,
      attackWeight: 0.85,
      endgameWeight: 0.9,
      bishopPairBonus: 26,
      knightOutpostBonus: 8,
    },
    preferredOpenings: {
      [START_FEN_KEY]: ['e2e4'],
      [AFTER_E4_KEY]: ['e7e5'],
      [AFTER_E4_E5_KEY]: ['g1f3', 'f1c4'],
    },
  },
  {
    id: 'meera',
    name: 'Meera',
    title: 'Solid Positional',
    elo: 850,
    difficulty: 'Easy',
    styleTag: 'London & Caro-Kann',
    description: 'Prefers sturdy pawn structures, calm development, and safe king shelter.',
    avatarCode: 'MR',
    accentHex: '#38BDF8',
    evalBias: {
      centerWeight: 1.15,
      attackWeight: 0.8,
      endgameWeight: 1.1,
      bishopPairBonus: 36,
      knightOutpostBonus: 12,
    },
    preferredOpenings: {
      [START_FEN_KEY]: ['d2d4'],
      [AFTER_E4_KEY]: ['c7c6', 'e7e6'],
      [AFTER_D4_KEY]: ['d7d5'],
      [AFTER_D4_D5_KEY]: ['c1f4', 'g1f3'],
      [AFTER_D4_NF6_KEY]: ['c1f4', 'g1f3'],
    },
  },
  {
    id: 'vikram',
    name: 'Vikram',
    title: 'Blitz Tactician',
    elo: 1250,
    difficulty: 'Medium',
    styleTag: 'Sicilian & Scotch',
    description: 'Loves sharp central breaks, quick piece activity, and tricky attacks.',
    avatarCode: 'VK',
    accentHex: '#F59E0B',
    evalBias: {
      centerWeight: 1.05,
      attackWeight: 1.35,
      endgameWeight: 0.95,
      bishopPairBonus: 30,
      knightOutpostBonus: 16,
    },
    preferredOpenings: {
      [START_FEN_KEY]: ['e2e4', 'c2c4'],
      [AFTER_E4_KEY]: ['c7c5'],
      [AFTER_E4_E5_NF3_NC6_KEY]: ['d2d4', 'f1c4'],
      [AFTER_E4_C5_KEY]: ['g1f3', 'b1c3'],
    },
  },
  {
    id: 'arjun',
    name: 'Arjun',
    title: 'Kingside Attacker',
    elo: 1600,
    difficulty: 'Hard',
    styleTag: 'Ruy Lopez & KID',
    description: 'Pressures the enemy king aggressively and fights for initiative every move.',
    avatarCode: 'AJ',
    accentHex: '#EF4444',
    evalBias: {
      centerWeight: 1.1,
      attackWeight: 1.5,
      endgameWeight: 1.0,
      bishopPairBonus: 34,
      knightOutpostBonus: 18,
    },
    preferredOpenings: {
      [START_FEN_KEY]: ['e2e4'],
      [AFTER_E4_KEY]: ['c7c5', 'e7e5'],
      [AFTER_D4_KEY]: ['g8f6'],
      [AFTER_E4_E5_NF3_NC6_KEY]: ['f1b5', 'f1c4'],
      [AFTER_D4_D5_KEY]: ['c2c4'],
    },
  },
  {
    id: 'kabir',
    name: 'Kabir',
    title: 'Endgame Specialist',
    elo: 1950,
    difficulty: 'Expert',
    styleTag: 'QGD & Slav',
    description: 'Grinds small positional edges, punishes pawn weaknesses, and converts endgames.',
    avatarCode: 'KB',
    accentHex: '#A78BFA',
    evalBias: {
      centerWeight: 1.25,
      attackWeight: 0.95,
      endgameWeight: 1.4,
      bishopPairBonus: 42,
      knightOutpostBonus: 20,
    },
    preferredOpenings: {
      [START_FEN_KEY]: ['d2d4', 'c2c4', 'g1f3'],
      [AFTER_E4_KEY]: ['e7e6', 'c7c6'],
      [AFTER_D4_KEY]: ['d7d5', 'g8f6'],
      [AFTER_D4_D5_KEY]: ['c2c4'],
      [AFTER_D4_NF6_KEY]: ['c2c4', 'g1f3'],
    },
  },
  {
    id: 'rhea',
    name: 'GM Rhea',
    title: 'Grandmaster Engine',
    elo: 2300,
    difficulty: 'Max',
    styleTag: 'Full Repertoire',
    description: 'Deepest search and balanced grandmaster evaluation across every phase.',
    avatarCode: 'GR',
    accentHex: '#E8B400',
    evalBias: {
      centerWeight: 1.15,
      attackWeight: 1.15,
      endgameWeight: 1.2,
      bishopPairBonus: 36,
      knightOutpostBonus: 18,
    },
    preferredOpenings: {
      [START_FEN_KEY]: ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
      [AFTER_E4_KEY]: ['c7c5', 'e7e5', 'c7c6'],
      [AFTER_D4_KEY]: ['g8f6', 'd7d5'],
    },
  },
];

export function getBotPersonalityById(id?: BotPersonalityId | null): BotPersonality {
  if (!id) return BOT_PERSONALITIES[0];
  return BOT_PERSONALITIES.find((b) => b.id === id) ?? BOT_PERSONALITIES[0];
}

export function getDefaultBotForDifficulty(difficulty: AiDifficulty): BotPersonality {
  return BOT_PERSONALITIES.find((b) => b.difficulty === difficulty) ?? BOT_PERSONALITIES[0];
}

export function pickBotPreferredOpeningMove(
  fen: string,
  personality: BotPersonality,
  legalUcis: string[],
  deterministic = false,
): string | null {
  const key = fen.split(' ').slice(0, 4).join(' ');
  const prefs = personality.preferredOpenings[key];
  if (!prefs || prefs.length === 0) return null;
  const available = prefs.filter((u) => legalUcis.includes(u));
  if (available.length === 0) return null;
  if (deterministic) return available[0];
  return available[Math.floor(Math.random() * available.length)];
}
