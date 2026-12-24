import { Chess } from 'chess.js';
import type { AnalyzedMove, MoveClassification } from './types';
import { formatEvalLabel } from './evalGraph';

const CLASSIFICATION_NAG: Record<MoveClassification, string> = {
  brilliant: '$3', // !!
  best: '',
  excellent: '$1', // !
  tricky: '$5', // !?
  good: '',
  inaccuracy: '$6', // ?!
  mistake: '$2', // ?
  blunder: '$4', // ??
};

const CLASSIFICATION_LABEL: Record<MoveClassification, string> = {
  brilliant: 'Brilliant',
  best: 'Best',
  excellent: 'Excellent',
  tricky: 'Tricky',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

export interface AnnotatedPgnOptions {
  whiteName?: string;
  blackName?: string;
  result?: string;
  event?: string;
  whiteAccuracy?: number;
  blackAccuracy?: number;
}

/**
 * Generates a portable, standards-compliant annotated PGN including NAG glyphs
 * ($1..$6) and compact evaluation comments for each analyzed half-move.
 */
export function buildAnnotatedPgn(
  sourcePgn: string,
  moves: AnalyzedMove[],
  options: AnnotatedPgnOptions = {},
): string {
  const parser = new Chess();
  try {
    parser.loadPgn(sourcePgn, { strict: false });
  } catch {
    // Fallback cleanly using headers from options
  }
  const srcHeaders = parser.header();
  const white = options.whiteName || (srcHeaders.White && srcHeaders.White !== '?' ? srcHeaders.White : 'White');
  const black = options.blackName || (srcHeaders.Black && srcHeaders.Black !== '?' ? srcHeaders.Black : 'Black');
  const result = options.result || srcHeaders.Result || '*';
  const event = options.event || (srcHeaders.Event && srcHeaders.Event !== '?' ? srcHeaders.Event : 'IND Chess Game Review');
  const date = srcHeaders.Date && srcHeaders.Date !== '?' ? srcHeaders.Date : new Date().toISOString().slice(0, 10).replace(/-/g, '.');

  const lines: string[] = [
    `[Event "${event.replace(/"/g, "'")}"]`,
    `[Site "IND Chess"]`,
    `[Date "${date}"]`,
    `[White "${white.replace(/"/g, "'")}"]`,
    `[Black "${black.replace(/"/g, "'")}"]`,
    `[Result "${result}"]`,
  ];
  if (typeof options.whiteAccuracy === 'number' && typeof options.blackAccuracy === 'number') {
    lines.push(`[WhiteAccuracy "${options.whiteAccuracy}%"]`);
    lines.push(`[BlackAccuracy "${options.blackAccuracy}%"]`);
  }
  if (srcHeaders.SetUp === '1' && srcHeaders.FEN) {
    lines.push(`[SetUp "1"]`);
    lines.push(`[FEN "${srcHeaders.FEN}"]`);
  }

  lines.push('');

  const tokens: string[] = [];
  for (let i = 0; i < moves.length; i++) {
    const mv = moves[i];
    const evalStr = formatEvalLabel(mv.evalAfterCp);
    const nag = CLASSIFICATION_NAG[mv.classification];
    const hasBetter =
      mv.bestMoveSan &&
      mv.bestMoveSan !== mv.san &&
      (mv.classification === 'inaccuracy' || mv.classification === 'mistake' || mv.classification === 'blunder');

    const commentParts = [`${evalStr} (${CLASSIFICATION_LABEL[mv.classification]})`];
    if (hasBetter) {
      commentParts.push(`Best: ${mv.bestMoveSan}`);
    }
    const comment = `{${commentParts.join(' | ')}}`;

    if (mv.color === 'w') {
      tokens.push(`${mv.moveNumber}. ${mv.san}${nag ? ` ${nag}` : ''} ${comment}`);
    } else if (i === 0) {
      tokens.push(`${mv.moveNumber}... ${mv.san}${nag ? ` ${nag}` : ''} ${comment}`);
    } else {
      tokens.push(`${mv.san}${nag ? ` ${nag}` : ''} ${comment}`);
    }
  }

  tokens.push(result);
  lines.push(tokens.join(' '));
  return lines.join('\n');
}

/**
 * Triggers a clean client-side download of an annotated `.pgn` file.
 */
export function downloadPgnFile(content: string, filename = 'indchess-review.pgn'): boolean {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return false;
  }
  const safeName = filename.endsWith('.pgn') ? filename : `${filename}.pgn`;
  const blob = new Blob([content], { type: 'application/x-chess-pgn;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
