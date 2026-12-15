import type { GameMode, PieceColor } from './types';

export interface TakebackQuery {
  mode: GameMode;
  moveCount: number;
  currentTurn: PieceColor;
  humanColor: PieceColor;
}

/**
 * Determines how many plies to undo on a Take Back request.
 * - In AI mode: undoes BOTH the AI's reply and the player's last move (2 plies)
 *   when it is currently the player's turn, or 1 ply if the player just moved
 *   and the AI has not replied yet. Prevents undoing the AI's opening move when
 *   the player plays Black and has not moved yet.
 * - In Local 2-player mode: undoes 1 ply.
 * - In Online / Friend / AI vs AI: returns 0 (disabled).
 */
export function computeTakebackPlies(q: TakebackQuery): number {
  if (q.moveCount <= 0) return 0;
  if (q.mode === 'online' || q.mode === 'friend' || q.mode === 'ai_vs_ai') {
    return 0;
  }
  if (q.mode === 'local') {
    return 1;
  }
  // mode === 'ai' (or custom vs ai)
  if (q.currentTurn === q.humanColor) {
    // Player's turn: AI already replied to player's previous move -> undo both
    return q.moveCount >= 2 ? 2 : 0;
  }
  // AI's turn (player just moved, AI is thinking or about to move) -> undo player's move
  return 1;
}

export interface MatchCandidate {
  id: string;
  uid: string;
  rating: number;
  createdAtMs?: number;
}

/**
 * Picks the closest-ELO eligible matchmaking candidate so players get balanced
 * matches first while never stranding a small queue.
 */
export function pickBestMatchmakingCandidate<T extends MatchCandidate>(
  candidates: T[],
  myRating: number,
): T | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => {
    const diffA = Math.abs((a.rating ?? 400) - myRating);
    const diffB = Math.abs((b.rating ?? 400) - myRating);
    if (diffA !== diffB) return diffA - diffB;
    return (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0);
  });
  return sorted[0] ?? null;
}

/**
 * Returns the live ELO search range label shown while waiting in matchmaking.
 */
export function getMatchmakingSearchBandLabel(elapsedSec: number): string {
  if (elapsedSec < 10) return 'Matching within ±250 ELO';
  if (elapsedSec < 25) return 'Expanding search to ±500 ELO';
  return 'Matching with any available player';
}

/**
 * Generates a concise, friendly chess-club reply from the AI opponent in offline Match Chat.
 */
export function generateBotChatReply(
  rawMessage: string,
  botElo: number,
  evalCpWhite: number,
  humanColor: PieceColor,
): string {
  const lower = rawMessage.trim().toLowerCase();
  if (/\b(gl|glhf|good luck|hi|hello|hey)\b/.test(lower)) {
    return `Good luck! Playing at ${botElo} ELO — have a great match.`;
  }
  if (/\b(gg|good game|well played|wp)\b/.test(lower)) {
    return 'Good game! Hit New Game anytime for a rematch.';
  }
  if (/\b(undo|takeback|take back)\b/.test(lower)) {
    return 'You can tap Take Back below the move list to undo your move and mine.';
  }
  if (/\b(hint|help|tip)\b/.test(lower)) {
    return 'Tap the Hint button anytime if you want an engine suggestion.';
  }
  const humanAdvantageCp = humanColor === 'w' ? evalCpWhite : -evalCpWhite;
  if (humanAdvantageCp >= 220) {
    return 'Sharp play — you have a strong advantage here!';
  }
  if (humanAdvantageCp <= -220) {
    return 'Watch your king safety and loose pieces — still plenty of chess left.';
  }
  return 'Balanced position! Control the center and develop your pieces.';
}
