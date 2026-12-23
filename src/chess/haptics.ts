export type HapticEvent =
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'win'
  | 'loss'
  | 'wrong'
  | 'hint';

export const HAPTIC_PATTERNS: Readonly<Record<HapticEvent, number | number[]>> = {
  move: 10,
  capture: 22,
  check: [18, 30, 24],
  castle: [12, 24, 12],
  win: [20, 40, 30, 40, 45],
  loss: [50, 40, 40],
  wrong: [35, 35, 35],
  hint: 14,
};

let hapticsEnabledState = true;

export function setHapticsEnabled(enabled: boolean) {
  hapticsEnabledState = enabled;
}

export function isHapticsEnabled(): boolean {
  return hapticsEnabledState;
}

export function getHapticPattern(event: HapticEvent): number | number[] {
  return HAPTIC_PATTERNS[event];
}

export function triggerHaptic(
  event: HapticEvent,
  options?: {
    enabled?: boolean;
    vibrateFn?: ((pattern: number | number[]) => boolean) | null;
  },
): boolean {
  const enabled = options?.enabled ?? hapticsEnabledState;
  if (!enabled) return false;

  const vibrate =
    options && 'vibrateFn' in options
      ? options.vibrateFn
      : typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
        ? (pattern: number | number[]) => navigator.vibrate(pattern)
        : null;

  if (!vibrate) return false;

  try {
    return Boolean(vibrate(getHapticPattern(event)));
  } catch {
    return false;
  }
}
