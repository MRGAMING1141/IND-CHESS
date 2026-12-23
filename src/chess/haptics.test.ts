import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getHapticPattern,
  setHapticsEnabled,
  triggerHaptic,
} from './haptics.ts';

test('triggerHaptic dispatches pattern when enabled and respects disabled state', () => {
  const calls: Array<number | number[]> = [];
  const fakeVibrate = (pattern: number | number[]) => {
    calls.push(pattern);
    return true;
  };

  assert.equal(triggerHaptic('move', { enabled: true, vibrateFn: fakeVibrate }), true);
  assert.equal(triggerHaptic('check', { enabled: true, vibrateFn: fakeVibrate }), true);
  assert.deepEqual(calls, [getHapticPattern('move'), getHapticPattern('check')]);

  assert.equal(triggerHaptic('capture', { enabled: false, vibrateFn: fakeVibrate }), false);
  assert.equal(calls.length, 2);

  setHapticsEnabled(false);
  assert.equal(triggerHaptic('win', { vibrateFn: fakeVibrate }), false);
  setHapticsEnabled(true);
});

test('triggerHaptic handles missing or throwing vibrate gracefully', () => {
  assert.equal(triggerHaptic('move', { enabled: true, vibrateFn: null }), false);
  assert.equal(
    triggerHaptic('wrong', {
      enabled: true,
      vibrateFn: () => {
        throw new Error('blocked');
      },
    }),
    false,
  );
});
