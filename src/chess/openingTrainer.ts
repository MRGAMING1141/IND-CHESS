import { OPENINGS_BOOK_CATALOG, type OpeningDefinition } from './openings';

export interface OpeningDrill {
  id: string;
  eco: string;
  name: string;
  variation?: string;
  side: 'w' | 'b';
  moves: string[];
  summary: string;
}

const FEATURED_SPECS: Array<{
  eco: string;
  name: string;
  variation?: string;
  side: 'w' | 'b';
  summary: string;
}> = [
  {
    eco: 'C53',
    name: 'Italian Game',
    variation: 'Giuoco Piano',
    side: 'w',
    summary: 'Classic rapid development targeting f7 and controlling the center.',
  },
  {
    eco: 'C70',
    name: 'Ruy Lopez',
    variation: 'Morphy Defense',
    side: 'w',
    summary: 'Timeless pressure against the defender of e5 with long-term plans.',
  },
  {
    eco: 'C44',
    name: 'Scotch Game',
    side: 'w',
    summary: 'Direct central break on move 3 to open lines for active pieces.',
  },
  {
    eco: 'D02',
    name: 'London System',
    side: 'w',
    summary: 'Solid pyramid structure with Bf4 that works against most setups.',
  },
  {
    eco: 'D06',
    name: "Queen's Gambit",
    side: 'w',
    summary: 'Fight for central space immediately with c4 against d5.',
  },
  {
    eco: 'B90',
    name: 'Sicilian Defense',
    variation: 'Najdorf Variation',
    side: 'b',
    summary: 'Sharp counterattacking defense aiming for queenside play.',
  },
  {
    eco: 'B18',
    name: 'Caro-Kann Defense',
    variation: 'Classical Variation',
    side: 'b',
    summary: 'Rock-solid structure that frees the light-squared bishop early.',
  },
  {
    eco: 'C15',
    name: 'French Defense',
    variation: 'Winawer Variation',
    side: 'b',
    summary: 'Challenge e4 with d5 and pin the knight on c3.',
  },
  {
    eco: 'B01',
    name: 'Scandinavian Defense',
    variation: 'Main Line',
    side: 'b',
    summary: 'Immediate central challenge that simplifies into active play.',
  },
  {
    eco: 'E62',
    name: "King's Indian Defense",
    variation: 'Fianchetto Variation',
    side: 'b',
    summary: 'Hypermodern kingside fianchetto preparing a central strike.',
  },
];

function findBookEntry(
  eco: string,
  name: string,
  variation?: string,
): OpeningDefinition | undefined {
  return (
    OPENINGS_BOOK_CATALOG.find(
      (entry) =>
        entry.eco === eco &&
        entry.name === name &&
        (variation ? entry.variation === variation : !entry.variation),
    ) ?? OPENINGS_BOOK_CATALOG.find((entry) => entry.eco === eco && entry.name === name)
  );
}

export const OPENING_DRILLS: OpeningDrill[] = FEATURED_SPECS.flatMap((spec) => {
  const entry = findBookEntry(spec.eco, spec.name, spec.variation);
  if (!entry || entry.moves.length < 3) return [];
  const slug = `${entry.eco}-${entry.name}-${entry.variation ?? 'main'}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return [
    {
      id: slug,
      eco: entry.eco,
      name: entry.name,
      variation: entry.variation,
      side: spec.side,
      moves: entry.moves,
      summary: spec.summary,
    },
  ];
});

export function normalizeDrillSan(san: string): string {
  return san.trim().replace(/[+#!?]+$/g, '');
}

export function evaluateDrillMove(
  drill: Pick<OpeningDrill, 'moves'>,
  plyIndex: number,
  playedSan: string,
): { ok: boolean; expectedSan: string | null; isComplete: boolean; nextPlyIndex: number } {
  const expectedSan = drill.moves[plyIndex] ?? null;
  if (!expectedSan) {
    return { ok: false, expectedSan: null, isComplete: true, nextPlyIndex: plyIndex };
  }
  const ok = normalizeDrillSan(playedSan) === normalizeDrillSan(expectedSan);
  if (!ok) {
    return { ok: false, expectedSan, isComplete: false, nextPlyIndex: plyIndex };
  }
  const nextPlyIndex = plyIndex + 1;
  return {
    ok: true,
    expectedSan,
    isComplete: nextPlyIndex >= drill.moves.length,
    nextPlyIndex,
  };
}

export function shouldAutoReply(
  drill: Pick<OpeningDrill, 'side' | 'moves'>,
  plyIndex: number,
): boolean {
  if (plyIndex >= drill.moves.length) return false;
  const sideToMove: 'w' | 'b' = plyIndex % 2 === 0 ? 'w' : 'b';
  return sideToMove !== drill.side;
}
