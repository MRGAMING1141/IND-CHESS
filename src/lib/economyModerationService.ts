import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  Timestamp,
  where,
  writeBatch,
  type DocumentSnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { UserPublicProfile } from '../chess/types';
import {
  applyUnbanToUserRecord,
  canTransitionModerationStatus,
  MAX_SUSPEND_DAYS,
  validateEconomyMutation,
  validateSuspendExtension,
} from '../chess/ticketsLogic';
import { toEpochMs } from '../chess/hardening';
import type {
  EconomyActionType,
  EconomyCurrencyType,
  EconomyLog,
  ModerationActionType,
  ModerationLog,
  UserAccountStatus,
} from '../types/tickets';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export async function adminAdjustUserEconomy(input: {
  adminUid: string;
  adminName: string;
  targetUid: string;
  type: EconomyCurrencyType;
  action: EconomyActionType;
  amount: number;
  reason: string;
}): Promise<{ oldBalance: number; newBalance: number; logId: string }> {
  const userRef = doc(db, 'users', input.targetUid);
  const privRef = doc(db, 'userPrivate', input.targetUid);
  const logId = makeId('econ');
  const globalLogRef = doc(db, 'economy_logs', logId);
  const userSubLogRef = doc(db, 'users', input.targetUid, 'economyLog', logId);

  try {
    return await runTransaction(db, async (tx) => {
      const [userSnap, privSnap] = await Promise.all([tx.get(userRef), tx.get(privRef)]);
      if (!userSnap.exists()) {
        throw new Error('Target user account not found.');
      }

      const userData = userSnap.data() as UserPublicProfile;
      const privData = privSnap.exists()
        ? (privSnap.data() as { walletCoins?: number; walletGems?: number; updatedAt?: unknown })
        : null;

      const privBalance =
        input.type === 'coins' ? privData?.walletCoins : privData?.walletGems;
      const pubBalance = input.type === 'coins' ? userData.coins : userData.gems;
      const privIsNewer =
        typeof privBalance === 'number' &&
        Number.isFinite(privBalance) &&
        toEpochMs(privData?.updatedAt) > toEpochMs(userData.lastEconomyUpdate);
      const oldBalance = privIsNewer
        ? Math.max(0, Math.floor(privBalance))
        : typeof pubBalance === 'number' && Number.isFinite(pubBalance)
          ? Math.max(0, Math.floor(pubBalance))
          : Math.max(0, Math.floor(privBalance ?? 0));

      const check = validateEconomyMutation({
        adminUid: input.adminUid,
        targetUid: input.targetUid,
        currentBalance: oldBalance,
        type: input.type,
        action: input.action,
        amount: input.amount,
        reason: input.reason,
      });

      if (!check.valid) {
        throw new Error(check.error || 'Invalid economy update.');
      }

      const now = serverTimestamp();
      const trimmedReason = input.reason.trim().slice(0, 200);
      const logPayload = {
        adminId: input.adminUid,
        adminName: (input.adminName || 'Admin').slice(0, 60),
        targetUid: input.targetUid,
        targetUsername: (userData.username || '').slice(0, 40),
        type: input.type,
        action: input.action,
        amount: input.amount,
        reason: trimmedReason,
        oldBalance,
        newBalance: check.newBalance,
        createdAt: now,
      };

      const userUpdate: Record<string, unknown> = {
        lastEconomyUpdate: now,
        updatedAt: now,
      };
      if (input.type === 'coins') {
        userUpdate.coins = check.newBalance;
      } else {
        userUpdate.gems = check.newBalance;
      }

      tx.update(userRef, userUpdate);
      if (privSnap.exists()) {
        tx.update(privRef, {
          ...(input.type === 'coins'
            ? { walletCoins: check.newBalance }
            : { walletGems: check.newBalance }),
          updatedAt: now,
        });
      }
      tx.set(globalLogRef, logPayload);
      tx.set(userSubLogRef, logPayload);

      return { oldBalance, newBalance: check.newBalance, logId };
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'Insufficient balance' ||
        error.message.includes('Admin cannot') ||
        error.message.includes('Amount must') ||
        error.message.includes('Reason') ||
        error.message.includes('not found'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `economy_logs/${logId}`);
  }
}

export async function adminAdjustBothEconomy(input: {
  adminUid: string;
  adminName: string;
  targetUid: string;
  action: EconomyActionType;
  coinsAmount: number;
  gemsAmount: number;
  reason: string;
}): Promise<{ oldCoins: number; newCoins: number; oldGems: number; newGems: number }> {
  const userRef = doc(db, 'users', input.targetUid);
  const privRef = doc(db, 'userPrivate', input.targetUid);
  const logIdCoins = makeId('econ');
  const logIdGems = makeId('econ');
  const globalLogRefCoins = doc(db, 'economy_logs', logIdCoins);
  const userSubLogRefCoins = doc(db, 'users', input.targetUid, 'economyLog', logIdCoins);
  const globalLogRefGems = doc(db, 'economy_logs', logIdGems);
  const userSubLogRefGems = doc(db, 'users', input.targetUid, 'economyLog', logIdGems);

  try {
    return await runTransaction(db, async (tx) => {
      const [userSnap, privSnap] = await Promise.all([tx.get(userRef), tx.get(privRef)]);
      if (!userSnap.exists()) {
        throw new Error('Target user account not found.');
      }
      const userData = userSnap.data() as UserPublicProfile;
      const privData = privSnap.exists()
        ? (privSnap.data() as { walletCoins?: number; walletGems?: number })
        : null;

      const oldCoins = Math.max(
        0,
        Math.floor(
          typeof userData.coins === 'number' && Number.isFinite(userData.coins)
            ? userData.coins
            : (privData?.walletCoins ?? 0)
        )
      );
      const oldGems = Math.max(
        0,
        Math.floor(
          typeof userData.gems === 'number' && Number.isFinite(userData.gems)
            ? userData.gems
            : (privData?.walletGems ?? 0)
        )
      );

      if (input.coinsAmount > 0) {
        const coinCheck = validateEconomyMutation({
          adminUid: input.adminUid,
          targetUid: input.targetUid,
          currentBalance: oldCoins,
          type: 'coins',
          action: input.action,
          amount: input.coinsAmount,
          reason: input.reason,
        });
        if (!coinCheck.valid) throw new Error(coinCheck.error || 'Invalid coin update.');
      }
      if (input.gemsAmount > 0) {
        const gemCheck = validateEconomyMutation({
          adminUid: input.adminUid,
          targetUid: input.targetUid,
          currentBalance: oldGems,
          type: 'gems',
          action: input.action,
          amount: input.gemsAmount,
          reason: input.reason,
        });
        if (!gemCheck.valid) throw new Error(gemCheck.error || 'Invalid gem update.');
      }

      const newCoins = input.coinsAmount > 0
        ? (input.action === 'add' ? oldCoins + input.coinsAmount : oldCoins - input.coinsAmount)
        : oldCoins;
      const newGems = input.gemsAmount > 0
        ? (input.action === 'add' ? oldGems + input.gemsAmount : oldGems - input.gemsAmount)
        : oldGems;

      const now = serverTimestamp();
      const trimmedReason = input.reason.trim().slice(0, 200);

      const userUpdate: Record<string, unknown> = {
        lastEconomyUpdate: now,
        updatedAt: now,
      };
      if (input.coinsAmount > 0) userUpdate.coins = newCoins;
      if (input.gemsAmount > 0) userUpdate.gems = newGems;

      tx.update(userRef, userUpdate);
      if (privSnap.exists()) {
        const privUpdate: Record<string, unknown> = { updatedAt: now };
        if (input.coinsAmount > 0) privUpdate.walletCoins = newCoins;
        if (input.gemsAmount > 0) privUpdate.walletGems = newGems;
        tx.update(privRef, privUpdate);
      }

      if (input.coinsAmount > 0) {
        const coinLogPayload = {
          adminId: input.adminUid,
          adminName: (input.adminName || 'Admin').slice(0, 60),
          targetUid: input.targetUid,
          targetUsername: (userData.username || '').slice(0, 40),
          type: 'coins' as const,
          action: input.action,
          amount: input.coinsAmount,
          reason: trimmedReason,
          oldBalance: oldCoins,
          newBalance: newCoins,
          createdAt: now,
        };
        tx.set(globalLogRefCoins, coinLogPayload);
        tx.set(userSubLogRefCoins, coinLogPayload);
      }

      if (input.gemsAmount > 0) {
        const gemLogPayload = {
          adminId: input.adminUid,
          adminName: (input.adminName || 'Admin').slice(0, 60),
          targetUid: input.targetUid,
          targetUsername: (userData.username || '').slice(0, 40),
          type: 'gems' as const,
          action: input.action,
          amount: input.gemsAmount,
          reason: trimmedReason,
          oldBalance: oldGems,
          newBalance: newGems,
          createdAt: now,
        };
        tx.set(globalLogRefGems, gemLogPayload);
        tx.set(userSubLogRefGems, gemLogPayload);
      }

      return { oldCoins, newCoins, oldGems, newGems };
    });
  } catch (error) {
    if (error instanceof Error) throw error;
    handleFirestoreError(error, OperationType.WRITE, `economy_logs/${logIdCoins}`);
  }
}

export interface EconomyLogsPageResult {
  logs: EconomyLog[];
  lastCursor: DocumentSnapshot | null;
  hasMore: boolean;
}

export async function fetchEconomyLogsPage(options?: {
  targetUid?: string;
  cursor?: DocumentSnapshot | null;
  pageSize?: number;
}): Promise<EconomyLogsPageResult> {
  const pageSize = options?.pageSize ?? 20;
  try {
    const base = options?.targetUid
      ? [where('targetUid', '==', options.targetUid), orderBy('createdAt', 'desc')]
      : [orderBy('createdAt', 'desc')];
    const snap = await getDocs(
      query(
        collection(db, 'economy_logs'),
        ...base,
        ...(options?.cursor ? [startAfter(options.cursor)] : []),
        limit(pageSize + 1),
      ),
    );
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      logs: pageDocs.map((d) => ({ id: d.id, ...(d.data() as Omit<EconomyLog, 'id'>) })),
      lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch {
    return { logs: [], lastCursor: null, hasMore: false };
  }
}

export async function adminApplyModerationAction(input: {
  adminUid: string;
  adminName: string;
  targetUid: string;
  action: ModerationActionType;
  reason: string;
  suspendDays?: number;
}): Promise<{ newStatus: UserAccountStatus; statusUntil: Timestamp | null }> {
  const reasonClean = input.reason.trim().slice(0, 240);
  if (reasonClean.length < 3) {
    throw new Error('Please provide a clear moderation reason (at least 3 characters).');
  }
  if (input.adminUid === input.targetUid) {
    throw new Error('You cannot moderate your own admin account.');
  }

  const userRef = doc(db, 'users', input.targetUid);
  const logId = makeId('mod');
  const logRef = doc(db, 'moderation_logs', logId);
  const nowMs = Date.now();

  const outcome = await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists()) {
      throw new Error('User account does not exist.');
    }
    const target = snap.data() as UserPublicProfile;
    const currentStatus = target.status;

    const transition = canTransitionModerationStatus(currentStatus, input.action);
    if (!transition.allowed) {
      throw new Error(transition.reason || 'Invalid moderation transition.');
    }

    const now = serverTimestamp();
    let newStatus: UserAccountStatus = 'active';
    let nextUntil: Timestamp | null = null;
    let userUpdates: Record<string, unknown> = { updatedAt: now };

    if (input.action === 'unban' || input.action === 'unsuspend') {
      const cleared = applyUnbanToUserRecord({
        status: currentStatus,
        statusReason: target.statusReason ?? null,
        statusUntil: target.statusUntil ?? null,
        bannedAt: target.bannedAt ?? null,
        bannedBy: target.bannedBy ?? null,
      });
      newStatus = cleared.status;
      userUpdates = {
        ...userUpdates,
        status: 'active',
        statusReason: null,
        statusUntil: null,
        bannedAt: null,
        bannedBy: null,
      };
    } else if (input.action === 'ban') {
      newStatus = 'banned';
      userUpdates = {
        ...userUpdates,
        status: 'banned',
        statusReason: reasonClean,
        statusUntil: null,
        bannedAt: now,
        bannedBy: input.adminUid,
      };
    } else if (input.action === 'suspend') {
      const days = Math.max(1, Math.min(MAX_SUSPEND_DAYS, Math.floor(input.suspendDays ?? 3)));
      nextUntil = Timestamp.fromMillis(nowMs + days * 24 * 60 * 60 * 1000);
      newStatus = 'suspended';
      userUpdates = {
        ...userUpdates,
        status: 'suspended',
        statusReason: reasonClean,
        statusUntil: nextUntil,
        bannedAt: now,
        bannedBy: input.adminUid,
      };
    } else if (input.action === 'extend_suspend') {
      const currentUntilMs =
        (target.statusUntil as { toMillis?: () => number } | undefined)?.toMillis?.() ?? nowMs;
      const extraDays = Math.max(1, Math.min(MAX_SUSPEND_DAYS, Math.floor(input.suspendDays ?? 3)));
      const proposedMs = Math.max(currentUntilMs, nowMs) + extraDays * 24 * 60 * 60 * 1000;
      const extCheck = validateSuspendExtension(currentStatus, currentUntilMs, proposedMs, nowMs);
      if (!extCheck.valid) {
        throw new Error(extCheck.error || 'Cannot extend suspension.');
      }
      nextUntil = Timestamp.fromMillis(proposedMs);
      newStatus = 'suspended';
      userUpdates = {
        ...userUpdates,
        status: 'suspended',
        statusReason: reasonClean,
        statusUntil: nextUntil,
      };
    }

    tx.update(userRef, userUpdates);
    tx.set(logRef, {
      adminId: input.adminUid,
      adminName: (input.adminName || 'Admin').slice(0, 60),
      targetUid: input.targetUid,
      targetUsername: (target.username || '').slice(0, 40),
      action: input.action,
      reason: reasonClean,
      previousStatus: currentStatus,
      newStatus,
      statusUntil: nextUntil,
      createdAt: now,
    });

    return { newStatus, statusUntil: nextUntil, targetUsername: target.username };
  });

  // Auto-close open/in_review BANNED_APPEAL tickets for unbanned/unsuspended users
  if (input.action === 'unban' || input.action === 'unsuspend') {
    try {
      const appealSnap = await getDocs(
        query(
          collection(db, 'tickets'),
          where('userId', '==', input.targetUid),
          where('type', '==', 'BANNED_APPEAL'),
          limit(10),
        ),
      );
      const batch = writeBatch(db);
      let updates = 0;
      appealSnap.docs.forEach((d) => {
        const t = d.data() as { status?: string };
        if (t.status === 'open' || t.status === 'in_review') {
          batch.update(d.ref, {
            status: 'resolved',
            adminReply: 'Resolved - unbanned',
            resolvedBy: input.adminUid,
            updatedAt: serverTimestamp(),
          });
          updates++;
        }
      });
      if (updates > 0) {
        await batch.commit();
      }
    } catch {
      // Non-fatal ticket auto-close
    }
  }

  return { newStatus: outcome.newStatus, statusUntil: outcome.statusUntil };
}

