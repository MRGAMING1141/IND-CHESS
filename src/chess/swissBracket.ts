export interface SwissPlayer {
  id: string;
  name: string;
  rating: number;
  score: number;
  wins: number;
  draws: number;
  losses: number;
  buchholz: number;
  opponents: string[];
  hadBye: boolean;
}

export type SwissMatchResult = 'pending' | '1-0' | '0-1' | '1/2-1/2';

export interface SwissPairing {
  id: string;
  round: number;
  board: number;
  whiteId: string;
  blackId: string | null; // null => bye
  result: SwissMatchResult;
}

export interface SwissTournamentState {
  title: string;
  totalRounds: number;
  currentRound: number;
  players: SwissPlayer[];
  pairings: SwissPairing[];
  status: 'setup' | 'active' | 'completed';
}

export function createSwissTournament(
  title: string,
  playerInputs: { name: string; rating?: number }[],
  requestedRounds?: number,
): SwissTournamentState {
  const cleanPlayers: SwissPlayer[] = playerInputs
    .map((p, idx) => ({
      id: `p_${idx + 1}`,
      name: p.name.trim(),
      rating: typeof p.rating === 'number' && Number.isFinite(p.rating) ? Math.round(p.rating) : 1200,
      score: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      buchholz: 0,
      opponents: [],
      hadBye: false,
    }))
    .filter((p) => p.name.length > 0);

  const recommendedRounds =
    cleanPlayers.length <= 4 ? 3 : cleanPlayers.length <= 8 ? 4 : 5;
  const totalRounds = Math.max(
    1,
    Math.min(
      Math.max(1, cleanPlayers.length - 1),
      requestedRounds ?? recommendedRounds,
    ),
  );

  return {
    title: title.trim() || 'Club Swiss Event',
    totalRounds,
    currentRound: 0,
    players: cleanPlayers,
    pairings: [],
    status: 'setup',
  };
}

export function recomputeSwissStandings(state: SwissTournamentState): SwissPlayer[] {
  const map = new Map<string, SwissPlayer>();
  for (const p of state.players) {
    map.set(p.id, {
      ...p,
      score: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      buchholz: 0,
      opponents: [],
      hadBye: false,
    });
  }

  for (const match of state.pairings) {
    const white = map.get(match.whiteId);
    if (!white) continue;
    if (match.blackId === null) {
      white.hadBye = true;
      white.score += 1;
      white.wins += 1;
      continue;
    }
    const black = map.get(match.blackId);
    if (!black) continue;
    white.opponents.push(black.id);
    black.opponents.push(white.id);
    if (match.result === '1-0') {
      white.score += 1;
      white.wins += 1;
      black.losses += 1;
    } else if (match.result === '0-1') {
      black.score += 1;
      black.wins += 1;
      white.losses += 1;
    } else if (match.result === '1/2-1/2') {
      white.score += 0.5;
      black.score += 0.5;
      white.draws += 1;
      black.draws += 1;
    }
  }

  for (const p of map.values()) {
    p.buchholz = p.opponents.reduce((sum, oppId) => sum + (map.get(oppId)?.score ?? 0), 0);
  }

  return Array.from(map.values()).sort(
    (a, b) =>
      b.score - a.score ||
      b.buchholz - a.buchholz ||
      b.rating - a.rating ||
      a.name.localeCompare(b.name),
  );
}

export function generateNextSwissRound(state: SwissTournamentState): SwissTournamentState {
  if (state.players.length < 3) return state;
  if (state.currentRound >= state.totalRounds) {
    return { ...state, status: 'completed' };
  }

  const nextRound = state.currentRound + 1;
  const sorted = recomputeSwissStandings(state);
  const unassigned = [...sorted];
  const newPairings: SwissPairing[] = [];
  let board = 1;

  // Handle bye for odd player count: pick lowest-scoring player who hasn't had a bye
  if (unassigned.length % 2 === 1) {
    let byeIdx = unassigned.length - 1;
    for (let i = unassigned.length - 1; i >= 0; i -= 1) {
      if (!unassigned[i].hadBye) {
        byeIdx = i;
        break;
      }
    }
    const [byePlayer] = unassigned.splice(byeIdx, 1);
    newPairings.push({
      id: `r${nextRound}-bye-${byePlayer.id}`,
      round: nextRound,
      board: 0,
      whiteId: byePlayer.id,
      blackId: null,
      result: '1-0',
    });
  }

  while (unassigned.length >= 2) {
    const first = unassigned.shift()!;
    let oppIdx = unassigned.findIndex((cand) => !first.opponents.includes(cand.id));
    if (oppIdx === -1) oppIdx = 0;
    const [second] = unassigned.splice(oppIdx, 1);
    const swapColors = nextRound % 2 === 0;
    newPairings.push({
      id: `r${nextRound}-b${board}`,
      round: nextRound,
      board,
      whiteId: swapColors ? second.id : first.id,
      blackId: swapColors ? first.id : second.id,
      result: 'pending',
    });
    board += 1;
  }

  const merged: SwissTournamentState = {
    ...state,
    currentRound: nextRound,
    pairings: [...state.pairings, ...newPairings],
    status: 'active',
  };
  return { ...merged, players: recomputeSwissStandings(merged) };
}

export function setSwissMatchResult(
  state: SwissTournamentState,
  pairingId: string,
  result: SwissMatchResult,
): SwissTournamentState {
  const pairings = state.pairings.map((p) => (p.id === pairingId ? { ...p, result } : p));
  const updated: SwissTournamentState = { ...state, pairings };
  const players = recomputeSwissStandings(updated);
  const currentRoundMatches = pairings.filter((p) => p.round === updated.currentRound);
  const roundDone = currentRoundMatches.every((p) => p.result !== 'pending');
  const status =
    roundDone && updated.currentRound >= updated.totalRounds ? 'completed' : updated.status;
  return { ...updated, players, status };
}

export function isSwissRoundComplete(state: SwissTournamentState): boolean {
  if (state.currentRound === 0) return false;
  const roundMatches = state.pairings.filter((p) => p.round === state.currentRound);
  return roundMatches.length > 0 && roundMatches.every((p) => p.result !== 'pending');
}

export function formatSwissStandingsText(state: SwissTournamentState): string {
  const standings = recomputeSwissStandings(state);
  const lines = [
    `${state.title} — Round ${state.currentRound}/${state.totalRounds}`,
    ...standings.map(
      (p, i) => `${i + 1}. ${p.name} — ${p.score} pts (BH ${p.buchholz.toFixed(1)}, ${p.wins}W-${p.draws}D-${p.losses}L)`,
    ),
  ];
  return lines.join('\n');
}
