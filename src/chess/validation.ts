import { Chess } from 'chess.js';

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'mod',
  'moderator',
  'indchess',
  'ind_chess',
  'support',
  'staff',
  'official',
  'system',
  'root',
  'owner',
  'superadmin',
  'helpdesk',
  'security',
  'bot',
  'stockfish',
]);

const RESERVED_PREFIXES = ['admin_', 'mod_', 'official_', 'indchess_', 'staff_'];

export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'lasthope.mr@gmail.com',
  'ffonlypro@gmail.com',
] as const;

export const OFFICIAL_VERIFIED_EMAIL = 'ffonlypro@gmail.com';
export const OFFICIAL_HANDLE = 'IND_CHESS';
export const DEFAULT_STARTING_ELO = 400;
export const OFFICIAL_STARTING_ELO = 1200;

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const lower = email.trim().toLowerCase();
  return (BOOTSTRAPPED_ADMIN_EMAILS as readonly string[]).includes(lower);
}

export function canClaimOfficialHandle(email?: string | null): boolean {
  return isBootstrappedAdminEmail(email);
}

export function getStartingEloForEmail(email?: string | null): number {
  if (email && email.trim().toLowerCase() === OFFICIAL_VERIFIED_EMAIL) {
    return OFFICIAL_STARTING_ELO;
  }
  return DEFAULT_STARTING_ELO;
}

export interface UsernameValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function validateUsername(
  raw: string,
  options?: { allowOfficialHandle?: boolean },
): UsernameValidationResult {
  const trimmed = raw.trim();
  const normalized = trimmed.toLowerCase();

  if (trimmed.length < 3 || trimmed.length > 20) {
    return {
      valid: false,
      normalized,
      error: 'Username must be between 3 and 20 characters.',
    };
  }

  if (!USERNAME_REGEX.test(trimmed)) {
    return {
      valid: false,
      normalized,
      error: 'Use only letters, numbers, and underscores.',
    };
  }

  const isOfficialHandleAllowed =
    Boolean(options?.allowOfficialHandle) && normalized === 'ind_chess';

  if (
    !isOfficialHandleAllowed &&
    (RESERVED_USERNAMES.has(normalized) || RESERVED_PREFIXES.some((p) => normalized.startsWith(p)))
  ) {
    return {
      valid: false,
      normalized,
      error: 'This username is reserved to prevent impersonation.',
    };
  }

  return { valid: true, normalized };
}

export const USERNAME_COOLDOWN_DAYS = 14;

export function canChangeUsername(lastChangedMs: number, nowMs: number = Date.now()): {
  allowed: boolean;
  daysRemaining: number;
} {
  if (!Number.isFinite(lastChangedMs) || lastChangedMs <= 0) {
    return { allowed: true, daysRemaining: 0 };
  }
  const cooldownMs = USERNAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  const elapsed = nowMs - lastChangedMs;
  if (elapsed >= cooldownMs) {
    return { allowed: true, daysRemaining: 0 };
  }
  const daysRemaining = Math.ceil((cooldownMs - elapsed) / (24 * 60 * 60 * 1000));
  return { allowed: false, daysRemaining };
}

export function isUnlimitedTimeControl(raw: string): boolean {
  const clean = raw.replace(/\s+/g, '').toLowerCase();
  return clean === '∞' || clean === 'inf' || clean === 'infinity' || clean === 'unlimited' || clean === '0' || clean === '0+0';
}

export function parseTimeControl(raw: string): {
  label: string;
  initialSeconds: number;
  incrementSeconds: number;
  isUnlimited: boolean;
} {
  if (isUnlimitedTimeControl(raw)) {
    return { label: '∞', initialSeconds: 0, incrementSeconds: 0, isUnlimited: true };
  }
  const clean = raw.replace(/\s+/g, '');
  const parts = clean.split('+');
  const mins = Number(parts[0]);
  const inc = parts.length > 1 ? Number(parts[1]) : 0;

  if (!Number.isFinite(mins) || mins < 0.5 || mins > 120) {
    return { label: '10+0', initialSeconds: 600, incrementSeconds: 0, isUnlimited: false };
  }
  const safeInc = Number.isFinite(inc) ? Math.min(120, Math.max(0, Math.round(inc))) : 0;
  const initialSeconds = Math.min(7200, Math.max(30, Math.round(mins * 60)));
  return {
    label: `${mins}+${safeInc}`,
    initialSeconds,
    incrementSeconds: safeInc,
    isUnlimited: false,
  };
}

const BLOCKED_CHAT_PATTERNS = [
  /\b(kys|kill yourself)\b/i,
  /(https?:\/\/[^\s]+)/gi,
];

export function sanitizeChatMessage(raw: string): { valid: boolean; text: string; error?: string } {
  // Strip control characters and collapse excessive whitespace
  const stripped = raw.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
  if (!stripped) {
    return { valid: false, text: '', error: 'Message cannot be empty.' };
  }
  if (stripped.length > 280) {
    return { valid: false, text: stripped.slice(0, 280), error: 'Message cannot exceed 280 characters.' };
  }
  for (const pattern of BLOCKED_CHAT_PATTERNS) {
    if (pattern.test(stripped)) {
      return { valid: false, text: '', error: 'Links and abusive phrases are blocked in game chat.' };
    }
  }
  return { valid: true, text: stripped };
}

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]{16,59950}$/;

export function sanitizeAvatarUrl(avatar: string): string {
  const trimmed = avatar.trim();
  if (trimmed.startsWith('preset:')) {
    const allowed = new Set([
      'preset:knight',
      'preset:king',
      'preset:queen',
      'preset:rook',
      'preset:bishop',
      'preset:pawn',
    ]);
    return allowed.has(trimmed) ? trimmed : 'preset:knight';
  }
  if (trimmed.length <= 60000 && SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && trimmed.length <= 300) {
      return trimmed;
    }
  } catch {
    // Fall through to safe preset
  }
  return 'preset:knight';
}

export function validatePgnInput(pgn: string): {
  valid: boolean;
  moves: string[];
  fen: string;
  error?: string;
} {
  const trimmed = pgn.trim();
  if (!trimmed) {
    return { valid: false, moves: [], fen: '', error: 'Paste a PGN move list to import.' };
  }
  if (trimmed.length > 15000) {
    return { valid: false, moves: [], fen: '', error: 'PGN exceeds maximum allowed size (15 KB).' };
  }
  try {
    const chess = new Chess();
    chess.loadPgn(trimmed, { strict: false });
    const moves = chess.history();
    if (moves.length === 0) {
      return { valid: false, moves: [], fen: '', error: 'No valid chess moves found in PGN.' };
    }
    return { valid: true, moves, fen: chess.fen() };
  } catch {
    return { valid: false, moves: [], fen: '', error: 'Invalid PGN syntax or illegal move sequence.' };
  }
}

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function formatClock(ms: number, isUnlimited = false): string {
  if (isUnlimited) return '∞';
  const clamped = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.floor(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (clamped < 10000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:${seconds.toString().padStart(2, '0')}.${tenths}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
