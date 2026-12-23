export interface RankCardData {
  displayName: string;
  username: string;
  rating: number;
  highestRating: number;
  wins: number;
  losses: number;
  draws: number;
  puzzlesSolved: number;
  puzzleRating: number;
  tierLabel: string;
  winRatePct: number;
  shareText: string;
}

export function getRatingTierLabel(rating: number): string {
  if (rating >= 2200) return 'Grandmaster Tier';
  if (rating >= 2000) return 'Master Tier';
  if (rating >= 1800) return 'Candidate Tier';
  if (rating >= 1600) return 'Club Champion';
  if (rating >= 1400) return 'Tactician';
  if (rating >= 1200) return 'Rising Player';
  if (rating >= 1000) return 'Contender';
  if (rating >= 700) return 'Challenger';
  return 'Starter Tier';
}

export function buildRankCardData(input: {
  displayName: string;
  username: string;
  rating: number;
  highestRating: number;
  wins: number;
  losses: number;
  draws: number;
  puzzlesSolved: number;
  puzzleRating: number;
}): RankCardData {
  const total = input.wins + input.losses + input.draws;
  const winRatePct =
    total > 0 ? Math.round(((input.wins + input.draws * 0.5) / total) * 100) : 0;
  const tierLabel = getRatingTierLabel(input.rating);
  const safeName = (input.displayName || 'IND Chess Player').trim();
  const safeHandle = (input.username || 'player').trim().replace(/^@+/, '');

  const shareText = [
    `IND Chess · ${safeName} (@${safeHandle})`,
    `${tierLabel} · ${input.rating} ELO (Peak ${input.highestRating})`,
    `Record: ${input.wins}W-${input.losses}L-${input.draws}D (${winRatePct}% score)`,
    `Puzzles: ${input.puzzlesSolved} solved (${input.puzzleRating} rating)`,
  ].join('\n');

  return {
    displayName: safeName,
    username: safeHandle,
    rating: input.rating,
    highestRating: input.highestRating,
    wins: input.wins,
    losses: input.losses,
    draws: input.draws,
    puzzlesSolved: input.puzzlesSolved,
    puzzleRating: input.puzzleRating,
    tierLabel,
    winRatePct,
    shareText,
  };
}
