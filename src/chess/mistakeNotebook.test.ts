import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addAnalyzedMistakesToNotebook,
  recordNotebookAttempt,
  removeNotebookEntry,
} from './mistakeNotebook';
import type { AnalyzedMove } from './types';

const sampleMoves: AnalyzedMove[] = [
  {
    ply: 1,
    moveNumber: 1,
    color: 'w',
    san: 'e4',
    uci: 'e2e4',
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    evalBeforeCp: 20,
    evalAfterCp: 20,
    bestMoveUci: 'e2e4',
    bestMoveSan: 'e4',
    cpLoss: 0,
    classification: 'best',
  },
  {
    ply: 6,
    moveNumber: 3,
    color: 'b',
    san: 'Nf6',
    uci: 'g8f6',
    fenBefore: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
    fenAfter: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    evalBeforeCp: 40,
    evalAfterCp: 99999,
    bestMoveUci: 'g7g6',
    bestMoveSan: 'g6',
    cpLoss: 1000,
    classification: 'blunder',
  },
];

test('mistake notebook deduplicates entries, tracks mastery attempts, and deletes cleanly', () => {
  const first = addAnalyzedMistakesToNotebook([], sampleMoves, 'Match vs Bot', 1000);
  assert.equal(first.addedCount, 1);
  assert.equal(first.next.length, 1);
  assert.equal(first.next[0].bestMoveSan, 'g6');
  assert.equal(first.next[0].mastered, false);

  const dup = addAnalyzedMistakesToNotebook(first.next, sampleMoves, 'Match vs Bot', 2000);
  assert.equal(dup.addedCount, 0);
  assert.equal(dup.next.length, 1);

  const tried = recordNotebookAttempt(first.next, first.next[0].id, false);
  assert.equal(tried[0].attempts, 1);
  assert.equal(tried[0].mastered, false);

  const mastered = recordNotebookAttempt(tried, first.next[0].id, true);
  assert.equal(mastered[0].attempts, 2);
  assert.equal(mastered[0].mastered, true);

  const removed = removeNotebookEntry(mastered, first.next[0].id);
  assert.equal(removed.length, 0);
});
