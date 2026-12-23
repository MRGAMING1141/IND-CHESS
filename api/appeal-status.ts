import fs from 'node:fs';
import path from 'node:path';

interface ServerlessRequest {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  url?: string;
}

interface ServerlessResponse {
  status(code: number): ServerlessResponse;
  setHeader?(name: string, value: string): void;
  json(payload: unknown): void;
}

const TICKET_ID_REGEX = /^[A-Za-z0-9_-]{4,80}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FETCH_TIMEOUT_MS = 6_000;

function hashEmailHex(email: string): string {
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
    h4 = Math.imul(h4 ^ (c + i * 17), 0x27d4eb2f) >>> 0;
  }
  return [h1, h2, h3, h4].map((n) => n.toString(16).padStart(8, '0')).join('');
}

function maskEmail(raw: string): string {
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

interface FirebaseRestTarget {
  projectId: string;
  databaseId: string;
}

function readFirebaseRestTarget(): FirebaseRestTarget | null {
  let projectId =
    process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '';
  let databaseId =
    process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || '';

  if (!projectId || !databaseId) {
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: unknown;
        firestoreDatabaseId?: unknown;
      };
      if (!projectId && typeof raw.projectId === 'string') projectId = raw.projectId;
      if (!databaseId && typeof raw.firestoreDatabaseId === 'string') {
        databaseId = raw.firestoreDatabaseId;
      }
    } catch {
      // Config file unavailable in this environment
    }
  }

  if (!projectId) return null;
  return { projectId, databaseId: databaseId || '(default)' };
}

type FirestoreValue = {
  stringValue?: string;
  timestampValue?: string;
};

function readString(fields: Record<string, FirestoreValue>, key: string): string {
  const val = fields[key]?.stringValue;
  return typeof val === 'string' ? val : '';
}

function readTimestampMs(fields: Record<string, FirestoreValue>, key: string): number | null {
  const raw = fields[key]?.timestampValue;
  if (typeof raw !== 'string') return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

async function fetchFirestoreDoc(
  target: FirebaseRestTarget,
  docPath: string,
): Promise<Record<string, FirestoreValue> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      target.projectId,
    )}/databases/${encodeURIComponent(target.databaseId)}/documents/${docPath}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, FirestoreValue> };
    return json.fields ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function readParam(req: ServerlessRequest, key: string): string {
  const fromQuery = req.query?.[key];
  if (typeof fromQuery === 'string') return fromQuery.trim();
  if (Array.isArray(fromQuery) && typeof fromQuery[0] === 'string') return fromQuery[0].trim();
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return (parsed.searchParams.get(key) ?? '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  res.setHeader?.('Cache-Control', 'no-store');
  res.setHeader?.('X-Content-Type-Options', 'nosniff');
  res.setHeader?.('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const ticketId = readParam(req, 'ticketId');
  const emailRaw = readParam(req, 'email').toLowerCase().slice(0, 160);

  if (ticketId && !TICKET_ID_REGEX.test(ticketId)) {
    res.status(400).json({ error: 'Invalid ticket ID format.' });
    return;
  }
  if (emailRaw && !EMAIL_REGEX.test(emailRaw)) {
    res.status(400).json({ error: 'Invalid email format.' });
    return;
  }
  if (!ticketId && !emailRaw) {
    res.status(400).json({ error: 'Provide a ticket ID or email address.' });
    return;
  }

  const target = readFirebaseRestTarget();
  if (!target) {
    res.status(503).json({ error: 'Appeal status service is temporarily unavailable.' });
    return;
  }

  let resolvedTicketId = ticketId;
  if (!resolvedTicketId && emailRaw) {
    const emailHash = hashEmailHex(emailRaw);
    const lockFields = await fetchFirestoreDoc(target, `appealLocks/email_${emailHash}`);
    const lockTicketId = lockFields ? readString(lockFields, 'ticketId') : '';
    if (!lockTicketId || !TICKET_ID_REGEX.test(lockTicketId)) {
      res.status(404).json({ error: 'Appeal not found.' });
      return;
    }
    resolvedTicketId = lockTicketId;
  }

  const fields = await fetchFirestoreDoc(target, `tickets/${encodeURIComponent(resolvedTicketId)}`);
  if (!fields) {
    res.status(404).json({ error: 'Appeal not found.' });
    return;
  }

  const type = readString(fields, 'type');
  if (type !== 'BANNED_APPEAL') {
    res.status(404).json({ error: 'Appeal not found.' });
    return;
  }

  const storedEmail = readString(fields, 'email');
  const storedHash = readString(fields, 'emailHash');
  if (emailRaw) {
    const queryHash = hashEmailHex(emailRaw);
    const matchesHash = storedHash && storedHash === queryHash;
    const matchesEmail = storedEmail && storedEmail.trim().toLowerCase() === emailRaw;
    if (!matchesHash && !matchesEmail) {
      res.status(404).json({ error: 'Appeal not found.' });
      return;
    }
  }

  const createdAtMs = readTimestampMs(fields, 'createdAt');
  const updatedAtMs = readTimestampMs(fields, 'updatedAt');

  res.status(200).json({
    appeal: {
      id: resolvedTicketId,
      type: 'BANNED_APPEAL',
      status: readString(fields, 'status') || 'open',
      priority: readString(fields, 'priority') || 'high',
      title: readString(fields, 'title'),
      description: readString(fields, 'description'),
      username: readString(fields, 'username'),
      adminReply: readString(fields, 'adminReply'),
      maskedEmail: maskEmail(storedEmail || emailRaw),
      createdAt: createdAtMs ? { seconds: Math.floor(createdAtMs / 1000) } : null,
      updatedAt: updatedAtMs ? { seconds: Math.floor(updatedAtMs / 1000) } : null,
    },
  });
}
