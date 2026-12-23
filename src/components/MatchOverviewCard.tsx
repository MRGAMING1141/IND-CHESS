import { useState } from 'react';
import { Check, Copy, Download, Share2, Sparkles } from 'lucide-react';
import type { AnalysisReportSummary } from '../chess/types';
import { buildMatchOverviewShareText } from '../chess/analysisShare';
import { CreatorBadge } from './CreatorBadge';

interface MatchOverviewCardProps {
  whiteName: string;
  blackName: string;
  whiteCreatorVerified?: boolean;
  blackCreatorVerified?: boolean;
  result: string;
  resultReason?: string;
  timeControl?: string;
  summary: AnalysisReportSummary;
  compact?: boolean;
  onNotify?: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const STAT_ROWS: Array<{
  key: keyof AnalysisReportSummary['countsTotal'];
  label: string;
  accent: string;
}> = [
  { key: 'brilliant', label: 'Brilliant !!', accent: 'text-[#22D3EE]' },
  { key: 'best', label: 'Best ★', accent: 'text-emerald-400' },
  { key: 'excellent', label: 'Excellent', accent: 'text-[#1F6F50]' },
  { key: 'tricky', label: 'Tricky !?', accent: 'text-[#DFB247]' },
  { key: 'good', label: 'Good', accent: 'text-[#CBD5E1]' },
  { key: 'inaccuracy', label: 'Inaccuracy ?!', accent: 'text-amber-400' },
  { key: 'mistake', label: 'Mistake ?', accent: 'text-orange-400' },
  { key: 'blunder', label: 'Blunder ??', accent: 'text-rose-400' },
];

function drawShareCardPngBlob(input: {
  whiteName: string;
  blackName: string;
  whiteCreatorVerified?: boolean;
  blackCreatorVerified?: boolean;
  result: string;
  resultReason?: string;
  timeControl?: string;
  summary: AnalysisReportSummary;
}): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 880;
      canvas.height = 520;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }

      // Flat #0A1712 background + gold border (aligned with IND Chess palette)
      ctx.fillStyle = '#0A1712';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#DFB247';
      ctx.lineWidth = 4;
      ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

      // Header
      ctx.fillStyle = '#DFB247';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText('IND CHESS · MATCH OVERVIEW', 44, 62);

      ctx.fillStyle = '#9CA3AF';
      ctx.font = '16px system-ui, sans-serif';
      const meta = [input.result, input.timeControl, input.resultReason?.replace(/_/g, ' ')]
        .filter(Boolean)
        .join(' · ');
      ctx.fillText(meta, 44, 90);

      // Players & Accuracy Boxes
      ctx.fillStyle = '#0F241C';
      ctx.fillRect(44, 114, 382, 86);
      ctx.fillRect(454, 114, 382, 86);
      ctx.strokeStyle = 'rgba(226, 190, 98, 0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(44, 114, 382, 86);
      ctx.strokeRect(454, 114, 382, 86);

      ctx.fillStyle = '#FAF5E8';
      ctx.font = 'bold 20px system-ui, sans-serif';
      const wLabel = input.whiteCreatorVerified
        ? `White: ${input.whiteName.slice(0, 15)} ✓`
        : `White: ${input.whiteName.slice(0, 18)}`;
      const bLabel = input.blackCreatorVerified
        ? `Black: ${input.blackName.slice(0, 15)} ✓`
        : `Black: ${input.blackName.slice(0, 18)}`;
      ctx.fillText(wLabel, 62, 148);
      ctx.fillText(bLabel, 472, 148);

      ctx.fillStyle = '#E9C974';
      ctx.font = 'bold 28px monospace';
      ctx.fillText(`${input.summary.whiteAccuracy}% Acc`, 62, 184);
      ctx.fillText(`${input.summary.blackAccuracy}% Acc`, 472, 184);

      // Move Classification Grid (4 cols x 2 rows)
      const items = STAT_ROWS.map((row) => ({
        label: row.label,
        w: input.summary.countsWhite[row.key],
        b: input.summary.countsBlack[row.key],
      }));
      items.forEach((item, idx) => {
        const col = idx % 4;
        const row = Math.floor(idx / 4);
        const x = 44 + col * 200;
        const y = 224 + row * 112;
        ctx.fillStyle = '#0D2019';
        ctx.fillRect(x, y, 186, 94);
        ctx.strokeStyle = 'rgba(226, 190, 98, 0.22)';
        ctx.strokeRect(x, y, 186, 94);

        ctx.fillStyle = '#CBD5E1';
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.fillText(item.label, x + 14, y + 30);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 24px monospace';
        ctx.fillText(`${item.w} / ${item.b}`, x + 14, y + 66);

        ctx.fillStyle = '#8E93A0';
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillText('W / B', x + 14, y + 84);
      });

      ctx.fillStyle = '#1F6F50';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText('Analyze & play your next match on IND Chess', 44, 480);

      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

