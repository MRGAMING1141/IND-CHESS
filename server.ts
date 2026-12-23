import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { hashEmailHex, maskEmail } from './src/chess/ticketsLogic.ts';
import {
  API_NO_STORE_HEADERS,
  SECURITY_HEADERS,
  createSlidingWindowLimiter,
  extractClientIp,
} from './src/chess/apiRateLimit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_IMAGE_REGEX = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const MAX_IMAGE_DATA_LENGTH = 266_667; // Strict < 200 KB binary payload cap
const MODERATION_TIMEOUT_MS = 8_000;
const IP_HASH_SALT = process.env.IP_HASH_SALT || 'indchess-rated-net-v1';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('MODERATION_TIMEOUT')), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

const fingerprintLimiter = createSlidingWindowLimiter({ maxRequests: 60, windowMs: 60_000 });
const appealStatusLimiter = createSlidingWindowLimiter({ maxRequests: 30, windowMs: 60_000 });
const moderateAvatarLimiter = createSlidingWindowLimiter({ maxRequests: 15, windowMs: 60_000 });

function hashClientIp(req: express.Request): string {
  const rawIp = extractClientIp(req.headers['x-forwarded-for'], req.socket.remoteAddress);
  return crypto.createHash('sha256').update(`${IP_HASH_SALT}:${rawIp}`).digest('hex').slice(0, 32);
}

