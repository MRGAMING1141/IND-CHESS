import type { AnalyzedMove, MoveClassification } from './types';

export interface EvalGraphPoint {
  ply: number;
  x: number;
  y: number;
  cpClamped: number;
  classification: MoveClassification | null;
  san: string;
  label: string;
}

export interface EvalGraphGeometry {
  width: number;
  height: number;
  midY: number;
  points: EvalGraphPoint[];
  whiteAreaPath: string;
  blackAreaPath: string;
  linePath: string;
}

export interface MovePairRow {
  moveNumber: number;
  white: {
    ply: number;
    san: string;
    classification: MoveClassification | null;
    mark: string;
  } | null;
  black: {
    ply: number;
    san: string;
    classification: MoveClassification | null;
    mark: string;
  } | null;
}

const MAX_GRAPH_CP = 900;

/**
 * Normalizes a centipawn evaluation to [-1, 1] using a smooth curve
 * matching Chess.com's advantage graph so small edges stay legible
 * while crushing advantages saturate cleanly.
 */
export function normalizeEvalCp(cp: number): number {
  const safe = Number.isFinite(cp) ? Math.max(-MAX_GRAPH_CP, Math.min(MAX_GRAPH_CP, cp)) : 0;
  return Math.tanh(safe / 420);
}

/**
 * Formats a centipawn score from White's perspective (e.g. "+1.4", "-0.6", "0.0").
 */
