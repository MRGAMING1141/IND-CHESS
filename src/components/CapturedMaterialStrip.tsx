import React from 'react';
import { groupCapturedPieces, type StandardPiece } from '../chess/material';

const PIECE_GLYPHS: Record<StandardPiece, string> = {
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

interface CapturedMaterialStripProps {
  /** Array of enemy pieces captured by this player */
  captured: StandardPiece[];
  /** Net point lead (> 0 shows e.g. +3) */
  advantage: number;
  /** Which color the captured enemy pieces belonged to */
  capturedColor: 'w' | 'b';
  testId?: string;
}

/**
 * Compact captured-pieces strip with net material advantage badge (+3).
 * Safe on narrow 390px mobile headers with crisp visual separation.
 */
export const CapturedMaterialStrip = React.memo(function CapturedMaterialStrip({
  captured,
  advantage,
  capturedColor,
  testId,
}: CapturedMaterialStripProps) {
  const groups = groupCapturedPieces(captured);
  if (groups.length === 0 && advantage <= 0) return null;

  return (
    <div
      data-testid={testId}
      className="inline-flex items-center gap-1 min-w-0 flex-wrap text-[11px] leading-none mt-0.5"
      aria-label={
        advantage > 0
          ? `Captured pieces, plus ${advantage} material advantage`
          : 'Captured pieces'
      }
    >
      {groups.map(({ piece, count }) => (
        <span
          key={piece}
          className={`inline-flex items-center font-semibold tracking-tight ${
            capturedColor === 'w'
              ? 'text-[#374151] dark:text-[#E5E7EB]'
              : 'text-[#6B7280] dark:text-[#9CA3AF]'
          }`}
        >
          <span className="text-[13px] leading-none" aria-hidden="true">
            {PIECE_GLYPHS[piece]}
          </span>
          {count > 1 && <span className="font-mono-num text-[10px] ml-0.5">{count}</span>}
        </span>
      ))}
      {advantage > 0 && (
        <span className="font-mono-num font-bold text-[#B58900] dark:text-[#E8B400] ml-0.5">
          +{advantage}
        </span>
      )}
    </div>
  );
});
