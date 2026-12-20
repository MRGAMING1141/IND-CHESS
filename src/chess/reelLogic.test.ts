import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLiveReelFeedbackForMove,
  classifyReelMoveEvent,
  findBestAttackArrowForSelectedSquare,
  getReelSpeedTiming,
  isReelModeActiveForContext,
  shouldDisableReelAnimations,
} from './reelLogic';

test('Reel Mode auto defaults OFF for online_rated and computer, ON for puzzles/lessons/analysis', () => {
  assert.equal(isReelModeActiveForContext('auto', 'online_rated'), false);
  assert.equal(isReelModeActiveForContext('auto', 'computer'), false);
  assert.equal(isReelModeActiveForContext('auto', 'puzzles'), true);
  assert.equal(isReelModeActiveForContext('auto', 'lessons'), true);
  assert.equal(isReelModeActiveForContext('auto', 'analysis'), true);
  assert.equal(isReelModeActiveForContext('on', 'online_rated'), true);
  assert.equal(isReelModeActiveForContext('off', 'puzzles'), false);
});

test('Reel Mode disables on reduced motion or low-end phone', () => {
  assert.equal(
    shouldDisableReelAnimations({
      pref: 'on',
      context: 'puzzles',
      prefersReducedMotion: true,
    }),
    true,
  );
  assert.equal(
    shouldDisableReelAnimations({
      pref: 'on',
      context: 'puzzles',
      hardwareConcurrency: 2,
    }),
    true,
  );
  assert.equal(
    shouldDisableReelAnimations({
      pref: 'auto',
      context: 'puzzles',
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
    }),
    false,
  );
});

test('Reel Mode timings keep regular animations <300ms and checkmate at 800ms', () => {
  for (const speed of ['fast', 'cinematic'] as const) {
    const t = getReelSpeedTiming(speed);
    assert.ok(t.moveMs < 300);
    assert.ok(t.capturePopMs < 300);
    assert.ok(t.checkShakeMs < 300);
    assert.equal(t.checkmateMs, 800);
  }
});

test('Reel Mode classifies meme pop texts, live move pops, and finds SVG AttackArrow for puzzle selection', () => {
  assert.deepEqual(
    classifyReelMoveEvent({ san: 'Nxf7+', pieceMoved: 'n', isSacrifice: true, isCheck: true }),
    { text: 'Knight Sac!', badge: '!!' },
  );
  assert.deepEqual(
    classifyReelMoveEvent({ san: 'Qh7#', isCheckmate: true, classification: 'best' }),
    { text: 'CHECKMATE #', badge: '!!' },
  );
  assert.deepEqual(
    classifyReelMoveEvent({ san: 'Nf3', pieceMoved: 'n', classification: 'best' }),
    { text: null, badge: '★' },
  );
  assert.deepEqual(
    classifyReelMoveEvent({ san: 'Nd5', pieceMoved: 'n', classification: 'tricky' }),
    { text: 'Tricky!', badge: '!!' },
  );

  const liveQueen = buildLiveReelFeedbackForMove({
    san: 'Qxd5',
    to: 'd5',
    pieceMoved: 'q',
    capturedPiece: 'q',
    moveKey: 'm1',
  });
  assert.equal(liveQueen.moveBadge?.badge, '!!');
  assert.equal(liveQueen.textPop?.text, 'Free Queen!');

  const liveQuiet = buildLiveReelFeedbackForMove({
    san: 'e4',
    to: 'e4',
    pieceMoved: 'p',
    moveKey: 'm2',
  });
  assert.equal(liveQuiet.moveBadge, null);
  assert.equal(liveQuiet.textPop, null);

  // Mate in 1 Scholar's mate square test
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
  const arrow = findBestAttackArrowForSelectedSquare(fen, 'h5', 'h5f7');
  assert.deepEqual(arrow, { from: 'h5', to: 'f7' });
});
