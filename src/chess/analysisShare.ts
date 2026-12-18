import type { AnalysisReportSummary, AnalyzedMove, MoveQualityCounts } from './types';

export function buildEmptyMoveQualityCounts(): MoveQualityCounts {
  return {
    brilliant: 0,
    best: 0,
    excellent: 0,
    tricky: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };
}

export function summarizeMoveQualities(moves: AnalyzedMove[]): {
  countsWhite: MoveQualityCounts;
  countsBlack: MoveQualityCounts;
  countsTotal: MoveQualityCounts;
} {
  const countsWhite = buildEmptyMoveQualityCounts();
  const countsBlack = buildEmptyMoveQualityCounts();
  const countsTotal = buildEmptyMoveQualityCounts();

  for (const mv of moves) {
    const cls = mv.classification;
    countsTotal[cls] = (countsTotal[cls] ?? 0) + 1;
    if (mv.color === 'w') {
      countsWhite[cls] = (countsWhite[cls] ?? 0) + 1;
    } else {
      countsBlack[cls] = (countsBlack[cls] ?? 0) + 1;
    }
  }

  return { countsWhite, countsBlack, countsTotal };
}

export function buildMatchOverviewShareText(input: {
  whiteName: string;
  blackName: string;
  result: string;
  resultReason?: string;
  timeControl?: string;
  summary: AnalysisReportSummary;
  appUrl?: string;
}): string {
  const { whiteName, blackName, result, resultReason, timeControl, summary } = input;
  const w = summary.countsWhite;
  const b = summary.countsBlack;
  const header = `IND Chess Match Overview (${result}${timeControl ? ` · ${timeControl}` : ''})`;
  const players = `${whiteName} (${summary.whiteAccuracy}% acc) vs ${blackName} (${summary.blackAccuracy}% acc)`;
  const reasonLine = resultReason ? `Result: ${resultReason.replace(/_/g, ' ')}` : '';
  const whiteBreakdown = `White: ${w.brilliant + w.best} Best/!! · ${w.excellent} Excellent · ${w.tricky} Tricky · ${w.good} Good · ${w.inaccuracy} Inaccuracy · ${w.mistake} Mistake · ${w.blunder} Blunder`;
  const blackBreakdown = `Black: ${b.brilliant + b.best} Best/!! · ${b.excellent} Excellent · ${b.tricky} Tricky · ${b.good} Good · ${b.inaccuracy} Inaccuracy · ${b.mistake} Mistake · ${b.blunder} Blunder`;
  const bestLine = summary.bestMoment
    ? `Top Move: ${summary.bestMoment.moveNumber}.${summary.bestMoment.color === 'b' ? '..' : ''} ${summary.bestMoment.san}`
    : '';
  const footer = input.appUrl ? `Play on IND Chess: ${input.appUrl}` : 'Play on IND Chess';

  return [header, players, reasonLine, whiteBreakdown, blackBreakdown, bestLine, footer]
    .filter(Boolean)
    .join('\n');
}
