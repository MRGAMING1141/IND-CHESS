import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  type DocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { UserPublicProfile } from '../chess/types';
import {
  buildBannedActorId,
  canCreateTicketType,
  checkAppealRateLimit24h,
  checkDailyTicketRateLimit5,
  computeTicketPriority,
  hashEmailHex,
  redactTicketForPublicLookup,
  type PublicAppealStatus,
} from '../chess/ticketsLogic';
import type {
  Ticket,
  TicketMetadata,
  TicketPriority,
  TicketReply,
  TicketStatus,
  TicketType,
  UserAccountStatus,
} from '../types/tickets';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function collectDeviceInfo(): string {
  if (typeof navigator === 'undefined') return 'Unknown device';
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  let browser = 'Browser';
  if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/Chrome/i.test(ua)) browser = 'Chrome';
  else if (/Firefox/i.test(ua)) browser = 'Firefox';
  else if (/Safari/i.test(ua)) browser = 'Safari';
  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown';
  return `${isMobile ? 'Mobile' : 'Desktop'} · ${browser} · ${viewport}`.slice(0, 120);
}

export async function compressScreenshotToDataUrl(file: File): Promise<string> {
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Screenshot must be 2MB or smaller.');
  }
  if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
    throw new Error('Upload a PNG, JPEG, or WebP screenshot.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read screenshot file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid screenshot image.'));
      img.onload = () => {
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process screenshot image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.7);
        if (compressed.length > 260_000) {
          resolve(canvas.toDataURL('image/jpeg', 0.45).slice(0, 260_000));
          return;
        }
        resolve(compressed);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function timestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof (val as { seconds?: number }).seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export interface CreateTicketInput {
  type: TicketType;
  uid?: string | null;
  userStatus: UserAccountStatus;
  ticketBanUntil?: unknown;
  username: string;
  email: string;
  title: string;
  description: string;
  gameId?: string;
  metadata?: TicketMetadata;
}

