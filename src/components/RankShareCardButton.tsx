import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { buildRankCardData } from '../chess/shareCard';

interface RankShareCardButtonProps {
  displayName: string;
  username: string;
  rating: number;
  highestRating: number;
  wins: number;
  losses: number;
  draws: number;
  puzzlesSolved: number;
  puzzleRating: number;
  onNotify?: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

function drawRankCardPngBlob(data: ReturnType<typeof buildRankCardData>): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 880;
      canvas.height = 480;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }

      // Rich emerald-slate background with double brass frame
      const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      bg.addColorStop(0, '#0B1C16');
      bg.addColorStop(1, '#07120E');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = '#DFB247';
      ctx.lineWidth = 4;
      ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);
      ctx.strokeStyle = 'rgba(223, 178, 71, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);

      // Eyebrow
      ctx.fillStyle = '#DFB247';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText('IND CHESS · PLAYER RANK CARD', 54, 72);

      // Player Name & Handle
      ctx.fillStyle = '#FAF5E8';
      ctx.font = 'bold 42px Georgia, serif';
      ctx.fillText(data.displayName.slice(0, 22), 54, 134);

      ctx.fillStyle = '#A9B8B0';
      ctx.font = '600 20px monospace';
      ctx.fillText(`@${data.username}  ·  ${data.tierLabel}`, 54, 168);

      // Rating spotlight box
      ctx.fillStyle = '#11261E';
      ctx.fillRect(54, 200, 260, 152);
      ctx.strokeStyle = 'rgba(223, 178, 71, 0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(54, 200, 260, 152);

      ctx.fillStyle = '#A9B8B0';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText('CURRENT RATING', 78, 234);

      ctx.fillStyle = '#F2CF6C';
      ctx.font = 'bold 58px monospace';
      ctx.fillText(String(data.rating), 78, 300);

      ctx.fillStyle = '#DCE4DF';
      ctx.font = '600 16px monospace';
      ctx.fillText(`Peak ${data.highestRating} ELO`, 78, 332);

      // Record & Puzzles cards
      const boxes = [
        {
          x: 334,
          y: 200,
          w: 238,
          title: 'MATCH RECORD',
          value: `${data.wins}-${data.losses}-${data.draws}`,
          sub: `${data.winRatePct}% score rate`,
        },
        {
          x: 590,
          y: 200,
          w: 236,
          title: 'TACTICS PUZZLES',
          value: String(data.puzzlesSolved),
          sub: `${data.puzzleRating} puzzle rating`,
        },
      ];
      for (const b of boxes) {
        ctx.fillStyle = '#0E2019';
        ctx.fillRect(b.x, b.y, b.w, 152);
        ctx.strokeStyle = 'rgba(223, 178, 71, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(b.x, b.y, b.w, 152);

        ctx.fillStyle = '#9CB0A6';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.fillText(b.title, b.x + 22, b.y + 34);

        ctx.fillStyle = '#FAF5E8';
        ctx.font = 'bold 40px monospace';
        ctx.fillText(b.value, b.x + 22, b.y + 98);

        ctx.fillStyle = '#A9B8B0';
        ctx.font = '500 15px system-ui, sans-serif';
        ctx.fillText(b.sub, b.x + 22, b.y + 130);
      }

      // Footer
      ctx.fillStyle = '#4EC290';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText('indchess.vercel.app · Play. Learn. Compete.', 54, 418);

      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

export function RankShareCardButton(props: RankShareCardButtonProps) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function handleShare() {
    if (busy) return;
    setBusy(true);
    try {
      const data = buildRankCardData(props);
      const blob = await drawRankCardPngBlob(data);
      const filename = `ind-chess-rank-${data.username}.png`;

      if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          const file = new File([blob], filename, { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: `${data.displayName} on IND Chess`,
              text: data.shareText,
              files: [file],
            });
            setDone(true);
            props.onNotify?.('Rank card shared!', 'success');
            window.setTimeout(() => setDone(false), 2000);
            return;
          }
        } catch {
          // User canceled or native share unsupported — fall through to download
        }
      }

      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }

      try {
        await navigator.clipboard?.writeText(data.shareText);
      } catch {
        // Clipboard unavailable
      }

      setDone(true);
      props.onNotify?.('Rank card downloaded & caption copied!', 'success');
      window.setTimeout(() => setDone(false), 2200);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      data-testid="share-rank-card-btn"
      disabled={busy}
      onClick={() => void handleShare()}
      className="ind-btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
    >
      {done ? <Check size={14} className="text-emerald-500" /> : <Share2 size={14} />}
      <span>{done ? 'Saved!' : 'Share Rank Card'}</span>
    </button>
  );
}
