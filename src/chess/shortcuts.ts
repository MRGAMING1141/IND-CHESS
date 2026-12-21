export type ShortcutActionId =
  | 'flipBoard'
  | 'undoMove'
  | 'redoMove'
  | 'requestHint'
  | 'toggleSound'
  | 'resignGame'
  | 'offerDraw'
  | 'newGame'
  | 'toggleFullscreen'
  | 'togglePause';

export type KeyboardShortcutsMap = Record<ShortcutActionId, string>;

export interface ShortcutActionMeta {
  id: ShortcutActionId;
  label: string;
  description: string;
  safeDanger?: boolean;
}

export const SHORTCUT_META: ShortcutActionMeta[] = [
  { id: 'flipBoard', label: 'Flip board', description: 'Switch White and Black perspective' },
  { id: 'undoMove', label: 'Undo move', description: 'Take back last move in offline play' },
  { id: 'redoMove', label: 'Redo move', description: 'Reapply an undone move' },
  { id: 'requestHint', label: 'Hint', description: 'Request an engine hint vs computer' },
  { id: 'toggleSound', label: 'Mute / Unmute', description: 'Toggle board audio effects' },
  { id: 'resignGame', label: 'Resign', description: 'Prompts before resigning the match', safeDanger: true },
  { id: 'offerDraw', label: 'Offer draw', description: 'Send a draw offer in online games' },
  { id: 'newGame', label: 'New game', description: 'Restart an offline match' },
  { id: 'toggleFullscreen', label: 'Fullscreen board', description: 'Open fullscreen pass-and-play view' },
  { id: 'togglePause', label: 'Pause / Resume', description: 'Toggle AI vs AI exhibition playback' },
];

export const DEFAULT_SHORTCUTS: KeyboardShortcutsMap = {
  flipBoard: 'f',
  undoMove: 'z',
  redoMove: 'y',
  requestHint: 'h',
  toggleSound: 'm',
  resignGame: 'Shift+R',
  offerDraw: 'Shift+D',
  newGame: 'Shift+N',
  toggleFullscreen: 'Shift+F',
  togglePause: 'Space',
};

export const SHORTCUT_ACTION_IDS: ShortcutActionId[] = SHORTCUT_META.map((m) => m.id);

const MODIFIER_KEYS = new Set(['shift', 'control', 'ctrl', 'alt', 'meta', 'os', 'command']);
const RESERVED_KEYS = new Set(['tab', 'escape', 'esc', 'capslock', 'numlock', 'scrolllock']);

const KEY_CODE_ALIASES: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Slash: '/',
  Backslash: '\\',
  Comma: ',',
  Period: '.',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};

function normalizeBaseKey(rawKey: string, code?: string): string | null {
  if (code) {
    if (KEY_CODE_ALIASES[code]) return KEY_CODE_ALIASES[code];
    if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (/^F([1-9]|1[0-2])$/.test(code)) return code.toUpperCase();
  }

  const trimmed = rawKey.trim();
  if (!trimmed) {
    return rawKey === ' ' ? 'Space' : null;
  }
  const lower = trimmed.toLowerCase();
  if (MODIFIER_KEYS.has(lower) || RESERVED_KEYS.has(lower)) return null;
  if (lower === 'space' || lower === 'spacebar') return 'Space';
  if (lower === 'arrowleft') return 'ArrowLeft';
  if (lower === 'arrowright') return 'ArrowRight';
  if (lower === 'arrowup') return 'ArrowUp';
  if (lower === 'arrowdown') return 'ArrowDown';
  if (lower === 'enter') return 'Enter';
  if (lower === 'backspace') return 'Backspace';
  if (lower === 'delete') return 'Delete';
  if (/^f([1-9]|1[0-2])$/i.test(trimmed)) return trimmed.toUpperCase();
  if (trimmed.length === 1) return trimmed.toLowerCase();
  return null;
}

function buildCanonical(mods: { ctrl: boolean; alt: boolean; shift: boolean }, baseKey: string): string {
  const parts: string[] = [];
  if (mods.ctrl) parts.push('Ctrl');
  if (mods.alt) parts.push('Alt');
  if (mods.shift) parts.push('Shift');
  const displayKey = baseKey.length === 1 && mods.shift ? baseKey.toUpperCase() : baseKey;
  parts.push(displayKey);
  return parts.join('+');
}

