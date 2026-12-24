import { useState } from 'react';
import { ImageDown, Share2 } from 'lucide-react';
import { buildMatchShareCardData, type MatchShareCardInput } from '../chess/matchShareCard';

interface MatchShareCardButtonProps extends MatchShareCardInput {
  onNotify: (text: string, tone?: 'info' | 'success' | 'error') => void;
  label?: string;
}

export function MatchShareCardButton({
  onNotify,
  label = 'Share Match Card',
  ...input
}: MatchShareCardButtonProps) {
  const [busy, setBusy] = useState(false);

  async function renderPngBlob(): Promise<Blob | null> {
    const data = buildMatchShareCardData(input);
    const canvas = document.createElement('canvas');
    canvas.width = 880;
    canvas.height = 520;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Deep emerald heritage backdrop
    const bg = ctx.createLinearGradient(0, 0, 880, 520);
    bg.addColorStop(0, '#07140F');
    bg.addColorStop(0.55, '#0F2A20');
    bg.addColorStop(1, '#081812');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 880, 520);

    // Subtle brass double frame
    ctx.strokeStyle = 'rgba(223, 178, 71, 0.52)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 832, 472);
    ctx.strokeStyle = 'rgba(223, 178, 71, 0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(36, 36, 808, 448);

    // Header
    ctx.fillStyle = '#F2CF6C';
    ctx.font = '700 20px Georgia, serif';
    ctx.fillText('IND CHESS · MATCH SUMMARY', 62, 86);

    // Headline & Result
    ctx.fillStyle = '#FAF5E8';
    ctx.font = '700 46px Georgia, serif';
    ctx.fillText(data.headline, 62, 162);

    ctx.fillStyle = '#F2CF6C';
    ctx.font = '700 48px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(data.resultLabel, 818, 162);
    ctx.textAlign = 'left';

    // Brass divider
    ctx.fillStyle = 'rgba(223, 178, 71, 0.45)';
    ctx.fillRect(62, 194, 756, 2);

    // Players
    ctx.fillStyle = '#FAF5E8';
    ctx.font = '600 26px system-ui, sans-serif';
    ctx.fillText(`${data.whiteName}  vs  ${data.blackName}`, 62, 248);

    ctx.fillStyle = '#C8BFA2';
    ctx.font = '500 19px system-ui, sans-serif';
    ctx.fillText(data.subtitle, 62, 286);

    ctx.fillStyle = '#4EC290';
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillText(data.openingLabel, 62, 326);

    // Stats block
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(62, 362, 756, 86);
    ctx.strokeStyle = 'rgba(223, 178, 71, 0.25)';
    ctx.strokeRect(62, 362, 756, 86);

    ctx.fillStyle = '#FAF5E8';
    ctx.font = '700 24px ui-monospace, monospace';
    ctx.fillText(data.statsLine, 88, 414);

    ctx.fillStyle = '#A9B8B0';
    ctx.font = '500 15px system-ui, sans-serif';
    ctx.fillText('indchess.vercel.app', 62, 476);

    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/png'),
    );
  }

  async function handleShare() {
    setBusy(true);
    try {
      const data = buildMatchShareCardData(input);
      const blob = await renderPngBlob();
      if (!blob) {
        onNotify('Could not generate match card image.', 'error');
        return;
      }
      const file = new File([blob], 'ind-chess-match.png', { type: 'image/png' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `IND Chess · ${data.headline}`,
          text: data.shareText,
          files: [file],
        });
        onNotify('Match card shared!', 'success');
        return;
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ind-chess-match.png';
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Match card PNG downloaded!', 'success');
    } catch {
      onNotify('Share cancelled or unavailable.', 'info');
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      data-testid="share-match-card-btn"
      disabled={busy}
      onClick={() => void handleShare()}
      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#C9971F]/55 dark:border-[#DFB247]/45 bg-[#DFB247]/15 hover:bg-[#DFB247]/25 text-[#7A5608] dark:text-[#F6D67B] text-xs font-bold whitespace-nowrap disabled:opacity-50 cursor-pointer"
    >
      {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
        <Share2 size={13} />
      ) : (
        <ImageDown size={13} />
      )}
      <span>{busy ? 'Generating…' : label}</span>
    </button>
  );
}