export async function fetchModerationLogsPage(options?: {
  targetUid?: string;
  cursor?: DocumentSnapshot | null;
  pageSize?: number;
}): Promise<{ logs: ModerationLog[]; lastCursor: DocumentSnapshot | null; hasMore: boolean }> {
  const pageSize = options?.pageSize ?? 20;
  try {
    const base = options?.targetUid
      ? [where('targetUid', '==', options.targetUid), orderBy('createdAt', 'desc')]
      : [orderBy('createdAt', 'desc')];
    const snap = await getDocs(
      query(
        collection(db, 'moderation_logs'),
        ...base,
        ...(options?.cursor ? [startAfter(options.cursor)] : []),
        limit(pageSize + 1),
      ),
    );
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      logs: pageDocs.map((d) => ({ id: d.id, ...(d.data() as Omit<ModerationLog, 'id'>) })),
      lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch {
    return { logs: [], lastCursor: null, hasMore: false };
  }
}

export async function fetchAdminUsersByStatus(options?: {
  statusFilter?: 'all' | 'suspended' | 'banned';
  pageSize?: number;
  cursor?: DocumentSnapshot | null;
}): Promise<{ users: UserPublicProfile[]; lastCursor: DocumentSnapshot | null; hasMore: boolean }> {
  const pageSize = options?.pageSize ?? 20;
  const filter = options?.statusFilter ?? 'all';
  try {
    const constraints =
      filter === 'all'
        ? [orderBy('updatedAt', 'desc')]
        : [where('status', '==', filter), orderBy('updatedAt', 'desc')];
    const snap = await getDocs(
      query(
        collection(db, 'users'),
        ...constraints,
        ...(options?.cursor ? [startAfter(options.cursor)] : []),
        limit(pageSize + 1),
      ),
    );
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      users: pageDocs.map((d) => d.data() as UserPublicProfile),
      lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch {
    return { users: [], lastCursor: null, hasMore: false };
  }
}