export function MatchOverviewCard({
  whiteName,
  blackName,
  whiteCreatorVerified = false,
  blackCreatorVerified = false,
  result,
  resultReason,
  timeControl,
  summary,
  compact = false,
  onNotify,
}: MatchOverviewCardProps) {
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);

  const displayWhite = !whiteName || whiteName === '?' ? 'White' : whiteName;
  const displayBlack = !blackName || blackName === '?' ? 'Black' : blackName;

  const shareText = buildMatchOverviewShareText({
    whiteName: displayWhite,
    blackName: displayBlack,
    result,
    resultReason,
    timeControl,
    summary,
  });

  const handleCopyText = async () => {
    try {
      await navigator.clipboard?.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      onNotify?.('Match overview copied to clipboard!', 'success');
    } catch {
      onNotify?.('Copy failed — select and copy manually.', 'error');
    }
  };

  const handleDownloadPng = async () => {
    setSharing(true);
    try {
      const blob = await drawShareCardPngBlob({
        whiteName: displayWhite,
        blackName: displayBlack,
        whiteCreatorVerified,
        blackCreatorVerified,
        result,
        resultReason,
        timeControl,
        summary,
      });
      if (!blob) {
        onNotify?.('Could not generate overview image.', 'error');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ind-chess-overview-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify?.('Match overview card downloaded!', 'success');
    } finally {
      setSharing(false);
    }
  };

  const handleNativeShare = async () => {
    setSharing(true);
    try {
      const blob = await drawShareCardPngBlob({
        whiteName: displayWhite,
        blackName: displayBlack,
        whiteCreatorVerified,
        blackCreatorVerified,
        result,
        resultReason,
        timeControl,
        summary,
      });
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const files =
          blob && typeof File !== 'undefined'
            ? [new File([blob], 'ind-chess-overview.png', { type: 'image/png' })]
            : undefined;
        if (files && navigator.canShare?.({ files })) {
          await navigator.share({
            title: `IND Chess · ${result}`,
            text: shareText,
            files,
          });
          return;
        }
        await navigator.share({
          title: `IND Chess · ${result}`,
          text: shareText,
        });
        return;
      }
      await handleCopyText();
      if (blob) {
        await handleDownloadPng();
      }
    } catch {
      // User dismissed share sheet or fallback needed
      await handleCopyText();
    } finally {
      setSharing(false);
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  return (
    <div
      data-testid="share-overview-card"
      className="rounded-xl border border-[#1F3F32] bg-[#0A1712] text-[#F4F5F7] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#DFB247]">
          <Sparkles size={13} />
          <span>Match Overview</span>
        </div>
        {result && result !== '*' && (
          <div className="text-[11px] font-mono-num text-[#9CA3AF]">
            {result}
          </div>
        )}
      </div>

      {/* Player Accuracies */}
      <div className="grid grid-cols-2 gap-2">
        <div className="p-2.5 rounded-lg bg-[#171717] border border-[#262626]">
          <div className="text-[11px] text-[#9CA3AF] truncate flex items-center gap-1">
            <span className="truncate">{displayWhite}</span>
            {whiteCreatorVerified && <CreatorBadge size={13} className="shrink-0" />}
          </div>
          <div className="font-mono-num text-lg font-extrabold text-[#DFB247] flex items-baseline gap-1.5">
            <span>{summary.whiteAccuracy}%</span>
            <span className="text-[10px] font-normal text-[#9CA3AF]">Accuracy</span>
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-[#171717] border border-[#262626]">
          <div className="text-[11px] text-[#9CA3AF] truncate flex items-center gap-1">
            <span className="truncate">{displayBlack}</span>
            {blackCreatorVerified && <CreatorBadge size={13} />}
          </div>
          <div className="font-mono-num text-lg font-extrabold text-[#1F6F50] flex items-baseline gap-1.5">
            <span>{summary.blackAccuracy}%</span>
            <span className="text-[10px] font-normal text-[#9CA3AF]">Accuracy</span>
          </div>
        </div>
      </div>

      {/* Move Quality Breakdown (White vs Black counts — 2-col prevents narrow truncation) */}
      <div className={`grid ${compact ? 'grid-cols-2' : 'grid-cols-2'} gap-1.5`}>
        {STAT_ROWS.map((row) => {
          const wCount = summary.countsWhite[row.key];
          const bCount = summary.countsBlack[row.key];
          return (
            <div
              key={row.key}
              className="px-2.5 py-1.5 rounded-lg bg-[#0D1C16] border border-[#163026] flex items-center justify-between gap-2 text-[11px]"
            >
              <span className={`font-semibold whitespace-nowrap ${row.accent}`}>{row.label}</span>
              <span className="font-mono-num font-bold text-white shrink-0">
                {wCount}/{bCount}
              </span>
            </div>
          );
        })}
      </div>

      {/* Key Highlight Moments */}
      {(summary.bestMoment || summary.biggestBlunder) && (
        <div className="grid grid-cols-1 gap-1.5 text-[11px]">
          {summary.bestMoment && (
            <div className="px-2.5 py-1.5 rounded-lg bg-[#0D1C16] border border-[#262626]">
              <span className="text-[#DFB247] font-bold">Top Move: </span>
              <span className="font-mono-num text-white">
                {summary.bestMoment.moveNumber}.
                {summary.bestMoment.color === 'b' ? '..' : ''} {summary.bestMoment.san}
              </span>
            </div>
          )}
          {summary.biggestBlunder && (
            <div className="px-2.5 py-1.5 rounded-lg bg-[#0D1C16] border border-[#262626]">
              <span className="text-rose-400 font-bold">Critical Miss: </span>
              <span className="font-mono-num text-white">
                {summary.biggestBlunder.moveNumber}.
                {summary.biggestBlunder.color === 'b' ? '..' : ''} {summary.biggestBlunder.san} (
                {summary.biggestBlunder.bestMoveSan} best)
              </span>
            </div>
          )}
        </div>
      )}

      {/* Share Controls (Zero window.open; even 2x2 grid on mobile, min-44px tap targets) */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          data-testid="share-overview-btn"
          disabled={sharing}
          onClick={() => void handleNativeShare()}
          className="sm:flex-1 sm:min-w-[96px] min-h-[42px] px-3 py-2 rounded-lg bg-[#DFB247] hover:bg-[#C99B32] text-[#0A1712] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
        >
          <Share2 size={14} className="shrink-0" />
          <span>Share</span>
        </button>

        <button
          type="button"
          data-testid="copy-overview-btn"
          onClick={() => void handleCopyText()}
          className="min-h-[42px] px-3 py-2 rounded-lg bg-[#12261E] hover:bg-[#262626] border border-[#2E2E2E] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          {copied ? <Check size={14} className="text-emerald-400 shrink-0" /> : <Copy size={14} className="shrink-0" />}
          <span>{copied ? 'Copied!' : 'Copy'}</span>
        </button>

        <button
          type="button"
          data-testid="download-overview-png-btn"
          disabled={sharing}
          onClick={() => void handleDownloadPng()}
          className="min-h-[42px] px-3 py-2 rounded-lg bg-[#12261E] hover:bg-[#262626] border border-[#2E2E2E] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
        >
          <Download size={14} className="shrink-0" />
          <span>PNG</span>
        </button>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[42px] px-3 py-2 rounded-lg bg-[#1F6F50] hover:bg-[#6A8A48] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <span>WhatsApp</span>
        </a>
      </div>
    </div>
  );
}
