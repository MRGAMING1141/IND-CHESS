import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode } from 'lucide-react';
import { chessSound } from '../chess/sound';

interface QrCodeCardProps {
  title: string;
  subtitle: string;
  value: string;
  badgeText?: string;
  copyLabel?: string;
  copiedLabel?: string;
  compact?: boolean;
  onCopied?: () => void;
}

export function QrCodeCard({
  title,
  subtitle,
  value,
  badgeText,
  copyLabel = 'Copy code',
  copiedLabel = 'Code copied',
  compact = false,
  onCopied,
}: QrCodeCardProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    if (!value) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(value, {
      width: compact ? 168 : 210,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F0F0F',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [value, compact]);

  function handleCopy() {
    if (!value) return;
    chessSound.playUiClick();
    void navigator.clipboard?.writeText(value);
    setCopied(true);
    onCopied?.();
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div
      data-testid="qr-code-card"
      className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-4"
    >
      <div className="shrink-0 p-2 rounded-xl bg-white border border-[#E5E5E2] flex items-center justify-center">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`QR code for ${title}`}
            className={compact ? 'w-28 h-28' : 'w-36 h-36'}
          />
        ) : (
          <div
            className={`${compact ? 'w-28 h-28' : 'w-36 h-36'} flex items-center justify-center text-[#8E93A0]`}
          >
            <QrCode size={32} />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 text-center sm:text-left space-y-2">
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
          <h3 className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">{title}</h3>
          {badgeText && (
            <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded bg-[#E8B400]/15 text-[#B58900] dark:text-[#E8B400]">
              {badgeText}
            </span>
          )}
        </div>
        <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] leading-relaxed">{subtitle}</p>
        <div className="font-mono-num text-[11px] text-[#52555E] dark:text-[#8E93A0] bg-[#F5F5F3] dark:bg-[#101010] px-2.5 py-1.5 rounded-lg truncate max-w-full">
          {value}
        </div>
        <div className="pt-0.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold transition-colors"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? copiedLabel : copyLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
