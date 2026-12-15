import type { AvatarModerationStatus } from '../chess/types';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SOURCE_BYTES = 5 * 1024 * 1024; // 5 MB source limit before client resize
const MAX_COMPRESSED_BYTES = 200 * 1024; // Strict < 200 KB binary cap
const TARGET_SIZE = 192; // 192x192 square avatar
const MAX_ENCODED_CHARS = 58_000; // Fits under both 200KB cap and 60,000-char Firestore rule cap
const CLIENT_TIMEOUT_MS = 9_000;

export interface AvatarModerationResult {
  safe: boolean;
  moderationStatus: AvatarModerationStatus;
  reason: string;
  dataUrl?: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read the selected image file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
    img.src = src;
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.floor((b64.length * 3) / 4);
}

async function compressAndCropAvatar(file: File): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Please choose a JPEG, PNG, or WebP image.');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error('Image is too large. Choose an image under 5 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_SIZE;
  canvas.height = TARGET_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is unavailable in this browser.');
  }

  // Center-crop to square
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = Math.floor((img.naturalWidth - side) / 2);
  const sy = Math.floor((img.naturalHeight - side) / 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, TARGET_SIZE, TARGET_SIZE);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, TARGET_SIZE, TARGET_SIZE);

  // Encode JPEG with progressive quality fallback to strictly guarantee < 200 KB and <= 58 KB base64
  const qualities = [0.82, 0.72, 0.6, 0.48, 0.36];
  for (const q of qualities) {
    const encoded = canvas.toDataURL('image/jpeg', q);
    if (encoded.length <= MAX_ENCODED_CHARS && estimateBase64Bytes(encoded) < MAX_COMPRESSED_BYTES) {
      return encoded;
    }
  }
  throw new Error('Unable to compress this image below 200 KB.');
}

export async function processAndModerateAvatarFile(file: File): Promise<AvatarModerationResult> {
  const dataUrl = await compressAndCropAvatar(file);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);

  try {
    const response = await fetch('/api/moderate-avatar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl: dataUrl }),
      signal: controller.signal,
    });

    let payload: { safe?: boolean; moderationStatus?: AvatarModerationStatus; reason?: string } = {};
    try {
      payload = (await response.json()) as {
        safe?: boolean;
        moderationStatus?: AvatarModerationStatus;
        reason?: string;
      };
    } catch {
      payload = {};
    }

    // If API returned 5xx or unreachable, fail open to moderationStatus="pending" so signup is never blocked
    if (response.status >= 500) {
      return {
        safe: true,
        moderationStatus: 'pending',
        reason: 'Photo uploaded and queued for safety review.',
        dataUrl,
      };
    }

    if (!response.ok) {
      return {
        safe: false,
        moderationStatus: 'rejected',
        reason: payload.reason || 'Image rejected due to invalid format or size.',
      };
    }

    if (payload.safe === true) {
      return {
        safe: true,
        moderationStatus: payload.moderationStatus === 'pending' ? 'pending' : 'approved',
        reason: payload.reason || 'Photo passed safety check.',
        dataUrl,
      };
    }

    return {
      safe: false,
      moderationStatus: 'rejected',
      reason:
        payload.reason ||
        'This photo cannot be used because it violates our all-ages safety guidelines.',
    };
  } catch {
    // Network timeout or API outage fallback: allow upload and mark pending (never block signup)
    return {
      safe: true,
      moderationStatus: 'pending',
      reason: 'Photo uploaded and queued for safety review.',
      dataUrl,
    };
  } finally {
    window.clearTimeout(timer);
  }
}
