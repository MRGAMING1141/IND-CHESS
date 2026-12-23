import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterPuzzlesByCriteria,
  getMissedAttemptCounts,
  getMissedPuzzleIds,
} from './puzzleReview';

test('getMissedPuzzleIds keeps puzzles whose latest attempt failed and clears re-solved ones', () => {
  const attempts = [
    { puzzleId: 'p1', solved: false, dateIso: '2026-12-20T10:00:00Z' },
    { puzzleId: 'p2', solved: false, dateIso: '2026-12-20T10:05:00Z' },
    { puzzleId: 'p2', solved: true, dateIso: '2026-12-20T10:08:00Z' },
    { puzzleId: 'p3', solved: true, dateIso: '2026-12-20T10:10:00Z' },
    { puzzleId: 'p1', solved: false, dateIso: '2026-12-20T10:12:00Z' },
  ];

  assert.deepEqual(getMissedPuzzleIds(attempts, ['p2', 'p3']), ['p1']);
  assert.deepEqual(getMissedAttemptCounts(attempts), { p1: 2, p2: 1 });
});

test('filterPuzzlesByCriteria filters by category, difficulty, and status including missed', () => {
  const puzzles = [
    { id: 'p1', category: 'Fork' as const, difficulty: 'Beginner' as const },
    { id: 'p2', category: 'Pin' as const, difficulty: 'Intermediate' as const },
    { id: 'p3', category: 'Fork' as const, difficulty: 'Master' as const },
    { id: 'daily', category: 'Endgame' as const, difficulty: 'Advanced' as const },
  ];

  const missedOnly = filterPuzzlesByCriteria(puzzles, {
    category: 'All',
    difficulty: 'All',
    status: 'missed',
    dailyPuzzleId: 'daily',
    solvedIds: ['p2'],
    missedIds: ['p1', 'p3'],
  });
  assert.deepEqual(
    missedOnly.map((p) => p.id),
    ['p1', 'p3'],
  );

  const solvedOnly = filterPuzzlesByCriteria(puzzles, {
    category: 'All',
    difficulty: 'All',
    status: 'solved',
    dailyPuzzleId: 'daily',
    solvedIds: ['p2'],
    missedIds: ['p1'],
    dailyCompletedToday: true,
  });
  assert.deepEqual(
    solvedOnly.map((p) => p.id),
    ['p2', 'daily'],
  );

  const forkUnsolved = filterPuzzlesByCriteria(puzzles, {
    category: 'Fork',
    difficulty: 'All',
    status: 'unsolved',
    dailyPuzzleId: 'daily',
    solvedIds: ['p1'],
    missedIds: [],
  });
  assert.deepEqual(
    forkUnsolved.map((p) => p.id),
    ['p3'],
  );
});
