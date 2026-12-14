import { useMemo, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { BOARD_THEMES, type BoardThemeId, type PieceColor } from '../chess/types';
import {
  getAttackedKingSquares,
  getCustomLegalMoves,
  squareToCoords,
  type CustomGameState,
} from '../chess/customRules';
import { ChessPieceSvg } from './ChessPieceSvg';

const FILES = 'abcdefgh';

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

interface ChessBoardProps {
  fen: string;
  customState?: CustomGameState | null;
  orientation?: 'white' | 'black';
  boardTheme?: BoardThemeId;
  showCoordinates?: boolean;
  interactive?: boolean;
  allowedColor?: PieceColor | 'both';
  lastMove?: { from: string; to: string } | null;
  hintMove?: { from: string; to: string } | null;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
}

export function ChessBoard({
  fen,
  customState = null,
  orientation = 'white',
  boardTheme = 'forest',
  showCoordinates = true,
  interactive = true,
  allowedColor = 'both',
  lastMove = null,
  hintMove = null,
  onMove,
}: ChessBoardProps) {
  const [selected, setSelected] = useState<Square | null>(null);
  const [dragFrom, setDragFrom] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: PieceColor;
  } | null>(null);

  const chess = useMemo(() => (customState ? null : new Chess(fen)), [fen, customState]);
  const theme = BOARD_THEMES[boardTheme] ?? BOARD_THEMES.forest;

  const isBoardGameOver = customState ? customState.result !== '*' : Boolean(chess?.isGameOver());
  const currentTurn: PieceColor = customState ? customState.turn : chess ? chess.turn() : 'w';

  const getPieceAt = (sq: Square): { type: PieceSymbol; color: PieceColor } | null => {
    if (customState) {
      const { r, c } = squareToCoords(sq);
      return customState.board[r]?.[c] ?? null;
    }
    return chess?.get(sq) ?? null;
  };

  const canMoveSide = (color: PieceColor): boolean => {
    if (!interactive || isBoardGameOver) return false;
    if (currentTurn !== color) return false;
    return allowedColor === 'both' || allowedColor === color;
  };

  const activeSquare = dragFrom ?? selected;
  const legalTargets = useMemo(() => {
    if (!activeSquare) return new Set<Square>();
    if (customState) {
      const moves = getCustomLegalMoves(customState, activeSquare);
      return new Set(moves.map((m) => m.to));
    }
    if (!chess) return new Set<Square>();
    const moves = chess.moves({ square: activeSquare, verbose: true });
    return new Set(moves.map((m) => m.to));
  }, [chess, customState, activeSquare]);

  const checkedKingSquares = useMemo(() => {
    if (customState) {
      return new Set<Square>(getAttackedKingSquares(customState, customState.turn));
    }
    if (!chess || !chess.inCheck()) return new Set<Square>();
    const turn = chess.turn();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === turn) {
          return new Set<Square>([cell.square]);
        }
      }
    }
    return new Set<Square>();
  }, [chess, customState]);

  const squares = useMemo(() => {
    const ranks = orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
    const cols = orientation === 'white' ? [...FILES] : [...FILES].reverse();
    return ranks.flatMap((rank) =>
      cols.map((file) => {
        const sq = `${file}${rank}` as Square;
        const piece = customState
          ? customState.board[8 - rank]?.[FILES.indexOf(file)] ?? null
          : chess?.get(sq) ?? null;
        return {
          square: sq,
          rank,
          file,
          isLight: (rank + FILES.indexOf(file)) % 2 === 0,
          piece,
        };
      }),
    );
  }, [chess, customState, orientation]);

  function attemptMove(from: Square, to: Square) {
    const piece = getPieceAt(from);
    if (!piece || !canMoveSide(piece.color)) {
      setSelected(null);
      return;
    }

    if (customState) {
      const moves = getCustomLegalMoves(customState, from).filter((m) => m.to === to);
      if (moves.length === 0) {
        setSelected(null);
        return;
      }
      if (moves.some((m) => m.promotion)) {
        setPendingPromotion({ from, to, color: piece.color });
        setSelected(null);
        setDragFrom(null);
        return;
      }
      setSelected(null);
      setDragFrom(null);
      onMove(from, to);
      return;
    }

    if (!chess) return;
    const moves = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (moves.length === 0) {
      setSelected(null);
      return;
    }
    if (moves.some((m) => m.promotion)) {
      setPendingPromotion({ from, to, color: piece.color });
      setSelected(null);
      setDragFrom(null);
      return;
    }
    setSelected(null);
    setDragFrom(null);
    onMove(from, to);
  }

  function handleSquareClick(square: Square) {
    if (!interactive || isBoardGameOver) return;
    if (selected && legalTargets.has(square)) {
      attemptMove(selected, square);
      return;
    }
    if (selected === square) {
      setSelected(null);
      return;
    }
    const piece = getPieceAt(square);
    if (piece && canMoveSide(piece.color)) {
      setSelected(square);
    } else {
      setSelected(null);
    }
  }

  return (
    <div className="relative w-full aspect-square rounded-xl overflow-hidden border border-[#CFD8CB] dark:border-[#2E3C34] shadow-sm select-none">
      <div
        className="grid grid-cols-8 grid-rows-8 w-full h-full touch-manipulation"
        role="grid"
        aria-label="Chessboard"
        data-testid="chessboard"
      >
        {squares.map(({ square, rank, file, isLight, piece }) => {
          const isSelected = selected === square;
          const isLast = lastMove?.from === square || lastMove?.to === square;
          const isHint = hintMove?.from === square || hintMove?.to === square;
          const isTarget = legalTargets.has(square);
          const isCheckedKing = checkedKingSquares.has(square);

          let bg = isLight ? theme.light : theme.dark;
          if (isLast) bg = isLight ? theme.lastLight : theme.lastDark;
          if (isSelected) bg = theme.selected;

          const labelColor = isLight ? theme.dark : theme.light;
          const ariaLabel = piece
            ? `${square} ${piece.color === 'w' ? 'white' : 'black'} ${PIECE_NAMES[piece.type]}`
            : `${square} empty`;

          const draggable = Boolean(piece && canMoveSide(piece.color));

          return (
            <button
              key={square}
              type="button"
              role="gridcell"
              aria-label={ariaLabel}
              data-square={square}
              style={{ backgroundColor: bg }}
              onClick={() => handleSquareClick(square)}
              onDragOver={(e) => {
                if (dragFrom && legalTargets.has(square)) {
                  e.preventDefault();
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom && dragFrom !== square) {
                  attemptMove(dragFrom, square);
                }
                setDragFrom(null);
              }}
              className="relative flex items-center justify-center p-0 border-0 aspect-square min-w-0 min-h-0 focus-visible:z-10"
            >
              {isCheckedKing && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(220,38,38,0.72) 0%, rgba(220,38,38,0.34) 55%, rgba(220,38,38,0) 78%)',
                  }}
                />
              )}

              {isHint && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0.5 rounded-sm border-2 border-amber-500/90 pointer-events-none"
                />
              )}

              {piece && (
                <div
                  draggable={draggable}
                  onDragStart={(e) => {
                    if (!draggable) return;
                    setDragFrom(square);
                    setSelected(square);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', square);
                  }}
                  onDragEnd={() => setDragFrom(null)}
                  className={`w-full h-full flex items-center justify-center z-[1] transition-transform duration-100 ${
                    draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
                  }`}
                >
                  <ChessPieceSvg type={piece.type} color={piece.color} />
                </div>
              )}

              {isTarget && !piece && (
                <span
                  aria-hidden="true"
                  className="w-[26%] h-[26%] rounded-full bg-black/22 z-[2] pointer-events-none"
                />
              )}

              {isTarget && piece && (
                <span
                  aria-hidden="true"
                  className="absolute inset-[5%] rounded-full border-[4px] sm:border-[5px] border-black/25 z-[2] pointer-events-none"
                />
              )}

              {showCoordinates && file === (orientation === 'white' ? 'a' : 'h') && (
                <span
                  aria-hidden="true"
                  style={{ color: labelColor }}
                  className="absolute top-0.5 left-1 text-[10px] font-mono-num font-semibold leading-none pointer-events-none"
                >
                  {rank}
                </span>
              )}

              {showCoordinates && rank === (orientation === 'white' ? 1 : 8) && (
                <span
                  aria-hidden="true"
                  style={{ color: labelColor }}
                  className="absolute bottom-0.5 right-1 text-[10px] font-mono-num font-semibold leading-none pointer-events-none"
                >
                  {file}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Pawn Promotion Picker Modal */}
      {pendingPromotion && (
        <div
          className="absolute inset-0 z-20 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-label="Choose promotion piece"
        >
          <div className="rounded-xl border border-[#CFD8CB] dark:border-[#34443B] bg-white dark:bg-[#17201B] p-4 shadow-xl">
            <p className="text-xs font-medium text-[#55635B] dark:text-[#9AA89F] mb-3 text-center">
              Promote pawn to
            </p>
            <div className="grid grid-cols-4 gap-2">
              {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((sym) => (
                <button
                  key={sym}
                  type="button"
                  aria-label={`Promote to ${PIECE_NAMES[sym]}`}
                  onClick={() => {
                    const p = pendingPromotion;
                    setPendingPromotion(null);
                    onMove(p.from, p.to, sym);
                  }}
                  className="w-14 h-14 rounded-lg border border-[#D8DFD5] dark:border-[#2E3C34] bg-[#F6F7F4] dark:bg-[#202C25] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A] flex items-center justify-center transition-colors"
                >
                  <ChessPieceSvg type={sym} color={pendingPromotion.color} className="w-11 h-11" />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="mt-3 w-full py-1.5 text-xs text-[#55635B] dark:text-[#9AA89F] hover:text-[#151E19] dark:hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
