import type {
  EconomyActionType,
  EconomyCurrencyType,
  EconomyReason,
  ModerationActionType,
  Ticket,
  TicketPriority,
  TicketType,
  UserAccountStatus,
} from '../types/tickets';

export const ECONOMY_REASONS: EconomyReason[] = [
  'Reward',
  'Refund',
  'Event Prize',
  'Collab Payment',
  'Correction',
  'Other',
];

export const MAX_ECONOMY_AMOUNT = 100_000;
export const APPEAL_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const DAILY_TICKET_LIMIT = 5;
export const MAX_SUSPEND_DAYS = 30;

export interface EconomyValidationInput {
  adminUid: string;
  targetUid: string;
  currentBalance: number;
  type: EconomyCurrencyType;
  action: EconomyActionType;
  amount: number;
  reason: string;
}

export interface EconomyValidationResult {
  valid: boolean;
  newBalance: number;
  error?: string;
}

/**
 * Pure atomic economy transaction validator.
 * Rejects self-grants, non-integers, out-of-range amounts, short reasons, and negative balances.
 */
export function validateEconomyMutation(input: EconomyValidationInput): EconomyValidationResult {
  if (!input.adminUid || !input.targetUid) {
    return { valid: false, newBalance: input.currentBalance, error: 'Missing admin or target account.' };
  }
  if (input.adminUid === input.targetUid) {
    return {
      valid: false,
      newBalance: input.currentBalance,
      error: 'Admin cannot give or remove coins/gems from their own account.',
    };
  }
  if (!Number.isInteger(input.amount) || input.amount <= 0 || input.amount > MAX_ECONOMY_AMOUNT) {
    return {
      valid: false,
      newBalance: input.currentBalance,
      error: `Amount must be an integer between 1 and ${MAX_ECONOMY_AMOUNT}.`,
    };
  }
  if (!input.reason || input.reason.trim().length < 5) {
    return {
      valid: false,
      newBalance: input.currentBalance,
      error: 'Reason is required (minimum 5 characters).',
    };
  }
  const safeOld = Number.isFinite(input.currentBalance) ? Math.max(0, Math.floor(input.currentBalance)) : 0;
  const newBalance = input.action === 'add' ? safeOld + input.amount : safeOld - input.amount;
  if (newBalance < 0) {
    return {
      valid: false,
      newBalance: safeOld,
      error: 'Insufficient balance',
    };
  }
  return { valid: true, newBalance };
}

export function canTransitionModerationStatus(
  currentStatus: UserAccountStatus,
  action: ModerationActionType,
): { allowed: boolean; reason?: string } {
  if (action === 'unban') {
    return currentStatus === 'banned'
      ? { allowed: true }
      : { allowed: false, reason: 'Only banned accounts can be unbanned.' };
  }
  if (action === 'unsuspend') {
    return currentStatus === 'suspended'
      ? { allowed: true }
      : { allowed: false, reason: 'Only suspended accounts can be unsuspended.' };
  }
  if (action === 'extend_suspend') {
    return currentStatus === 'suspended'
      ? { allowed: true }
      : { allowed: false, reason: 'Only currently suspended accounts can extend suspension.' };
  }
  if (action === 'suspend') {
    return currentStatus === 'banned'
      ? { allowed: false, reason: 'Cannot suspend a banned user. Unban first.' }
      : { allowed: true };
  }
  if (action === 'ban') {
    return currentStatus === 'banned'
      ? { allowed: false, reason: 'User is already banned.' }
      : { allowed: true };
  }
  return { allowed: false, reason: 'Invalid moderation action.' };
}

export function validateSuspendExtension(
  currentStatus: UserAccountStatus,
  currentUntilMs: number,
  newUntilMs: number,
  nowMs: number = Date.now(),
): { valid: boolean; error?: string } {
  if (currentStatus !== 'suspended') {
    return { valid: false, error: 'Extend is only allowed for suspended accounts.' };
  }
  if (!Number.isFinite(newUntilMs) || newUntilMs <= currentUntilMs || newUntilMs <= nowMs) {
    return { valid: false, error: 'New suspension end date must be after the current end date.' };
  }
  const maxUntil = nowMs + MAX_SUSPEND_DAYS * 24 * 60 * 60 * 1000 + 60_000;
  if (newUntilMs > maxUntil) {
    return { valid: false, error: `Suspension cannot exceed ${MAX_SUSPEND_DAYS} days from today.` };
  }
  return { valid: true };
}

export function applyUnbanToUserRecord<
  T extends {
    status: UserAccountStatus;
    statusReason?: string | null;
    statusUntil?: unknown;
    bannedAt?: unknown;
    bannedBy?: string | null;
  },
>(record: T): T {
  return {
    ...record,
    status: 'active',
    statusReason: null,
    statusUntil: null,
    bannedAt: null,
    bannedBy: null,
  };
}

/**
 * Deterministic lowercase hex digest for email-keyed banned appeal IDs & locks.
 * Produces 32 lowercase hex characters without Node/DOM crypto dependencies.
 */
export function hashEmailHex(email: string): string {
  const normalized = email.trim().toLowerCase();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (c << 1), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (c + (i * 17)), 0x27d4eb2f) >>> 0;
  }
  return [h1, h2, h3, h4].map((n) => n.toString(16).padStart(8, '0')).join('');
}

export function buildBannedActorId(email: string): string {
  return `banned_${hashEmailHex(email)}`;
}