export async function createTicket(input: CreateTicketInput): Promise<Ticket> {
  const isSignedIn = Boolean(input.uid);
  const typeGate = canCreateTicketType({
    isSignedIn,
    userStatus: input.userStatus,
    type: input.type,
  });
  if (!typeGate.allowed) {
    throw new Error(typeGate.error || 'Ticket type not allowed for this account state.');
  }

  const ticketBanMs = timestampMs(input.ticketBanUntil);
  if (ticketBanMs > Date.now()) {
    throw new Error('Your account is temporarily restricted from opening tickets due to spam.');
  }

  const emailClean = input.email.trim().toLowerCase().slice(0, 160);
  if (!emailClean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
    throw new Error('Enter a valid email address.');
  }
  const usernameClean = input.username.trim().slice(0, 40);
  if (usernameClean.length < 2) {
    throw new Error('Username is required.');
  }
  const titleClean = input.title.trim().slice(0, 120);
  if (titleClean.length < 3) {
    throw new Error('Title is required (at least 3 characters).');
  }
  const descClean = input.description.trim().slice(0, 3000);
  if (input.type === 'BUG_REPORT' && descClean.length < 20) {
    throw new Error('Bug description must be at least 20 characters.');
  }
  if (input.type === 'COLLAB' && descClean.length < 50) {
    throw new Error('Collab proposal must be at least 50 characters.');
  }
  if (descClean.length < 10) {
    throw new Error('Description must be at least 10 characters.');
  }

  const emailHash = hashEmailHex(emailClean);
  const effectiveUid = input.uid || buildBannedActorId(emailClean);
  const priority = computeTicketPriority(input.type, titleClean);
  const ticketId = makeId('tkt');

  if (input.type === 'BANNED_APPEAL') {
    const lockId = input.uid ? `uid_${input.uid}` : `email_${emailHash}`;
    const lockRef = doc(db, 'appealLocks', lockId);
    const ticketRef = doc(db, 'tickets', ticketId);

    await runTransaction(db, async (tx) => {
      const lockSnap = await tx.get(lockRef);
      if (lockSnap.exists()) {
        const lockData = lockSnap.data() as { lastAppealAt?: unknown };
        const rate = checkAppealRateLimit24h(timestampMs(lockData.lastAppealAt));
        if (!rate.allowed) {
          throw new Error(rate.message || 'You already submitted appeal, wait 24h');
        }
      }
      const now = serverTimestamp();
      tx.set(lockRef, {
        actorKey: effectiveUid,
        ticketId,
        lastAppealAt: now,
        createdAt: now,
      });
      tx.set(ticketRef, {
        userId: effectiveUid,
        username: usernameClean,
        email: emailClean,
        emailHash,
        type: 'BANNED_APPEAL',
        title: titleClean,
        description: descClean,
        gameId: (input.gameId || '').trim().slice(0, 64),
        metadata: {
          deviceInfo: collectDeviceInfo(),
        },
        status: 'open',
        priority,
        createdAt: now,
        updatedAt: now,
        adminReply: '',
        resolvedBy: null,
      });
    });
  } else {
    // Normal signed-in user daily limit check (max 5 tickets per 24h)
    const recentSnap = await getDocs(
      query(collection(db, 'tickets'), where('userId', '==', effectiveUid), limit(15)),
    );
    const recentTimes = recentSnap.docs.map((d) =>
      timestampMs((d.data() as { createdAt?: unknown }).createdAt),
    );
    const rate = checkDailyTicketRateLimit5(recentTimes);
    if (!rate.allowed) {
      throw new Error(rate.message || 'Daily ticket limit reached.');
    }

    const cleanMeta: TicketMetadata = {
      deviceInfo: input.metadata?.deviceInfo?.slice(0, 120) || collectDeviceInfo(),
      ...(input.metadata?.screenshotUrl
        ? { screenshotUrl: input.metadata.screenshotUrl.slice(0, 260_000) }
        : {}),
      ...(input.metadata?.channelLink
        ? { channelLink: input.metadata.channelLink.trim().slice(0, 200) }
        : {}),
      ...(typeof input.metadata?.followers === 'number'
        ? { followers: Math.max(0, Math.floor(input.metadata.followers)) }
        : {}),
      ...(input.metadata?.paymentMethod ? { paymentMethod: input.metadata.paymentMethod } : {}),
      ...(input.metadata?.transactionId
        ? { transactionId: input.metadata.transactionId.trim().slice(0, 100) }
        : {}),
      ...(input.metadata?.amount
        ? { amount: input.metadata.amount.trim().slice(0, 32) }
        : {}),
    };

    try {
      const now = serverTimestamp();
      await runTransaction(db, async (tx) => {
        tx.set(doc(db, 'tickets', ticketId), {
          userId: effectiveUid,
          username: usernameClean,
          email: emailClean,
          emailHash,
          type: input.type,
          title: titleClean,
          description: descClean,
          gameId: (input.gameId || '').trim().slice(0, 64),
          metadata: cleanMeta,
          status: 'open',
          priority,
          createdAt: now,
          updatedAt: now,
          adminReply: '',
          resolvedBy: null,
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `tickets/${ticketId}`);
    }
  }

  return {
    id: ticketId,
    userId: effectiveUid,
    username: usernameClean,
    email: emailClean,
    emailHash,
    type: input.type,
    title: titleClean,
    description: descClean,
    gameId: input.gameId || '',
    metadata: input.metadata,
    status: 'open',
    priority,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    adminReply: '',
    resolvedBy: null,
  };
}

export async function fetchUserTicketsPage(
  uid: string,
  options?: { cursor?: DocumentSnapshot | null; pageSize?: number },
): Promise<{ tickets: Ticket[]; lastCursor: DocumentSnapshot | null; hasMore: boolean }> {
  const pageSize = options?.pageSize ?? 20;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'tickets'),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        ...(options?.cursor ? [startAfter(options.cursor)] : []),
        limit(pageSize + 1),
      ),
    ).catch(() =>
      getDocs(query(collection(db, 'tickets'), where('userId', '==', uid), limit(pageSize + 1))),
    );
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    const tickets = pageDocs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Ticket, 'id'>) }))
      .sort((a, b) => timestampMs(b.createdAt) - timestampMs(a.createdAt));
    return {
      tickets,
      lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch {
    return { tickets: [], lastCursor: null, hasMore: false };
  }
}

