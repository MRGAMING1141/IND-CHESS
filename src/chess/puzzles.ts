import type { ChessPuzzle } from './types';

/**
 * Verified tactical puzzle set. Every FEN and UCI move sequence is validated
 * against chess.js in src/chess/puzzles.test.ts.
 */
export const ACTIVE_PUZZLES: ChessPuzzle[] = [
  {
    id: 'ind-puz-001',
    title: 'Back-Rank Corridor',
    category: 'Back Rank',
    difficulty: 'Beginner',
    rating: 850,
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    solution: ['d1d8'],
    hint: 'Deliver check on the eighth rank with your rook.',
    explanation: '1. Rd8# is an immediate back-rank checkmate because Black’s pawns trap the king.',
  },
  {
    id: 'ind-puz-002',
    title: 'Strike on f7',
    category: 'Mate in 1',
    difficulty: 'Beginner',
    rating: 900,
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solution: ['h5f7'],
    hint: 'Your queen and c4 bishop both target the f7 pawn.',
    explanation: '1. Qxf7# delivers checkmate while the bishop defends the queen.',
  },
  {
    id: 'ind-puz-003',
    title: 'Smothered Corner',
    category: 'Mate in 1',
    difficulty: 'Beginner',
    rating: 1000,
    fen: '6rk/6pp/7N/8/8/8/6PP/6K1 w - - 0 1',
    solution: ['h6f7'],
    hint: 'Jump your knight to deliver check while the king is boxed in.',
    explanation: '1. Nf7# is a textbook smothered mate—the king is trapped by its own rook and pawns.',
  },
  {
    id: 'ind-puz-004',
    title: 'Triple Knight Fork',
    category: 'Fork',
    difficulty: 'Intermediate',
    rating: 1180,
    fen: 'r3k2r/ppp2ppp/2n5/1N1q4/8/8/PPP2PPP/R2QKB1R w KQkq - 0 1',
    solution: ['b5c7'],
    hint: 'Look for a knight check on c7 attacking three major pieces at once.',
    explanation: '1. Nxc7+ forks the Black king on e8, rook on a8, and queen on d5.',
  },
  {
    id: 'ind-puz-005',
    title: 'Pinning the Queen',
    category: 'Pin',
    difficulty: 'Intermediate',
    rating: 1240,
    fen: '4k3/8/4q3/8/8/8/8/3R2K1 w - - 0 1',
    solution: ['d1e1'],
    hint: 'Slide the rook onto the same file as the Black king and queen.',
    explanation: '1. Re1 pins the Black queen directly to the king on e8, winning the queen.',
  },
  {
    id: 'ind-puz-006',
    title: 'Bishop Skewer on the Long Diagonal',
    category: 'Skewer',
    difficulty: 'Intermediate',
    rating: 1320,
    fen: '7q/8/5k2/8/8/8/3B4/6K1 w - - 0 1',
    solution: ['d2c3'],
    hint: 'Check the Black king along the a1–h8 diagonal so it must step away from the queen.',
    explanation: '1. Bc3+ checks the king on f6 and skewers the unprotected queen on h8 behind it.',
  },
  {
    id: 'ind-puz-007',
    title: 'Discovered Check Winning the Queen',
    category: 'Discovered Attack',
    difficulty: 'Intermediate',
    rating: 1380,
    fen: '4k3/8/4N3/2q5/8/8/8/4R1K1 w - - 0 1',
    solution: ['e6c5'],
    hint: 'Moving your knight uncovers a rook check from e1—capture the queen at the same time.',
    explanation: '1. Nxc5+ wins the Black queen while simultaneously delivering a discovered check from the e1 rook.',
  },
  {
    id: 'ind-puz-008',
    title: 'Arabian Checkmate in 1',
    category: 'Mate in 1',
    difficulty: 'Intermediate',
    rating: 1280,
    fen: '7k/R7/5N2/8/8/8/8/6K1 w - - 0 1',
    solution: ['a7h7'],
    hint: 'Your knight on f6 guards both g8 and h7.',
    explanation: '1. Rh7# is the classic Arabian mate—the knight protects the rook and seals g8.',
  },
  {
    id: 'ind-puz-009',
    title: 'Two-Move Queen Sacrifice',
    category: 'Mate in 2',
    difficulty: 'Advanced',
    rating: 1580,
    fen: '5rk1/5ppp/8/8/8/8/3Q1PPP/3R2K1 w - - 0 1',
    solution: ['d2d8', 'f8d8', 'd1d8'],
    hint: 'Sacrifice the queen on d8 to deflect the f8 rook off the back rank.',
    explanation: '1. Qd8! Rxd8 2. Rxd8# forces checkmate in two moves.',
  },
  {
    id: 'ind-puz-010',
    title: 'Corridor Mate in 2',
    category: 'Mate in 2',
    difficulty: 'Advanced',
    rating: 1520,
    fen: '6k1/5ppp/2b5/8/8/8/3R1PPP/3R2K1 w - - 0 1',
    solution: ['d2d8', 'c6e8', 'd8e8'],
    hint: 'Invade the back rank with your front rook; Black has only one interposition.',
    explanation: '1. Rd8+ Be8 (forced) 2. Rxe8# completes the back-rank checkmate.',
  },
  {
    id: 'ind-puz-011',
    title: 'Pawn Promotion Breakthrough',
    category: 'Endgame',
    difficulty: 'Advanced',
    rating: 1620,
    fen: '8/5P1k/8/7K/8/8/8/8 w - - 0 1',
    solution: ['f7f8q'],
    hint: 'Promote your passed pawn immediately.',
    explanation: '1. f8=Q promotes to a queen with a completely winning king-and-queen endgame.',
  },
  {
    id: 'ind-puz-012',
    title: 'Opera House Back-Rank Mate in 2',
    category: 'Mate in 2',
    difficulty: 'Master',
    rating: 1820,
    fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16',
    solution: ['b3b8', 'd7b8', 'd1d8'],
    hint: 'Paul Morphy’s immortal finish: sacrifice the queen on b8 to open the d-file.',
    explanation: '1. Qb8+!! Nxb8 2. Rd8# — Paul Morphy’s famous Opera Game checkmate (1858).',
  },
];

export function getSortedPuzzlesByDifficulty(): ChessPuzzle[] {
  return [...ACTIVE_PUZZLES].sort((a, b) => a.rating - b.rating);
}

export function getEasiestUnsolvedPuzzle(solvedIds: string[] = []): ChessPuzzle {
  const sorted = getSortedPuzzlesByDifficulty();
  const nextUnsolved = sorted.find((p) => !solvedIds.includes(p.id));
  return nextUnsolved ?? sorted[0];
}

export function getDailyPuzzle(date: Date = new Date()): ChessPuzzle {
  const dayNumber = Math.floor(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86400000,
  );
  const index = ((dayNumber % ACTIVE_PUZZLES.length) + ACTIVE_PUZZLES.length) % ACTIVE_PUZZLES.length;
  return ACTIVE_PUZZLES[index];
}