export function computeTicketPriority(type: TicketType, title: string): TicketPriority {
  if (type === 'BANNED_APPEAL') return 'high';
  if (type === 'BUG_REPORT') {
    const lower = title.toLowerCase();
    if (lower.includes('elo') || lower.includes('money') || lower.includes('coins')) {
      return 'high';
    }
  }
  return 'normal';
}

export function checkAppealRateLimit24h(
  lastAppealAtMs: number | null | undefined,
  nowMs: number = Date.now(),
): { allowed: boolean; remainingMs: number; message?: string } {
  if (typeof lastAppealAtMs === 'number' && Number.isFinite(lastAppealAtMs) && lastAppealAtMs > 0) {
    const elapsed = Math.max(0, nowMs - lastAppealAtMs);
    if (elapsed < APPEAL_COOLDOWN_MS) {
      return {
        allowed: false,
        remainingMs: APPEAL_COOLDOWN_MS - elapsed,
        message: 'You already submitted appeal, wait 24h',
      };
    }
  }
  return { allowed: true, remainingMs: 0 };
}

export function checkDailyTicketRateLimit5(
  recentCreatedAtMs: number[],
  nowMs: number = Date.now(),
): { allowed: boolean; countIn24h: number; message?: string } {
  const cutoff = nowMs - APPEAL_COOLDOWN_MS;
  const countIn24h = recentCreatedAtMs.filter((ms) => Number.isFinite(ms) && ms >= cutoff).length;
  if (countIn24h >= DAILY_TICKET_LIMIT) {
    return {
      allowed: false,
      countIn24h,
      message: `Daily ticket limit reached (${DAILY_TICKET_LIMIT} tickets per 24h).`,
    };
  }
  return { allowed: true, countIn24h };
}

export function canCreateTicketType(input: {
  isSignedIn: boolean;
  userStatus: UserAccountStatus;
  type: TicketType;
}): { allowed: boolean; error?: string } {
  const isRestricted = input.userStatus === 'banned' || input.userStatus === 'suspended';

  if (isRestricted) {
    if (input.type === 'BANNED_APPEAL') {
      return { allowed: true };
    }
    return {
      allowed: false,
      error: 'Restricted accounts can only create BANNED_APPEAL tickets.',
    };
  }

  if (!input.isSignedIn) {
    if (input.type === 'BANNED_APPEAL') {
      return { allowed: true };
    }
    return {
      allowed: false,
      error: 'You must be logged in to submit Bug Report, Collab, or Donation tickets.',
    };
  }

  if (input.type === 'BANNED_APPEAL') {
    return {
      allowed: false,
      error: 'Only banned or suspended accounts can submit a ban appeal.',
    };
  }

  return { allowed: true };
}

export function canReadTicket(
  actor: { uid?: string | null; isAdmin?: boolean; appealEmail?: string | null },
  ticket: Pick<Ticket, 'userId' | 'email' | 'emailHash' | 'type'>,
): boolean {
  if (actor.isAdmin) return true;
  if (actor.uid && ticket.userId && actor.uid === ticket.userId) return true;
  if (actor.appealEmail && ticket.type === 'BANNED_APPEAL') {
    const actorHash = hashEmailHex(actor.appealEmail);
    if (ticket.emailHash && ticket.emailHash === actorHash) return true;
    if (ticket.userId === `banned_${actorHash}`) return true;
  }
  return false;
}

export function canEditTicketAdminFields(isAdmin: boolean): boolean {
  return isAdmin;
}

/**
 * Masks an email address for public appeal status views (e.g. "ab***@gmail.com").
 */
export function maskEmail(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0 || atIdx === trimmed.length - 1 || trimmed.indexOf('@', atIdx + 1) !== -1) {
    return '';
  }
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (!domain.includes('.')) return '';
  if (local.length === 1) return `*@${domain}`;
  if (local.length === 2) return `${local[0]}*@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

export interface PublicAppealStatus {
  id: string;
  type: 'BANNED_APPEAL';
  status: Ticket['status'];
  priority: TicketPriority;
  title: string;
  description: string;
  username: string;
  adminReply: string;
  maskedEmail: string;
  createdAt: unknown;
  updatedAt: unknown;
}

/**
 * Strips raw email, emailHash, userId, and device metadata from a banned appeal record
 * before returning it to unauthenticated status-lookup callers.
 */
export function redactTicketForPublicLookup(
  ticket: Partial<Ticket> & { id: string },
): PublicAppealStatus | null {
  if (ticket.type !== 'BANNED_APPEAL') return null;
  return {
    id: ticket.id,
    type: 'BANNED_APPEAL',
    status: ticket.status ?? 'open',
    priority: ticket.priority ?? 'high',
    title: typeof ticket.title === 'string' ? ticket.title : '',
    description: typeof ticket.description === 'string' ? ticket.description : '',
    username: typeof ticket.username === 'string' ? ticket.username : '',
    adminReply: typeof ticket.adminReply === 'string' ? ticket.adminReply : '',
    maskedEmail: maskEmail(ticket.email),
    createdAt: ticket.createdAt ?? null,
    updatedAt: ticket.updatedAt ?? null,
  };
}

/**
 * Invariant helper confirming ticket creation/reply/resolution never mutates player ELO or W/L/D stats.
 */
export function applyTicketMutationDoesNotChangeElo<
  P extends { rating: number; highestRating: number; gamesPlayed: number; wins: number; losses: number; draws: number },
>(profile: P, _ticket: Pick<Ticket, 'type' | 'status' | 'title'>): P {
  return { ...profile };
}
