export type TicketType = 'BANNED_APPEAL' | 'BUG_REPORT' | 'COLLAB' | 'DONATION';

export type TicketStatus = 'open' | 'in_review' | 'resolved' | 'rejected';

export type TicketPriority = 'high' | 'normal';

export type EconomyCurrencyType = 'coins' | 'gems';
export type EconomyActionType = 'add' | 'remove';
export type EconomyReason =
  | 'Reward'
  | 'Refund'
  | 'Event Prize'
  | 'Collab Payment'
  | 'Correction'
  | 'Other';

export type UserAccountStatus = 'active' | 'suspended' | 'banned';

export type ModerationActionType =
  | 'ban'
  | 'suspend'
  | 'extend_suspend'
  | 'unban'
  | 'unsuspend';

export interface EconomyLog {
  id: string;
  adminId: string;
  adminName: string;
  targetUid: string;
  targetUsername?: string;
  type: EconomyCurrencyType;
  action: EconomyActionType;
  amount: number;
  reason: string;
  oldBalance: number;
  newBalance: number;
  createdAt: unknown;
}

export interface ModerationLog {
  id: string;
  adminId: string;
  adminName?: string;
  targetUid: string;
  targetUsername?: string;
  action: ModerationActionType;
  reason: string;
  previousStatus: UserAccountStatus;
  newStatus: UserAccountStatus;
  statusUntil?: unknown;
  createdAt: unknown;
}

export interface TicketMetadata {
  deviceInfo?: string;
  screenshotUrl?: string;
  channelLink?: string;
  followers?: number;
  paymentMethod?: 'UPI' | 'Card' | 'Other';
  transactionId?: string;
  amount?: string;
  linkedByAdmin?: string;
}

export interface Ticket {
  id: string;
  userId: string | null;
  username: string;
  email: string;
  emailHash?: string;
  type: TicketType;
  title: string;
  description: string;
  gameId?: string;
  metadata?: TicketMetadata;
  status: TicketStatus;
  priority: TicketPriority;
  createdAt: unknown;
  updatedAt: unknown;
  adminReply?: string;
  resolvedBy?: string | null;
}

export interface TicketReply {
  id: string;
  senderUid: string;
  senderName: string;
  senderRole: 'user' | 'admin';
  message: string;
  createdAt: unknown;
}

export interface AppealLock {
  id: string;
  actorKey: string;
  ticketId: string;
  lastAppealAt: unknown;
  createdAt: unknown;
}