export async function lookupBannedAppealByIdOrEmail(
  ticketId: string,
  email?: string,
): Promise<PublicAppealStatus | null> {
  const cleanId = ticketId.trim();
  const cleanEmail = (email ?? '').trim().toLowerCase();

  // Prefer the server-side redaction endpoint so raw emails are never exposed in responses.
  if (typeof window !== 'undefined' && (cleanId || cleanEmail)) {
    try {
      const qs = new URLSearchParams();
      if (cleanId) qs.set('ticketId', cleanId);
      if (cleanEmail) qs.set('email', cleanEmail);
      const res = await fetch(`/api/appeal-status?${qs.toString()}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (res.status === 200) {
        const body = (await res.json()) as { appeal?: PublicAppealStatus };
        if (body.appeal && body.appeal.type === 'BANNED_APPEAL') {
          return body.appeal;
        }
      } else if (res.status === 400 || res.status === 404) {
        return null;
      }
      // On 503/network failure in static previews, fall back to direct lookup + client redaction below.
    } catch {
      // Static preview or offline fallback below
    }
  }

  if (cleanId) {
    try {
      const snap = await getDoc(doc(db, 'tickets', cleanId));
      if (snap.exists()) {
        const data = snap.data() as Omit<Ticket, 'id'>;
        if (
          !cleanEmail ||
          data.emailHash === hashEmailHex(cleanEmail) ||
          data.email.toLowerCase() === cleanEmail
        ) {
          return redactTicketForPublicLookup({ id: snap.id, ...data });
        }
      }
    } catch {
      return null;
    }
  }
  if (cleanEmail) {
    const emailHash = hashEmailHex(cleanEmail);
    const lockSnap = await getDoc(doc(db, 'appealLocks', `email_${emailHash}`)).catch(() => null);
    if (lockSnap?.exists()) {
      const lockTicketId = (lockSnap.data() as { ticketId?: string }).ticketId;
      if (lockTicketId) {
        const tSnap = await getDoc(doc(db, 'tickets', lockTicketId)).catch(() => null);
        if (tSnap?.exists()) {
          return redactTicketForPublicLookup({ id: tSnap.id, ...(tSnap.data() as Omit<Ticket, 'id'>) });
        }
      }
    }
  }
  return null;
}

export function subscribeToSingleTicket(
  ticketId: string,
  onTicket: (ticket: Ticket | null) => void,
  onReplies: (replies: TicketReply[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const unsubTicket = onSnapshot(
    doc(db, 'tickets', ticketId),
    (snap) => {
      onTicket(snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Ticket, 'id'>) } : null);
    },
    (err) => onError?.(err),
  );
  const unsubReplies = onSnapshot(
    query(collection(db, 'tickets', ticketId, 'replies'), orderBy('createdAt', 'asc'), limit(50)),
    (snap) => {
      onReplies(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TicketReply, 'id'>) })));
    },
    (err) => onError?.(err),
  );
  return () => {
    unsubTicket();
    unsubReplies();
  };
}

export async function addTicketReply(
  ticketId: string,
  payload: {
    senderUid: string;
    senderName: string;
    senderRole: 'user' | 'admin';
    message: string;
  },
): Promise<void> {
  const msg = payload.message.trim().slice(0, 1500);
  if (msg.length < 2) {
    throw new Error('Reply message is too short.');
  }
  try {
    const now = serverTimestamp();
    await addDoc(collection(db, 'tickets', ticketId, 'replies'), {
      senderUid: payload.senderUid,
      senderName: payload.senderName.slice(0, 50),
      senderRole: payload.senderRole,
      message: msg,
      createdAt: now,
    });
    if (payload.senderRole === 'admin') {
      await updateDoc(doc(db, 'tickets', ticketId), {
        adminReply: msg.slice(0, 400),
        updatedAt: now,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tickets/${ticketId}/replies`);
  }
}

export async function fetchAdminTicketsPage(options?: {
  typeFilter?: TicketType | 'ALL';
  statusFilter?: TicketStatus | 'ALL';
  priorityFilter?: TicketPriority | 'ALL';
  cursor?: DocumentSnapshot | null;
  pageSize?: number;
}): Promise<{ tickets: Ticket[]; lastCursor: DocumentSnapshot | null; hasMore: boolean }> {
  const pageSize = options?.pageSize ?? 20;
  const constraints = [];
  if (options?.typeFilter && options.typeFilter !== 'ALL') {
    constraints.push(where('type', '==', options.typeFilter));
  }
  if (options?.statusFilter && options.statusFilter !== 'ALL') {
    constraints.push(where('status', '==', options.statusFilter));
  }
  if (options?.priorityFilter && options.priorityFilter !== 'ALL') {
    constraints.push(where('priority', '==', options.priorityFilter));
  }
  constraints.push(orderBy('createdAt', 'desc'));
  if (options?.cursor) constraints.push(startAfter(options.cursor));
  constraints.push(limit(pageSize + 1));

  try {
    const snap = await getDocs(query(collection(db, 'tickets'), ...constraints)).catch(() =>
      getDocs(query(collection(db, 'tickets'), orderBy('createdAt', 'desc'), limit(40))),
    );
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    const all = pageDocs.map((d) => ({ id: d.id, ...(d.data() as Omit<Ticket, 'id'>) }));
    const filtered = all.filter((t) => {
      if (options?.typeFilter && options.typeFilter !== 'ALL' && t.type !== options.typeFilter) return false;
      if (options?.statusFilter && options.statusFilter !== 'ALL' && t.status !== options.statusFilter) return false;
      if (options?.priorityFilter && options.priorityFilter !== 'ALL' && t.priority !== options.priorityFilter) return false;
      return true;
    });
    return {
      tickets: filtered,
      lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch {
    return { tickets: [], lastCursor: null, hasMore: false };
  }
}

export async function adminUpdateTicketStatus(input: {
  ticket: Ticket;
  status: TicketStatus;
  adminUid: string;
  adminReply?: string;
}): Promise<void> {
  const now = serverTimestamp();
  try {
    await updateDoc(doc(db, 'tickets', input.ticket.id), {
      status: input.status,
      ...(input.adminReply !== undefined ? { adminReply: input.adminReply.trim().slice(0, 400) } : {}),
      resolvedBy:
        input.status === 'resolved' || input.status === 'rejected' ? input.adminUid : null,
      updatedAt: now,
    });

    if (
      (input.status === 'resolved' || input.status === 'rejected') &&
      input.ticket.userId &&
      !input.ticket.userId.startsWith('banned_')
    ) {
      await addDoc(collection(db, 'notifications'), {
        toUid: input.ticket.userId,
        fromUid: input.adminUid,
        type: 'announcement',
        title: `Ticket ${input.status === 'resolved' ? 'Resolved' : 'Rejected'}`,
        body: `${input.ticket.title}: ${input.adminReply?.trim() || `Marked as ${input.status}`}`,
        linkGameId: '',
        read: false,
        createdAt: now,
      }).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${input.ticket.id}`);
  }
}

export async function adminFindUserByUsernameForTicket(
  rawUsername: string,
): Promise<UserPublicProfile | null> {
  const normalized = rawUsername.trim().toLowerCase().replace(/^@/, '');
  if (!normalized) return null;
  try {
    const unameSnap = await getDoc(doc(db, 'usernames', normalized));
    if (!unameSnap.exists()) return null;
    const uid = (unameSnap.data() as { uid?: string }).uid;
    if (!uid) return null;
    const userSnap = await getDoc(doc(db, 'users', uid));
    return userSnap.exists() ? (userSnap.data() as UserPublicProfile) : null;
  } catch {
    return null;
  }
}

export async function adminLinkTicketToUid(ticketId: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'tickets', ticketId), {
      userId: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${ticketId}`);
  }
}

export async function adminBanUserFromTickets(
  targetUid: string,
  days: number = 7,
): Promise<void> {
  if (!targetUid || targetUid.startsWith('banned_')) {
    throw new Error('Link this appeal to a real UID first before restricting ticket creation.');
  }
  const until = Timestamp.fromMillis(Date.now() + Math.max(1, Math.min(30, days)) * 86_400_000);
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      ticketBanUntil: until,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}
