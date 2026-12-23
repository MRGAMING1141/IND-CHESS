import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import jsQR from 'jsqr';
import { Camera, ImageUp, Loader2, QrCode, X } from 'lucide-react';
import {
  parseQrDeepLink,
  sanitizeRoomCode,
  sanitizeUsernameHandle,
} from '../chess/qrLinks';

export type ScannedQrResult =
  | { kind: 'friend'; username: string }
  | { kind: 'room'; roomCode: string };

interface QrScannerModalProps {
  onClose: () => void;
  onDetected: (result: ScannedQrResult) => void;
}

function parseScannedPayload(rawText: string): ScannedQrResult | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  try {
    const parsedUrl = new URL(trimmed);
    const link = parseQrDeepLink(parsedUrl.search, parsedUrl.pathname, parsedUrl.hash);
    if (link.kind === 'add_friend') return { kind: 'friend', username: link.username };
    if (link.kind === 'join_room') return { kind: 'room', roomCode: link.roomCode };
  } catch {
    // Plain handle or room code (not a full URL)
  }

  if (trimmed.startsWith('@')) {
    const username = sanitizeUsernameHandle(trimmed);
    if (username) return { kind: 'friend', username };
  }

  const roomCode = sanitizeRoomCode(trimmed);
  if (roomCode && /^[A-Za-z0-9]{6}$/.test(trimmed)) {
    return { kind: 'room', roomCode };
  }

  const fallbackHandle = sanitizeUsernameHandle(trimmed);
  if (fallbackHandle) return { kind: 'friend', username: fallbackHandle };

  return null;
}

export function QrScannerModal({ onClose, onDetected }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);

  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [decodingFile, setDecodingFile] = useState(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  const handleDecodedText = useCallback(
    (rawText: string) => {
      if (handledRef.current) return false;
      const parsed = parseScannedPayload(rawText);
      if (!parsed) return false;
      handledRef.current = true;
      stopCamera();
      onDetected(parsed);
      return true;
    },
    [onDetected, stopCamera],
  );

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!cancelled) {
          setCameraState('error');
          setErrorMsg('Camera access is not available here. Upload a QR screenshot instead.');
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 720 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        setCameraState('active');

        const scanFrame = () => {
          if (cancelled || handledRef.current) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            const targetW = Math.min(480, v.videoWidth);
            const scale = targetW / v.videoWidth;
            const targetH = Math.round(v.videoHeight * scale);
            if (c.width !== targetW || c.height !== targetH) {
              c.width = targetW;
              c.height = targetH;
            }
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, targetW, targetH);
              const imgData = ctx.getImageData(0, 0, targetW, targetH);
              const code = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code?.data && handleDecodedText(code.data)) {
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch {
        if (!cancelled) {
          setCameraState('error');
          setErrorMsg('Camera permission was blocked. Allow camera access or scan a QR screenshot below.');
        }
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [handleDecodedText, stopCamera]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDecodingFile(true);
    setErrorMsg(null);
    try {
      const bitmapUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Invalid image'));
          el.src = bitmapUrl;
        });
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const decoded = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
        if (!decoded?.data || !handleDecodedText(decoded.data)) {
          setErrorMsg('No valid IND Chess friend or room QR code found in that image.');
        }
      } finally {
        URL.revokeObjectURL(bitmapUrl);
      }
    } catch {
      setErrorMsg('Could not read that image. Please try a clearer QR screenshot.');
    } finally {
      setDecodingFile(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[120] ind-modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        className="w-full max-w-sm max-h-[88dvh] overflow-y-auto rounded-2xl border ind-modal-panel p-5 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg border border-[#DFB247]/35 bg-[#DFB247]/15 flex items-center justify-center">
              <QrCode size={16} className="text-[#9E7412] dark:text-[#F2CF6C]" />
            </div>
            <div>
              <h2 id="qr-scanner-title" className="font-display text-base font-bold text-[#141518] dark:text-[#FAF5E8]">
                Scan QR Code
              </h2>
              <p className="text-[11px] text-[#52555E] dark:text-[#A9B5AE]">
                Friend code or 1v1 match room
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close QR scanner"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-lg text-[#52555E] dark:text-[#A9B5AE] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        <div className="relative aspect-[4/3] sm:aspect-square rounded-xl overflow-hidden bg-[#07120E] border border-[#DFB247]/25 flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraState === 'active' ? 'opacity-100' : 'opacity-0'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraState === 'active' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-48 h-48 rounded-2xl border-2 border-[#DFB247]/85 shadow-[0_0_0_9999px_rgba(4,12,9,0.45)]" />
            </div>
          )}

          {cameraState === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-[#DFD8C1]">
              <Loader2 size={22} className="animate-spin text-[#DFB247]" />
              <span>Starting camera...</span>
            </div>
          )}

          {cameraState === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-xs text-[#DFD8C1]/90">
              <Camera size={24} className="text-[#DFB247]/80" />
              <span>{errorMsg || 'Camera unavailable.'}</span>
            </div>
          )}
        </div>

        {errorMsg && cameraState !== 'error' && (
          <p className="text-xs text-rose-600 dark:text-rose-400 text-center">{errorMsg}</p>
        )}

        <div className="flex flex-col gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={decodingFile}
            onClick={() => fileInputRef.current?.click()}
            className="ind-btn-glass w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {decodingFile ? <Loader2 size={14} className="animate-spin" /> : <ImageUp size={14} />}
            <span>{decodingFile ? 'Scanning image...' : 'Scan from QR screenshot'}</span>
          </button>
          <p className="text-[11px] text-center text-[#52555E] dark:text-[#A9B5AE]">
            Point your camera at a friend’s QR code or pick a saved screenshot.
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