export function formatEvalLabel(cp: number): string {
  if (!Number.isFinite(cp) || Math.abs(cp) < 5) return '0.0';
  const absCp = Math.abs(cp);
  if (absCp >= 99500) {
    const plies = Math.max(0, 100000 - absCp);
    const moves = Math.max(1, Math.ceil(plies / 2));
    return cp > 0 ? `+M${moves}` : `-M${moves}`;
  }
  if (absCp >= 9000) return cp > 0 ? '+M' : '-M';
  const pawns = cp / 100;
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

/**
 * Builds crisp SVG paths and point coordinates for an interactive Game Review eval graph.
 */
export function buildEvalGraphGeometry(
  moves: AnalyzedMove[],
  width = 480,
  height = 96,
): EvalGraphGeometry {
  const padX = 10;
  const padY = 9;
  const usableW = Math.max(10, width - padX * 2);
  const usableH = Math.max(10, height - padY * 2);
  const midY = height / 2;

  const totalPlies = moves.length;
  const points: EvalGraphPoint[] = [
    {
      ply: 0,
      x: padX,
      y: midY,
      cpClamped: 0,
      classification: null,
      san: 'Start',
      label: '0.0',
    },
  ];

  for (let i = 0; i < totalPlies; i++) {
    const mv = moves[i];
    const ratio = totalPlies === 0 ? 0 : (i + 1) / totalPlies;
    const x = padX + ratio * usableW;
    const norm = normalizeEvalCp(mv.evalAfterCp);
    const y = midY - norm * (usableH / 2);
    points.push({
      ply: i + 1,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      cpClamped: Math.max(-MAX_GRAPH_CP, Math.min(MAX_GRAPH_CP, mv.evalAfterCp)),
      classification: mv.classification,
      san: mv.san,
      label: formatEvalLabel(mv.evalAfterCp),
    });
  }

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
    .join(' ');

  const lastX = points[points.length - 1]?.x ?? padX;
  const firstX = points[0]?.x ?? padX;

  const whiteAreaPath = `${linePath} L ${lastX} ${midY} L ${firstX} ${midY} Z`;
  const blackAreaPath = `${linePath} L ${lastX} ${midY} L ${firstX} ${midY} Z`;

  return {
    width,
    height,
    midY,
    points,
    whiteAreaPath,
    blackAreaPath,
    linePath,
  };
}

/**
 * Returns the nearest ply index for a pointer X coordinate inside the SVG graph.
 */
export function findNearestPlyForX(points: EvalGraphPoint[], svgX: number): number {
  if (points.length === 0) return 0;
  let best = points[0];
  let bestDist = Math.abs(points[0].x - svgX);
  for (let i = 1; i < points.length; i++) {
    const dist = Math.abs(points[i].x - svgX);
    if (dist < bestDist) {
      bestDist = dist;
      best = points[i];
    }
  }
  return best.ply;
}

const CLASS_MARKS: Record<MoveClassification, string> = {
  brilliant: '!!',
  best: '★',
  excellent: '!',
  tricky: '!?',
  good: '',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

/**
 * Groups flat half-move positions into a classic two-column Chess.com move sheet.
 */
export function buildMoveSheetRows(
  positions: { san: string }[],
  analyzedMoves?: AnalyzedMove[] | null,
): MovePairRow[] {
  const rows: MovePairRow[] = [];
  for (let i = 1; i < positions.length; i += 2) {
    const whiteIdx = i - 1;
    const blackIdx = i;
    const moveNumber = Math.floor(whiteIdx / 2) + 1;
    const wAnn = analyzedMoves?.[whiteIdx] ?? null;
    const bAnn = analyzedMoves?.[blackIdx] ?? null;
    const blackPos = positions[i + 1];

    rows.push({
      moveNumber,
      white: {
        ply: i,
        san: positions[i].san,
        classification: wAnn?.classification ?? null,
        mark: wAnn ? CLASS_MARKS[wAnn.classification] : '',
      },
      black: blackPos
        ? {
            ply: i + 1,
            san: blackPos.san,
            classification: bAnn?.classification ?? null,
            mark: bAnn ? CLASS_MARKS[bAnn.classification] : '',
          }
        : null,
    });
  }
  return rows;
}

/**
 * Finds the next or previous critical move (inaccuracy, mistake, blunder, or brilliant)
 * relative to currentPly, wrapping cleanly around the game timeline.
 */
export function findNextKeyMomentPly(
  moves: AnalyzedMove[],
  currentPly: number,
  direction: 'next' | 'prev' = 'next',
  filter: 'errors' | 'all' = 'errors',
): number | null {
  if (!moves.length) return null;
  const isKey = (cls: MoveClassification) =>
    filter === 'errors'
      ? cls === 'blunder' || cls === 'mistake' || cls === 'inaccuracy'
      : cls === 'brilliant' || cls === 'blunder' || cls === 'mistake';

  const step = direction === 'next' ? 1 : -1;
  for (let offset = 1; offset <= moves.length; offset++) {
    const rawIdx = (currentPly - 1 + step * offset + moves.length * 4) % moves.length;
    if (isKey(moves[rawIdx].classification)) {
      return rawIdx + 1;
    }
  }
  return null;
}

/**
 * Generates plain-language coach feedback for an analyzed move without clutter or jargon.
 */
export function describeCoachMove(move: AnalyzedMove): {
  headline: string;
  detail: string;
  tone: 'positive' | 'neutral' | 'warn' | 'danger';
} {
  const side = move.color === 'w' ? 'White' : 'Black';
  const played = `${move.san}`;
  const best = move.bestMoveSan;
  const lossPawns = (move.cpLoss / 100).toFixed(1);
  const sideBefore = move.color === 'w' ? move.evalBeforeCp : -move.evalBeforeCp;
  const sideAfter = move.color === 'w' ? move.evalAfterCp : -move.evalAfterCp;
  const allowedMate = sideBefore > -99500 && sideAfter <= -99500;
  const missedMate = sideBefore >= 99500 && sideAfter < 99500;

  const hasAlt = Boolean(best && best !== played);

  switch (move.classification) {
    case 'brilliant':
      return {
        headline: `${played} is Brilliant!`,
        detail: `${side} found an extraordinary tactical idea that puts serious pressure on the position.`,
        tone: 'positive',
      };
    case 'best':
      return {
        headline: `${played} is the Best move`,
        detail: `Top engine choice — keeps ${side}'s position tight and accurate.`,
        tone: 'positive',
      };
    case 'excellent':
      return {
        headline: `${played} is Excellent`,
        detail: hasAlt
          ? `Almost identical to the engine's top pick ${best}. Solid play.`
          : `Very accurate continuation that keeps ${side}'s position strong.`,
        tone: 'positive',
      };
    case 'tricky':
      return {
        headline: `${played} is a Tricky try`,
        detail: hasAlt
          ? `Creates practical complications, though ${best} stays slightly cleaner objectively.`
          : `Creates sharp practical complications worth testing over the board.`,
        tone: 'neutral',
      };
    case 'good':
      return {
        headline: `${played} is Good`,
        detail: hasAlt
          ? `Playable move. ${best} was a bit sharper (-${lossPawns} pawns).`
          : `Steady continuation that maintains the balance.`,
        tone: 'neutral',
      };
    case 'inaccuracy':
      return {
        headline: `${played} is an Inaccuracy`,
        detail: missedMate
          ? hasAlt
            ? `Missed a faster forcing sequence. Better was ${best}.`
            : `Missed a faster forcing sequence.`
          : hasAlt
            ? `Slipped ${lossPawns} pawns of advantage. Better was ${best}.`
            : `Slipped ${lossPawns} pawns of advantage.`,
        tone: 'warn',
      };
    case 'mistake':
      return {
        headline: `${played} is a Mistake`,
        detail: missedMate
          ? hasAlt
            ? `Missed a forced checkmate. ${best} finished the game cleanly.`
            : `Missed a forced checkmate.`
          : hasAlt
            ? `Dropped ${lossPawns} pawns. Look for ${best} to keep control.`
            : `Dropped ${lossPawns} pawns. A quieter defensive option was safer.`,
        tone: 'warn',
      };
    case 'blunder':
      return {
        headline: `${played} is a Blunder`,
        detail: allowedMate
          ? hasAlt
            ? `Allowed a forced checkmate. ${best} was the saving move.`
            : `Allowed a forced checkmate.`
          : missedMate
            ? hasAlt
              ? `Let a forced win slip away. ${best} was decisive.`
              : `Let a forced win slip away.`
            : hasAlt
              ? `Gave away ${lossPawns} pawns and swung the game. ${best} was the saving move.`
              : `Gave away ${lossPawns} pawns and swung the game.`,
        tone: 'danger',
      };
  }
}
