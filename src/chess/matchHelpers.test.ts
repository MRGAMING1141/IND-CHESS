import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTakebackPlies,
  generateBotChatReply,
  getMatchmakingSearchBandLabel,
  pickBestMatchmakingCandidate,
} from './matchHelpers';

test('computeTakebackPlies undoes both player and AI moves (2 plies) when it is player turn', () => {
  // White played e4, Black AI played e5 -> now White's turn with 2 plies
  assert.equal(
    computeTakebackPlies({ mode: 'ai', moveCount: 2, currentTurn: 'w', humanColor: 'w' }),
    2,
  );
  // White AI played e4, Black human played e5, White AI played Nf3 -> Black's turn with 3 plies
  assert.equal(
    computeTakebackPlies({ mode: 'ai', moveCount: 3, currentTurn: 'b', humanColor: 'b' }),
    2,
  );
});

test('computeTakebackPlies undoes 1 ply when AI is currently thinking on its turn', () => {
  // White human just played e4 -> Black AI turn, 1 ply
  assert.equal(
    computeTakebackPlies({ mode: 'ai', moveCount: 1, currentTurn: 'b', humanColor: 'w' }),
    1,
  );
});

test('computeTakebackPlies does not undo AI opening move before Black human moves', () => {
  // White AI played e4 -> Black human turn, only 1 ply on board
  assert.equal(
    computeTakebackPlies({ mode: 'ai', moveCount: 1, currentTurn: 'b', humanColor: 'b' }),
    0,
  );
});

test('computeTakebackPlies handles local and online modes properly', () => {
  assert.equal(
    computeTakebackPlies({ mode: 'local', moveCount: 4, currentTurn: 'w', humanColor: 'w' }),
    1,
  );
  assert.equal(
    computeTakebackPlies({ mode: 'online', moveCount: 4, currentTurn: 'w', humanColor: 'w' }),
    0,
  );
  assert.equal(
    computeTakebackPlies({ mode: 'ai_vs_ai', moveCount: 4, currentTurn: 'w', humanColor: 'w' }),
    0,
  );
});

test('pickBestMatchmakingCandidate chooses closest ELO opponent first', () => {
  const picked = pickBestMatchmakingCandidate(
    [
      { id: 't1', uid: 'u1', rating: 1400, createdAtMs: 100 },
      { id: 't2', uid: 'u2', rating: 460, createdAtMs: 200 },
      { id: 't3', uid: 'u3', rating: 820, createdAtMs: 150 },
    ],
    420,
  );
  assert.equal(picked?.id, 't2');
});

test('pickBestMatchmakingCandidate breaks ELO ties by longest waiting', () => {
  const picked = pickBestMatchmakingCandidate(
    [
      { id: 'newer', uid: 'u1', rating: 500, createdAtMs: 2000 },
      { id: 'older', uid: 'u2', rating: 500, createdAtMs: 1000 },
    ],
    500,
  );
  assert.equal(picked?.id, 'older');
});

test('getMatchmakingSearchBandLabel widens over time and bot chat responds cleanly', () => {
  assert.match(getMatchmakingSearchBandLabel(3), /±250/);
  assert.match(getMatchmakingSearchBandLabel(15), /±500/);
  assert.match(getMatchmakingSearchBandLabel(30), /any available/i);
  assert.match(generateBotChatReply('glhf', 400, 0, 'w'), /Good luck/i);
  assert.match(generateBotChatReply('take back?', 400, 0, 'w'), /Take Back/i);
});
