import React from 'react';
import type { PieceSymbol } from 'chess.js';
import type { PieceColor, PieceStyleId } from '../chess/types';
import { ChessPieceSvg } from './ChessPieceSvg';

export interface PieceProps {
  square: string;
  type: PieceSymbol;
  color: PieceColor;
  pieceStyle: PieceStyleId;
  cartoonOutline?: boolean;
  draggable: boolean;
  isHidden?: boolean;
  isAnimating?: boolean;
  blunderShake?: boolean;
  registerPieceRef?: (square: string, node: HTMLDivElement | null) => void;
}

/**
 * Memoized chess piece wrapper. Uses GPU compositor transform only (`piece-gpu`)
 * and hides original piece (`opacity: 0`) during active pointer drag so only the
 * single drag layer renders the moving piece.
 */
export const Piece = React.memo(function Piece({
  square,
  type,
  color,
  pieceStyle,
  cartoonOutline = false,
  draggable,
  isHidden = false,
  isAnimating = false,
  blunderShake = false,
  registerPieceRef,
}: PieceProps) {
  const handleRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (registerPieceRef) registerPieceRef(square, node);
    },
    [registerPieceRef, square],
  );

  return (
    <div
      ref={registerPieceRef ? handleRef : undefined}
      style={isHidden ? { opacity: 0 } : undefined}
      className={`w-full h-full flex items-center justify-center piece-gpu pointer-events-none select-none ${
        isAnimating ? 'z-20' : 'z-[1]'
      } ${blunderShake ? 'reel-blunder-shake-x' : ''} ${
        draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
      }`}
    >
      <ChessPieceSvg
        type={type}
        color={color}
        pieceStyle={pieceStyle}
        cartoonOutline={cartoonOutline}
      />
    </div>
  );
});
