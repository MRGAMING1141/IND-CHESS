export interface OpeningDefinition {
  eco: string;
  name: string;
  variation?: string;
  moves: string[];
}

export interface OpeningMatch {
  eco: string;
  name: string;
  variation?: string;
  matchedPlies: number;
}

const RAW_OPENINGS: [eco: string, name: string, variation: string | undefined, seq: string][] = [
  // Open Games & King's Pawn
  ['B00', "King's Pawn Game", undefined, 'e4'],
  ['C20', "King's Pawn Game", 'Open Game', 'e4 e5'],
  ['C21', 'Center Game', undefined, 'e4 e5 d4 exd4'],
  ['C23', "Bishop's Opening", undefined, 'e4 e5 Bc4'],
  ['C25', 'Vienna Game', undefined, 'e4 e5 Nc3'],
  ['C26', 'Vienna Game', 'Falkbeer Variation', 'e4 e5 Nc3 Nf6'],
  ['C30', "King's Gambit", undefined, 'e4 e5 f4'],
  ['C33', "King's Gambit Accepted", undefined, 'e4 e5 f4 exf4'],
  ['C40', "King's Knight Opening", undefined, 'e4 e5 Nf3'],
  ['C41', 'Philidor Defense', undefined, 'e4 e5 Nf3 d6'],
  ['C42', "Petrov's Defense", undefined, 'e4 e5 Nf3 Nf6'],
  ['C43', "Petrov's Defense", 'Modern Attack', 'e4 e5 Nf3 Nf6 d4'],
  ['C44', 'Scotch Game', undefined, 'e4 e5 Nf3 Nc6 d4'],
  ['C45', 'Scotch Game', 'Classical Variation', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'],
  ['C46', 'Three Knights Game', undefined, 'e4 e5 Nf3 Nc6 Nc3'],
  ['C47', 'Four Knights Game', undefined, 'e4 e5 Nf3 Nc6 Nc3 Nf6'],
  ['C48', 'Four Knights Game', 'Spanish Variation', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5'],
  ['C50', 'Italian Game', undefined, 'e4 e5 Nf3 Nc6 Bc4'],
  ['C50', 'Italian Game', 'Giuoco Pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3'],
  ['C51', 'Italian Game', 'Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4'],
  ['C53', 'Italian Game', 'Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5'],
  ['C54', 'Italian Game', 'Giuoco Piano Main Line', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3'],
  ['C54', 'Italian Game', 'Giuoco Piano Attack', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4'],
  ['C55', 'Two Knights Defense', undefined, 'e4 e5 Nf3 Nc6 Bc4 Nf6'],
  ['C57', 'Two Knights Defense', 'Fried Liver Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5'],
  ['C60', 'Ruy Lopez', undefined, 'e4 e5 Nf3 Nc6 Bb5'],
  ['C65', 'Ruy Lopez', 'Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6'],
  ['C68', 'Ruy Lopez', 'Exchange Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'],
  ['C70', 'Ruy Lopez', 'Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4'],
  ['C78', 'Ruy Lopez', 'Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'],
  ['C84', 'Ruy Lopez', 'Closed Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'],

  // Sicilian Defense
  ['B20', 'Sicilian Defense', undefined, 'e4 c5'],
  ['B21', 'Sicilian Defense', 'Smith-Morra Gambit', 'e4 c5 d4 cxd4 c3'],
  ['B22', 'Sicilian Defense', 'Alapin Variation', 'e4 c5 c3'],
  ['B23', 'Sicilian Defense', 'Closed Variation', 'e4 c5 Nc3'],
  ['B30', 'Sicilian Defense', 'Old Sicilian', 'e4 c5 Nf3 Nc6'],
  ['B30', 'Sicilian Defense', 'Rossolimo Variation', 'e4 c5 Nf3 Nc6 Bb5'],
  ['B32', 'Sicilian Defense', 'Open Sicilian', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4'],
  ['B33', 'Sicilian Defense', 'Sveshnikov Variation', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'],
  ['B35', 'Sicilian Defense', 'Accelerated Dragon', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6'],
  ['B40', 'Sicilian Defense', 'French Variation', 'e4 c5 Nf3 e6'],
  ['B42', 'Sicilian Defense', 'Kan Variation', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6'],
  ['B50', 'Sicilian Defense', 'Modern Variations', 'e4 c5 Nf3 d6'],
  ['B52', 'Sicilian Defense', 'Canal-Sokolsky Attack', 'e4 c5 Nf3 d6 Bb5+'],
  ['B56', 'Sicilian Defense', 'Open Sicilian', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3'],
  ['B60', 'Sicilian Defense', 'Richter-Rauzer', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6'],
  ['B70', 'Sicilian Defense', 'Dragon Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'],
  ['B80', 'Sicilian Defense', 'Scheveningen Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6'],
  ['B90', 'Sicilian Defense', 'Najdorf Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],

  // Semi-Open Games
  ['B01', 'Scandinavian Defense', undefined, 'e4 d5'],
  ['B01', 'Scandinavian Defense', 'Main Line', 'e4 d5 exd5 Qxd5 Nc3 Qa5'],
  ['B02', "Alekhine's Defense", undefined, 'e4 Nf6'],
  ['B06', 'Modern Defense', undefined, 'e4 g6'],
  ['B07', 'Pirc Defense', undefined, 'e4 d6 d4 Nf6'],
  ['B07', 'Pirc Defense', 'Austrian Attack', 'e4 d6 d4 Nf6 Nc3 g6 f4'],
  ['B10', 'Caro-Kann Defense', undefined, 'e4 c6'],
  ['B12', 'Caro-Kann Defense', 'Advance Variation', 'e4 c6 d4 d5 e5'],
  ['B13', 'Caro-Kann Defense', 'Exchange Variation', 'e4 c6 d4 d5 exd5 cxd5'],
  ['B14', 'Caro-Kann Defense', 'Panov Attack', 'e4 c6 d4 d5 exd5 cxd5 c4'],
  ['B18', 'Caro-Kann Defense', 'Classical Variation', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5'],
  ['C00', 'French Defense', undefined, 'e4 e6'],
  ['C01', 'French Defense', 'Exchange Variation', 'e4 e6 d4 d5 exd5 exd5'],
  ['C02', 'French Defense', 'Advance Variation', 'e4 e6 d4 d5 e5'],
  ['C03', 'French Defense', 'Tarrasch Variation', 'e4 e6 d4 d5 Nd2'],
  ['C11', 'French Defense', 'Classical Variation', 'e4 e6 d4 d5 Nc3 Nf6'],
  ['C15', 'French Defense', 'Winawer Variation', 'e4 e6 d4 d5 Nc3 Bb4'],

  // Queen's Pawn & Closed Games
  ['A40', "Queen's Pawn Game", undefined, 'd4'],
  ['A45', "Queen's Pawn Game", 'Trompowsky Attack', 'd4 Nf6 Bg5'],
  ['A46', "Queen's Pawn Game", 'Torre Attack', 'd4 Nf6 Nf3 e6 Bg5'],
  ['D00', "Queen's Pawn Game", 'Symmetrical', 'd4 d5'],
  ['D02', 'London System', undefined, 'd4 d5 Nf3 Nf6 Bf4'],
  ['D02', 'London System', undefined, 'd4 d5 Bf4'],
  ['D02', 'London System', undefined, 'd4 Nf6 Bf4'],
  ['D05', 'Colle System', undefined, 'd4 d5 Nf3 Nf6 e3'],
  ['D06', "Queen's Gambit", undefined, 'd4 d5 c4'],
  ['D10', 'Slav Defense', undefined, 'd4 d5 c4 c6'],
  ['D15', 'Slav Defense', 'Main Line', 'd4 d5 c4 c6 Nf3 Nf6 Nc3'],
  ['D20', "Queen's Gambit Accepted", undefined, 'd4 d5 c4 dxc4'],
  ['D30', "Queen's Gambit Declined", undefined, 'd4 d5 c4 e6'],
  ['D35', "Queen's Gambit Declined", 'Exchange Variation', 'd4 d5 c4 e6 Nc3 Nf6 cxd5'],
  ['D37', "Queen's Gambit Declined", 'Three Knights', 'd4 d5 c4 e6 Nc3 Nf6 Nf3'],
  ['D43', 'Semi-Slav Defense', undefined, 'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6'],

  // Indian & Flank Systems
  ['A56', 'Benoni Defense', undefined, 'd4 Nf6 c4 c5'],
  ['A57', 'Benko Gambit', undefined, 'd4 Nf6 c4 c5 d5 b5'],
  ['A80', 'Dutch Defense', undefined, 'd4 f5'],
  ['E00', 'Catalan Opening', undefined, 'd4 Nf6 c4 e6 g3'],
  ['E11', 'Bogo-Indian Defense', undefined, 'd4 Nf6 c4 e6 Nf3 Bb4+'],
  ['E12', "Queen's Indian Defense", undefined, 'd4 Nf6 c4 e6 Nf3 b6'],
  ['E20', 'Nimzo-Indian Defense', undefined, 'd4 Nf6 c4 e6 Nc3 Bb4'],
  ['E60', "King's Indian Defense", undefined, 'd4 Nf6 c4 g6'],
  ['E62', "King's Indian Defense", 'Fianchetto Variation', 'd4 Nf6 c4 g6 Nc3 Bg7 Nf3 d6 g3'],
  ['E70', "King's Indian Defense", 'Classical Variation', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6'],
  ['D80', 'Grünfeld Defense', undefined, 'd4 Nf6 c4 g6 Nc3 d5'],

  // Flank Openings
  ['A00', "King's Indian Attack", undefined, 'Nf3 d5 g3'],
  ['A02', "Bird's Opening", undefined, 'f4'],
  ['A04', 'Réti Opening', undefined, 'Nf3'],
  ['A05', 'Réti Opening', undefined, 'Nf3 Nf6'],
  ['A09', 'Réti Opening', 'Advance Variation', 'Nf3 d5 c4'],
  ['A10', 'English Opening', undefined, 'c4'],
  ['A15', 'English Opening', 'Anglo-Indian', 'c4 Nf6'],
  ['A20', 'English Opening', 'Reversed Sicilian', 'c4 e5'],
  ['A30', 'English Opening', 'Symmetrical Variation', 'c4 c5'],
];

export const OPENINGS_BOOK_CATALOG: OpeningDefinition[] = RAW_OPENINGS.map(
  ([eco, name, variation, seq]) => ({
    eco,
    name,
    variation,
    moves: seq.split(/\s+/).filter(Boolean),
  }),
);

function normalizeSan(san: string): string {
  return san.trim().replace(/[+#!?]+$/g, '');
}

/**
 * Finds the longest matching ECO opening prefix for a SAN move list.
 */
export function detectOpeningFromMoves(sanMoves: string[]): OpeningMatch | null {
  if (!sanMoves || sanMoves.length === 0) return null;
  const normalized = sanMoves.map(normalizeSan);

  let best: OpeningMatch | null = null;
  for (const entry of OPENINGS_BOOK_CATALOG) {
    if (entry.moves.length > normalized.length) continue;
    let matches = true;
    for (let i = 0; i < entry.moves.length; i++) {
      if (normalized[i] !== entry.moves[i]) {
        matches = false;
        break;
      }
    }
    if (matches && (!best || entry.moves.length > best.matchedPlies)) {
      best = {
        eco: entry.eco,
        name: entry.name,
        variation: entry.variation,
        matchedPlies: entry.moves.length,
      };
    }
  }

  return best;
}

export function formatOpeningLabel(match: OpeningMatch): string {
  return match.variation ? `${match.name} · ${match.variation}` : match.name;
}
