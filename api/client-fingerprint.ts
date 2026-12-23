import crypto from 'node:crypto';

interface ServerlessRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

interface ServerlessResponse {
  status(code: number): ServerlessResponse;
  setHeader?(name: string, value: string): void;
  json(payload: unknown): void;
}

const IP_HASH_SALT = process.env.IP_HASH_SALT || 'indchess-rated-net-v1';

export default function handler(req: ServerlessRequest, res: ServerlessResponse) {
  res.setHeader?.('Cache-Control', 'no-store');
  res.setHeader?.('X-Content-Type-Options', 'nosniff');
  res.setHeader?.('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const fwd = req.headers?.['x-forwarded-for'];
  const rawIp =
    (typeof fwd === 'string'
      ? fwd.split(',')[0]?.trim()
      : Array.isArray(fwd)
        ? fwd[0]?.trim()
        : '') ||
    req.socket?.remoteAddress ||
    'unknown';
  const ipHash = crypto
    .createHash('sha256')
    .update(`${IP_HASH_SALT}:${rawIp}`)
    .digest('hex')
    .slice(0, 32);

  res.status(200).json({ ipHash, serverTimeMs: Date.now() });
}
