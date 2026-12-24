export type EndgameSide = 'w' | 'b';

export interface EndgameDrill {
  id: string;
  title: string;
  category: 'Pawn' | 'Rook' | 'Queen' | 'Mate' | 'Tactics';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  fen: string;
  side: EndgameSide;
  /** UCI move sequence: even indices = player move, odd indices = auto-reply */
  moves: string[];
  goal: string;
  tip: string;
}

export const ENDGAME_DRILLS: EndgameDrill[] = [
  {
    id: 'end-kq-mate-1',
    title: 'Queen Box Mate',
    category: 'Queen',
    difficulty: 'Beginner',
    fen: '6k1/5Q2/6K1/8/8/8/8/8 w - - 0 1',
    side: 'w',
    moves: ['f7g7'],
    goal: 'Checkmate in 1 move with the Queen supported by your King.',
    tip: 'Use the King to guard the Queen directly in front of the enemy King.',
  },
  {
    id: 'end-kr-backrank',
    title: 'Rook Back-Rank Finish',
    category: 'Rook',
    difficulty: 'Beginner',
    fen: '6k1/8/6K1/8/8/8/8/R7 w - - 0 1',
    side: 'w',
    moves: ['a1a8'],
    goal: 'Deliver checkmate along the 8th rank with your Rook.',
    tip: 'When the enemy King is trapped in opposition on the edge, slide the Rook to the back rank.',
  },
  {
    id: 'end-backrank-deflect',
    title: 'Ladder Checkmate',
    category: 'Mate',
    difficulty: 'Beginner',
    fen: '4k3/1R6/8/8/8/8/R7/4K3 w - - 0 1',
    side: 'w',
    moves: ['a2a8'],
    goal: 'Use both Rooks together to finish the ladder mate.',
    tip: 'One Rook cuts off the 7th rank; the second delivers check on the 8th.',
  },
  {
    id: 'end-kp-opposition',
    title: 'Key Square Invasion',
    category: 'Pawn',
    difficulty: 'Intermediate',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    side: 'w',
    moves: ['e6d6', 'e8d8', 'e5e6', 'd8e8', 'e6e7'],
    goal: 'Secure the key squares ahead of your pawn to force promotion.',
    tip: 'Move the King forward before pushing the pawn whenever possible.',
  },
  {
    id: 'end-kp-promo-race',
    title: 'Shoulder the King',
    category: 'Pawn',
    difficulty: 'Intermediate',
    fen: '4k3/8/8/4PK2/8/8/8/8 w - - 0 1',
    side: 'w',
    moves: ['f5e6', 'e8d8', 'e6f7', 'd8d7', 'e5e6'],
    goal: 'Take opposition on e6 and escort your passed pawn toward promotion.',
    tip: 'Never let the defending king stay directly in front of your pawn.',
  },
  {
    id: 'end-rook-cut-off',
    title: 'Rook Promotion Win',
    category: 'Rook',
    difficulty: 'Advanced',
    fen: '1K1k4/1P6/8/8/8/8/8/R6r w - - 0 1',
    side: 'w',
    moves: ['a1h1', 'd8d7', 'h1h6'],
    goal: 'Capture the undefended rook immediately to secure a completely winning endgame.',
    tip: 'Always check for tactical hanging pieces in rook endgames.',
  },
  {
    id: 'end-smother-corner',
    title: 'Arabian Rook & Knight Mate',
    category: 'Mate',
    difficulty: 'Advanced',
    fen: '7k/6R1/5N2/8/8/8/8/6K1 w - - 0 1',
    side: 'w',
    moves: ['g7h7'],
    goal: 'Deliver the classic Arabian checkmate in the corner.',
    tip: 'The Knight guards g8 and h7 so the Rook lands safely next to the King.',
  },
  {
    id: 'end-queen-skewer',
    title: 'Queen Fork Conversion',
    category: 'Tactics',
    difficulty: 'Intermediate',
    fen: '4k3/8/8/8/8/8/4r3/Q5K1 w - - 0 1',
    side: 'w',
    moves: ['a1h8', 'e8d7', 'h8h3'],
    goal: 'Check along the h-file and swing back to pick up the loose rook.',
    tip: 'Long queen checks keep the initiative while attacking undefended pieces.',
  },
  {
    id: 'end-lucena-bridge',
    title: 'Lucena Position — Build the Bridge',
    category: 'Rook',
    difficulty: 'Advanced',
    fen: '1K6/1P1R4/8/8/8/8/2r5/5k2 w - - 0 1',
    side: 'w',
    moves: ['d7d4', 'c2b2', 'd4d6'],
    goal: 'Activate your rook to the 4th rank to build a shielding bridge against checks.',
    tip: 'In the Lucena position, lift your rook to the 4th rank first to shield your king from side checks.',
  },
  {
    id: 'end-philidor-hold',
    title: 'Philidor Defense — Hold the 6th',
    category: 'Rook',
    difficulty: 'Advanced',
    fen: '4k3/8/r7/4P3/4K3/8/8/6R1 b - - 0 1',
    side: 'b',
    moves: ['a6a4', 'e4f5', 'a4a6'],
    goal: 'Keep your rook active on the 6th/4th ranks to prevent White’s king from shielding the pawn.',
    tip: 'The Philidor Defense cuts the enemy king off until the pawn advances, then switches to back-rank checks.',
  },
  {
    id: 'end-distant-opp',
    title: 'Opposition Breakthrough',
    category: 'Pawn',
    difficulty: 'Intermediate',
    fen: '8/8/3k4/8/3K4/3P4/8/8 w - - 0 1',
    side: 'w',
    moves: ['d4e4', 'd6e6', 'd3d4', 'e6d6', 'd4d5'],
    goal: 'Maintain active king control and advance your pawn safely without giving up opposition.',
    tip: 'Step sideways to fight for the key squares on the 6th rank before committing the pawn.',
  },
  {
    id: 'end-pawn-square-rule',
    title: 'Rule of the Square',
    category: 'Pawn',
    difficulty: 'Beginner',
    fen: '8/8/8/P6k/8/8/8/4K3 w - - 0 1',
    side: 'w',
    moves: ['a5a6', 'h5g6', 'a6a7'],
    goal: 'Push the outside passed pawn immediately — the black king is outside the square.',
    tip: 'Count diagonally from your pawn to the promotion rank to see if the enemy king can catch it.',
  },
  {
    id: 'end-queen-mate-corner',
    title: 'Queen & King Back-Rank Mate',
    category: 'Queen',
    difficulty: 'Beginner',
    fen: '3k4/8/3K4/8/8/8/8/Q7 w - - 0 1',
    side: 'w',
    moves: ['a1a8'],
    goal: 'Deliver checkmate in 1 move using opposition and the back rank.',
    tip: 'Opposition from d6 seals all three escape squares on the 7th rank.',
  },
  {
    id: 'end-rook-skewer-win',
    title: 'Rook X-Ray Skewer',
    category: 'Tactics',
    difficulty: 'Intermediate',
    fen: '4k3/8/8/8/8/8/4r3/4K2R w - - 0 1',
    side: 'w',
    moves: ['e1e2'],
    goal: 'Capture the undefended rook checking on e2 cleanly with your king.',
    tip: 'Always check whether checking pieces are actually protected before fleeing.',
  },
];

export interface EndgameEvalResult {
  ok: boolean;
  isComplete: boolean;
  nextPlyIndex: number;
  expectedUci: string | null;
}

export function evaluateEndgameMove(
  drill: EndgameDrill,
  plyIndex: number,
  playedUci: string,
): EndgameEvalResult {
  const expected = drill.moves[plyIndex] ?? null;
  if (!expected) {
    return { ok: false, isComplete: true, nextPlyIndex: plyIndex, expectedUci: null };
  }
  const normalizedPlayed = playedUci.trim().toLowerCase();
  const normalizedExpected = expected.trim().toLowerCase();
  if (normalizedPlayed !== normalizedExpected) {
    return { ok: false, isComplete: false, nextPlyIndex: plyIndex, expectedUci: expected };
  }
  const nextPlyIndex = plyIndex + 1;
  return {
    ok: true,
    isComplete: nextPlyIndex >= drill.moves.length,
    nextPlyIndex,
    expectedUci: expected,
  };
}

export function shouldEndgameAutoReply(drill: EndgameDrill, plyIndex: number): boolean {
  return plyIndex < drill.moves.length && plyIndex % 2 === 1;
}