function enforceRateLimit(
  limiter: ReturnType<typeof createSlidingWindowLimiter>,
  req: express.Request,
  res: express.Response,
): boolean {
  const result = limiter.check(hashClientIp(req));
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
    res.status(429).json({
      error: 'Too many requests. Please wait a moment and try again.',
    });
    return false;
  }
  return true;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    for (const [header, value] of Object.entries(SECURITY_HEADERS)) {
      res.setHeader(header, value);
    }
    next();
  });
  app.use('/api', (_req, res, next) => {
    for (const [header, value] of Object.entries(API_NO_STORE_HEADERS)) {
      res.setHeader(header, value);
    }
    next();
  });
  app.use(express.json({ limit: '320kb' }));
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (
      err instanceof SyntaxError &&
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      (err as { status?: unknown }).status === 400 &&
      req.path.startsWith('/api/')
    ) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  // Salted network fingerprint for 10-minute anti-self-farming check (never stores raw IP)
  app.get('/api/client-fingerprint', (req, res) => {
    if (!enforceRateLimit(fingerprintLimiter, req, res)) return;
    res.status(200).json({ ipHash: hashClientIp(req), serverTimeMs: Date.now() });
  });

  // Public redacted ban-appeal status lookup (never returns raw email, hash, userId, or device info)
  app.get('/api/appeal-status', async (req, res) => {
    if (!enforceRateLimit(appealStatusLimiter, req, res)) return;
    const ticketId = typeof req.query.ticketId === 'string' ? req.query.ticketId.trim() : '';
    const emailRaw =
      typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase().slice(0, 160) : '';

    const TICKET_ID_REGEX = /^[A-Za-z0-9_-]{4,80}$/;
    const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (ticketId && !TICKET_ID_REGEX.test(ticketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID format.' });
    }
    if (emailRaw && !EMAIL_REGEX.test(emailRaw)) {
      return res.status(400).json({ error: 'Invalid email format.' });
    }
    if (!ticketId && !emailRaw) {
      return res.status(400).json({ error: 'Provide a ticket ID or email address.' });
    }

    let projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '';
    let databaseId = process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || '';
    if (!projectId || !databaseId) {
      try {
        const cfg = JSON.parse(
          fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8'),
        ) as { projectId?: unknown; firestoreDatabaseId?: unknown };
        if (!projectId && typeof cfg.projectId === 'string') projectId = cfg.projectId;
        if (!databaseId && typeof cfg.firestoreDatabaseId === 'string') {
          databaseId = cfg.firestoreDatabaseId;
        }
      } catch {
        // Ignore missing config file
      }
    }
    if (!projectId) {
      return res.status(503).json({ error: 'Appeal status service is temporarily unavailable.' });
    }
    const dbName = databaseId || '(default)';

    type FsValue = { stringValue?: string; timestampValue?: string };
    const fetchFsDoc = async (docPath: string): Promise<Record<string, FsValue> | null> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6_000);
      try {
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          projectId,
        )}/databases/${encodeURIComponent(dbName)}/documents/${docPath}`;
        const r = await fetch(url, { signal: controller.signal });
        if (!r.ok) return null;
        const json = (await r.json()) as { fields?: Record<string, FsValue> };
        return json.fields ?? null;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };
    const readStr = (f: Record<string, FsValue>, k: string) =>
      typeof f[k]?.stringValue === 'string' ? f[k].stringValue! : '';
    const readTs = (f: Record<string, FsValue>, k: string) => {
      const raw = f[k]?.timestampValue;
      const ms = typeof raw === 'string' ? Date.parse(raw) : NaN;
      return Number.isFinite(ms) ? { seconds: Math.floor(ms / 1000) } : null;
    };

    let resolvedTicketId = ticketId;
    if (!resolvedTicketId && emailRaw) {
      const emailHash = hashEmailHex(emailRaw);
      const lockFields = await fetchFsDoc(`appealLocks/email_${emailHash}`);
      const lockTicketId = lockFields ? readStr(lockFields, 'ticketId') : '';
      if (!lockTicketId || !TICKET_ID_REGEX.test(lockTicketId)) {
        return res.status(404).json({ error: 'Appeal not found.' });
      }
      resolvedTicketId = lockTicketId;
    }

    const fields = await fetchFsDoc(`tickets/${encodeURIComponent(resolvedTicketId)}`);
    if (!fields || readStr(fields, 'type') !== 'BANNED_APPEAL') {
      return res.status(404).json({ error: 'Appeal not found.' });
    }

    const storedEmail = readStr(fields, 'email');
    const storedHash = readStr(fields, 'emailHash');
    if (emailRaw) {
      const queryHash = hashEmailHex(emailRaw);
      const matchesHash = storedHash && storedHash === queryHash;
      const matchesEmail = storedEmail && storedEmail.trim().toLowerCase() === emailRaw;
      if (!matchesHash && !matchesEmail) {
        return res.status(404).json({ error: 'Appeal not found.' });
      }
    }

    return res.status(200).json({
      appeal: {
        id: resolvedTicketId,
        type: 'BANNED_APPEAL',
        status: readStr(fields, 'status') || 'open',
        priority: readStr(fields, 'priority') || 'high',
        title: readStr(fields, 'title'),
        description: readStr(fields, 'description'),
        username: readStr(fields, 'username'),
        adminReply: readStr(fields, 'adminReply'),
        maskedEmail: maskEmail(storedEmail || emailRaw),
        createdAt: readTs(fields, 'createdAt'),
        updatedAt: readTs(fields, 'updatedAt'),
      },
    });
  });

  // Server-side AI image safety moderation for profile avatars.
  // Fails open to moderationStatus="pending" on API timeout/error so signup is never blocked.
  app.post('/api/moderate-avatar', async (req, res) => {
    if (!enforceRateLimit(moderateAvatarLimiter, req, res)) return;
    try {
      const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
      if (!imageDataUrl || imageDataUrl.length > MAX_IMAGE_DATA_LENGTH) {
        return res.status(400).json({
          safe: false,
          moderationStatus: 'rejected',
          reason: 'Image is missing or exceeds the 200 KB compressed size limit.',
        });
      }

      const match = DATA_IMAGE_REGEX.exec(imageDataUrl);
      if (!match) {
        return res.status(400).json({
          safe: false,
          moderationStatus: 'rejected',
          reason: 'Only JPEG, PNG, and WebP profile images are supported.',
        });
      }

      const mimeType = match[1];
      const base64Data = match[2];

      const ai = getGeminiClient();
      if (!ai) {
        return res.status(200).json({
          safe: true,
          moderationStatus: 'pending',
          reason: 'Photo uploaded and queued for safety review.',
        });
      }

      const response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
              {
                text:
                  'Evaluate whether this image is appropriate as a public profile picture on an all-ages online chess platform. ' +
                  'Mark safe=false if it contains ANY nudity, partial nudity, sexually explicit or suggestive content, lingerie/swimwear focus, pornography, graphic violence/gore, hate symbols, self-harm, illegal drugs, or explicit profanity. ' +
                  'Mark safe=true only if the image is clearly family-friendly and safe for all ages (such as a regular portrait, chess theme, pet, scenery, illustration, or logo).',
              },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                safe: {
                  type: Type.BOOLEAN,
                  description: 'True only if the image is strictly safe for an all-ages public profile picture.',
                },
                reason: {
                  type: Type.STRING,
                  description: 'Short plain-language reason (under 140 characters).',
                },
              },
              required: ['safe', 'reason'],
            },
          },
        }),
        MODERATION_TIMEOUT_MS,
      );

      // Explicitly reject if Gemini's built-in safety filters blocked the image
      const blockReason = response.promptFeedback?.blockReason;
      const finishReason = response.candidates?.[0]?.finishReason;
      if (blockReason || finishReason === 'SAFETY' || finishReason === 'PROHIBITED_CONTENT') {
        return res.status(200).json({
          safe: false,
          moderationStatus: 'rejected',
          reason: 'This image was blocked by safety filters because it may contain explicit or inappropriate content.',
        });
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(200).json({
          safe: true,
          moderationStatus: 'pending',
          reason: 'Photo uploaded and queued for safety review.',
        });
      }

      const parsed = JSON.parse(rawText) as { safe?: unknown; reason?: unknown };
      const isSafe = parsed.safe === true;
      const reason =
        typeof parsed.reason === 'string' && parsed.reason.trim().length > 0
          ? parsed.reason.trim().slice(0, 160)
          : isSafe
            ? 'Image approved.'
            : 'Image is not appropriate for an all-ages chess profile.';

      return res.status(200).json({
        safe: isSafe,
        moderationStatus: isSafe ? 'approved' : 'rejected',
        reason,
      });
    } catch {
      // Fallback on Gemini outage or timeout: allow upload with pending moderation status
      return res.status(200).json({
        safe: true,
        moderationStatus: 'pending',
        reason: 'Photo uploaded and queued for safety review.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`IND Chess server listening on http://0.0.0.0:${PORT}`);
  });
  server.on('error', (err) => {
    console.error('Failed to start IND Chess server:', err);
    process.exitCode = 1;
  });
}

void startServer();
