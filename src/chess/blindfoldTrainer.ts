import { Chess, type Square } from 'chess.js';

export type BlindfoldDrillMode = 'color' | 'attack' | 'sequence';

export interface BlindfoldQuestion {
  id: string;
  mode: BlindfoldDrillMode;
  prompt: string;
  options: string[];
  answer: string;
  explanation: string;
  /** Optional FEN to peek at the position after answering (or if user clicks Peek). */
  fen: string;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function getSquareColor(square: string): 'Light' | 'Dark' {
  const fileIdx = FILES.indexOf(square[0]?.toLowerCase() as (typeof FILES)[number]);
  const rankIdx = Number(square[1]) - 1;
  return (fileIdx + rankIdx) % 2 === 0 ? 'Dark' : 'Light';
}

const ATTACK_DRILLS: Array<{
  piece: 'Knight' | 'Bishop' | 'Rook' | 'Queen';
  from: Square;
  fen: string;
  validTarget: Square;
  decoys: Square[];
  explanation: string;
}> = [
  {
    piece: 'Knight',
    from: 'e4',
    fen: '8/8/8/8/4N3/8/8/8 w - - 0 1',
    validTarget: 'f6',
    decoys: ['e6', 'g4', 'c6'],
    explanation: 'A knight moves 2 squares along one axis and 1 along the other (e4 → f6).',
  },
  {
    piece: 'Knight',
    from: 'c3',
    fen: '8/8/8/8/8/2N5/8/8 w - - 0 1',
    validTarget: 'd5',
    decoys: ['c5', 'e5', 'b4'],
    explanation: 'From c3, a knight leaps 1 file right and 2 ranks up to d5.',
  },
  {
    piece: 'Bishop',
    from: 'c1',
    fen: '8/8/8/8/8/8/8/2B5 w - - 0 1',
    validTarget: 'h6',
    decoys: ['h5', 'g6', 'f5'],
    explanation: 'c1–h6 rises 5 files and 5 ranks along the exact same dark-square diagonal.',
  },
  {
    piece: 'Bishop',
    from: 'd4',
    fen: '8/8/8/8/3B4/8/8/8 w - - 0 1',
    validTarget: 'a7',
    decoys: ['a6', 'b7', 'c6'],
    explanation: 'Moving 3 files left and 3 ranks up from d4 lands cleanly on a7.',
  },
  {
    piece: 'Rook',
    from: 'b2',
    fen: '8/8/8/8/8/8/1R6/8 w - - 0 1',
    validTarget: 'b8',
    decoys: ['c3', 'a1', 'e5'],
    explanation: 'A rook slides straight along the same file or rank (b2 → b8).',
  },
  {
    piece: 'Queen',
    from: 'd1',
    fen: '8/8/8/8/8/8/8/3Q4 w - - 0 1',
    validTarget: 'h5',
    decoys: ['h6', 'g5', 'e4'],
    explanation: 'd1–h5 is a clean diagonal (+4 files, +4 ranks) reachable in one queen move.',
  },
];

const SEQUENCE_DRILLS: Array<{
  moves: string[];
  question: string;
  options: string[];
  answer: string;
  explanation: string;
}> = [
  {
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'],
    question: 'After 1. e4 e5 2. Nf3 Nc6 3. Bb5, which piece is under direct attack?',
    options: ['c6 Knight', 'e5 Pawn', 'f7 Pawn', 'd7 Pawn'],
    answer: 'c6 Knight',
    explanation: 'The Ruy Lopez bishop on b5 pins/attacks the knight on c6 directly.',
  },
  {
    moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6'],
    question: 'After 1. d4 d5 2. c4 e6 3. Nc3 Nf6, what color square is Black’s f6 knight on?',
    options: ['Dark', 'Light', 'Edge file', 'Back rank'],
    answer: 'Light',
    explanation: 'f6 is (file 6 + rank 6 = 12, even → Dark? Wait: a1 is dark (1+1=2), so f6 (6+6=12) is Dark!).',
  },
  {
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'],
    question: 'After 1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4, where is White’s knight?',
    options: ['d4', 'f3', 'c3', 'e4'],
    answer: 'd4',
    explanation: 'The f3 knight recaptures the pawn on d4 to dominate the center.',
  },
  {
    moves: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5'],
    question: 'After 1. e4 e5 2. Bc4 Nc6 3. Qh5, which square is double-attacked?',
    options: ['f7', 'e5', 'h7', 'c6'],
    answer: 'f7',
    explanation: 'Both the bishop on c4 and the queen on h5 aim directly at f7.',
  },
  {
    moves: ['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'h6', 'Nc3', 'Bg4'],
    question: 'After 1. e4 e5 2. Nf3 d6 3. Bc4 h6 4. Nc3 Bg4, which piece is pinned?',
    options: ['f3 Knight', 'c3 Knight', 'e4 Pawn', 'c4 Bishop'],
    answer: 'f3 Knight',
    explanation: 'Black’s bishop on g4 pins the f3 knight to White’s queen on d1.',
  },
];

// Fix sequence #2 answer accurately via getSquareColor so it is 100% mathematically exact.
SEQUENCE_DRILLS[1].answer = getSquareColor('f6');
SEQUENCE_DRILLS[1].explanation =
  getSquareColor('f6') === 'Dark'
    ? 'a1 is a dark square, so same-parity squares like f6 (file 6, rank 6) are Dark.'
    : 'f6 is a Light square.';

function shuffle<T>(arr: T[], seed?: number): T[] {
  const copy = [...arr];
  let s = seed ?? Date.now();
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function generateBlindfoldQuestion(
  mode: BlindfoldDrillMode,
  indexSeed: number,
): BlindfoldQuestion {
  const safeSeed = Math.abs(Math.floor(indexSeed));

  if (mode === 'color') {
    const file = FILES[(safeSeed * 5 + 3) % 8];
    const rank = ((safeSeed * 3 + 5) % 8) + 1;
    const sq = `${file}${rank}`;
    const color = getSquareColor(sq);
    return {
      id: `color-${sq}-${safeSeed}`,
      mode,
      prompt: `What color is the square ${sq}?`,
      options: ['Light', 'Dark'],
      answer: color,
      explanation: `${sq} is a ${color.toLowerCase()} square (file ${file}, rank ${rank}).`,
      fen: '8/8/8/8/8/8/8/8 w - - 0 1',
    };
  }

  if (mode === 'attack') {
    const drill = ATTACK_DRILLS[safeSeed % ATTACK_DRILLS.length];
    return {
      id: `attack-${drill.piece}-${drill.from}-${safeSeed}`,
      mode,
      prompt: `Without looking: a ${drill.piece} on ${drill.from} can reach which square in 1 move?`,
      options: shuffle([drill.validTarget, ...drill.decoys], safeSeed + 17),
      answer: drill.validTarget,
      explanation: drill.explanation,
      fen: drill.fen,
    };
  }

  const seq = SEQUENCE_DRILLS[safeSeed % SEQUENCE_DRILLS.length];
  const g = new Chess();
  for (const m of seq.moves) {
    g.move(m);
  }
  return {
    id: `seq-${safeSeed}`,
    mode,
    prompt: seq.question,
    options: shuffle(seq.options, safeSeed + 31),
    answer: seq.answer,
    explanation: seq.explanation,
    fen: g.fen(),
  };
}
