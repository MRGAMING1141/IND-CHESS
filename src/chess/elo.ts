export function calculateExpectedScore(playerRating: number, opponentRating: number): number {
  return 1 / (1 + Math.pow(10, (opponentRating - playerRating) / 400));
}

export function getKFactor(rating: number, gamesPlayed: number): number {
  if (gamesPlayed < 30) return 40;
  if (rating >= 2200) return 16;
  return 24;
}

export interface EloCalculationResult {
  whiteDelta: number;
  blackDelta: number;
  newWhiteRating: number;
  newBlackRating: number;
}

export function calculateEloDelta(
  whiteRating: number,
  blackRating: number,
  whiteGamesPlayed: number,
  blackGamesPlayed: number,
  result: '1-0' | '0-1' | '1/2-1/2',
): EloCalculationResult {
  const scoreWhite = result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
  const scoreBlack = 1 - scoreWhite;

  const expectedWhite = calculateExpectedScore(whiteRating, blackRating);
  const expectedBlack = 1 - expectedWhite;

  const kWhite = getKFactor(whiteRating, whiteGamesPlayed);
  const kBlack = getKFactor(blackRating, blackGamesPlayed);

  const whiteDelta = Math.round(kWhite * (scoreWhite - expectedWhite));
  const blackDelta = Math.round(kBlack * (scoreBlack - expectedBlack));

  const newWhiteRating = Math.min(3500, Math.max(100, whiteRating + whiteDelta));
  const newBlackRating = Math.min(3500, Math.max(100, blackRating + blackDelta));

  return {
    whiteDelta: newWhiteRating - whiteRating,
    blackDelta: newBlackRating - blackRating,
    newWhiteRating,
    newBlackRating,
  };
}

export function calculateWinRate(wins: number, losses: number, draws: number): number {
  const total = wins + losses + draws;
  if (total <= 0) return 0;
  return Math.round(((wins + draws * 0.5) / total) * 100);
}