export function normalizeShortcutBinding(raw: string): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const tokens = trimmed.split('+').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return '';

  let ctrl = false;
  let alt = false;
  let shift = false;
  let keyToken: string | null = null;

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === 'ctrl' || lower === 'control') {
      ctrl = true;
    } else if (lower === 'alt' || lower === 'option') {
      alt = true;
    } else if (lower === 'shift') {
      shift = true;
    } else if (lower === 'meta' || lower === 'cmd' || lower === 'command' || lower === 'os') {
      // Disallow Meta/Cmd bindings to avoid hijacking OS shortcuts
      return '';
    } else if (keyToken === null) {
      keyToken = token;
    } else {
      return '';
    }
  }

  if (!keyToken) return '';
  const baseKey = normalizeBaseKey(keyToken);
  if (!baseKey) return '';
  return buildCanonical({ ctrl, alt, shift }, baseKey);
}

export function sanitizeShortcuts(input: unknown): KeyboardShortcutsMap {
  const result: KeyboardShortcutsMap = { ...DEFAULT_SHORTCUTS };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return result;
  }
  const record = input as Record<string, unknown>;
  for (const id of SHORTCUT_ACTION_IDS) {
    if (!Object.prototype.hasOwnProperty.call(record, id)) continue;
    const raw = record[id];
    if (typeof raw !== 'string') continue;
    if (raw.trim() === '') {
      result[id] = '';
      continue;
    }
    const normalized = normalizeShortcutBinding(raw);
    if (normalized) {
      result[id] = normalized;
    }
  }
  return result;
}

export interface ShortcutKeyEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
  repeat?: boolean;
  target?: unknown;
}

export function eventToShortcutBinding(event: ShortcutKeyEventLike): string | null {
  if (event.metaKey) return null;
  const baseKey = normalizeBaseKey(event.key, event.code);
  if (!baseKey) return null;
  return buildCanonical(
    {
      ctrl: Boolean(event.ctrlKey),
      alt: Boolean(event.altKey),
      shift: Boolean(event.shiftKey),
    },
    baseKey,
  );
}

export function matchesShortcut(event: ShortcutKeyEventLike, binding: string): boolean {
  const normalized = normalizeShortcutBinding(binding);
  if (!normalized) return false;
  const actual = eventToShortcutBinding(event);
  if (!actual) return false;
  return actual.toLowerCase() === normalized.toLowerCase();
}

export function findShortcutConflict(
  map: KeyboardShortcutsMap,
  actionId: ShortcutActionId,
  binding: string,
): ShortcutActionId | null {
  const normalized = normalizeShortcutBinding(binding);
  if (!normalized) return null;
  const target = normalized.toLowerCase();
  for (const id of SHORTCUT_ACTION_IDS) {
    if (id === actionId) continue;
    const existing = normalizeShortcutBinding(map[id]);
    if (existing && existing.toLowerCase() === target) {
      return id;
    }
  }
  return null;
}

export function formatShortcutLabel(binding: string): string {
  const normalized = normalizeShortcutBinding(binding);
  if (!normalized) return 'Unbound';
  return normalized
    .split('+')
    .map((part) => {
      if (part === 'ArrowLeft') return '←';
      if (part === 'ArrowRight') return '→';
      if (part === 'ArrowUp') return '↑';
      if (part === 'ArrowDown') return '↓';
      if (part.length === 1) return part.toUpperCase();
      return part;
    })
    .join(' + ');
}

export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean; getAttribute?: (name: string) => string | null };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.getAttribute === 'function' && el.getAttribute('role') === 'textbox') return true;
  return false;
}

export function resolvePlayShortcutAction(
  event: ShortcutKeyEventLike,
  map: KeyboardShortcutsMap,
  enabled: boolean,
): ShortcutActionId | null {
  if (!enabled || event.repeat || event.metaKey) return null;
  if (isEditableTarget(event.target)) return null;
  const actual = eventToShortcutBinding(event);
  if (!actual) return null;
  const lowerActual = actual.toLowerCase();
  for (const id of SHORTCUT_ACTION_IDS) {
    const binding = normalizeShortcutBinding(map[id]);
    if (binding && binding.toLowerCase() === lowerActual) {
      return id;
    }
  }
  return null;
}
