export interface MatchShareCardInput {
  whiteName: string;
  blackName: string;
  result: '*' | '1-0' | '0-1' | '1/2-1/2';
  resultReason?: string;
  timeControl?: string;
  openingName?: string;
  whiteAccuracy?: number;
  blackAccuracy?: number;
  whiteBlunders?: number;
  blackBlunders?: number;
  moveCount?: number;
}

export interface MatchShareCardData {
  headline: string;
  whiteName: string;
  blackName: string;
  resultLabel: string;
  subtitle: string;
  openingLabel: string;
  statsLine: string;
  shareText: string;
}

export function buildMatchShareCardData(input: MatchShareCardInput): MatchShareCardData {
  const whiteName = (input.whiteName || 'White').trim();
  const blackName = (input.blackName || 'Black').trim();
  const resultLabel =
    input.result === '1-0'
      ? '1–0'
      : input.result === '0-1'
        ? '0–1'
        : input.result === '1/2-1/2'
          ? '½–½'
          : '*';

  const headline =
    input.result === '1-0'
      ? `${whiteName} Wins`
      : input.result === '0-1'
        ? `${blackName} Wins`
        : input.result === '1/2-1/2'
          ? 'Match Drawn'
          : 'IND Chess Match';

  const subtitleParts: string[] = [];
  if (input.timeControl) subtitleParts.push(input.timeControl);
  if (input.resultReason) subtitleParts.push(input.resultReason);
  if (typeof input.moveCount === 'number' && input.moveCount > 0) {
    subtitleParts.push(`${Math.ceil(input.moveCount / 2)} moves`);
  }
  const subtitle = subtitleParts.join(' · ') || 'Match Summary';
  const openingLabel = input.openingName?.trim() || 'Classical Chess';

  const hasAcc =
    typeof input.whiteAccuracy === 'number' && typeof input.blackAccuracy === 'number';
  const hasBlunders =
    typeof input.whiteBlunders === 'number' && typeof input.blackBlunders === 'number';

  const statsLine = hasAcc
    ? `Accuracy ${Math.round(input.whiteAccuracy!)}% vs ${Math.round(input.blackAccuracy!)}%` +
      (hasBlunders ? ` · Blunders ${input.whiteBlunders} / ${input.blackBlunders}` : '')
    : `${whiteName} vs ${blackName} · ${resultLabel}`;

  const shareText = [
    `IND Chess · ${headline} (${resultLabel})`,
    `${whiteName} vs ${blackName} · ${subtitle}`,
    openingLabel,
    statsLine,
  ].join('\n');

  return {
    headline,
    whiteName,
    blackName,
    resultLabel,
    subtitle,
    openingLabel,
    statsLine,
    shareText,
  };
}
