import React, { useEffect, useMemo, useState } from 'react';
import type { PieceSymbol } from 'chess.js';
import { Check, Copy, RotateCcw, Trash2, Wand2 } from 'lucide-react';
import {
  boardToFen,
  createEmptyBoard,
  createStartingBoard,
  fenToBoard,
  HARD_POSITION_PRESETS,
  validateCustomPosition,
  type CustomBoardMatrix,
  type CustomBoardPiece,
} from '../chess/customBoardLogic';
import { BOARD_THEMES, type BoardThemeId } from '../chess/types';
import { ChessPieceSvg } from './ChessPieceSvg';

interface PositionEditorProps {
  initialFen?: string;
  boardTheme: BoardThemeId;
  onChangeFen: (fen: string, isValid: boolean) => void;
}

const PALETTE_WHITE: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];
const PALETTE_BLACK: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];

export const PositionEditor: React.FC<PositionEditorProps> = ({
  initialFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  boardTheme,
  onChangeFen,
}) => {
  const [board, setBoard] = useState<CustomBoardMatrix>(() => {
    try {
      return fenToBoard(initialFen).board;
    } catch {
      return createStartingBoard();
    }
  });

  const [turn, setTurn] = useState<'w' | 'b'>(() => {
    try {
      return fenToBoard(initialFen).turn;
    } catch {
      return 'w';
    }
  });

  const [selectedBrush, setSelectedBrush] = useState<CustomBoardPiece | 'trash' | null>(null);
  const [fenInput, setFenInput] = useState(() => boardToFen(board, turn));
  const [copiedFen, setCopiedFen] = useState(false);

  const theme = BOARD_THEMES[boardTheme] ?? BOARD_THEMES.forest;

  // Compute current FEN and validation
  const currentFen = useMemo(() => boardToFen(board, turn), [board, turn]);
  const validation = useMemo(() => validateCustomPosition(currentFen), [currentFen]);

  // Sync to parent on change
  useEffect(() => {
    setFenInput(currentFen);
    onChangeFen(currentFen, validation.valid);
  }, [currentFen, validation.valid, onChangeFen]);

  const handleSquareClick = (r: number, c: number) => {
    const next = board.map((row) => [...row]);
    const existing = next[r][c];

    if (selectedBrush === 'trash') {
      next[r][c] = null;
    } else if (selectedBrush) {
      // Place piece
      next[r][c] = { ...selectedBrush };
    } else if (existing) {
      // If clicking existing piece with no brush, pick it up as active brush and clear square
      setSelectedBrush(existing);
      next[r][c] = null;
    }

    setBoard(next);
  };

  const handleClearBoard = () => {
    setBoard(createEmptyBoard());
  };

  const handleResetStarting = () => {
    setBoard(createStartingBoard());
    setTurn('w');
  };

  const handleLoadPreset = (fen: string, presetTurn: 'w' | 'b') => {
    try {
      const parsed = fenToBoard(fen);
      setBoard(parsed.board);
      setTurn(presetTurn);
    } catch {
      // Ignore
    }
  };

  const handleFenInputChange = (val: string) => {
    setFenInput(val);
    try {
      const parsed = fenToBoard(val);
      setBoard(parsed.board);
      setTurn(parsed.turn);
    } catch {
      // User is typing invalid FEN; wait until complete
    }
  };

  const handleCopyFen = () => {
    navigator.clipboard.writeText(currentFen).then(() => {
      setCopiedFen(true);
      setTimeout(() => setCopiedFen(false), 2000);
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Presets & Controls Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto sm:flex-1">
          <label htmlFor="preset-select" className="shrink-0 text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] flex items-center gap-1">
            <Wand2 size={13} className="text-[#DFB247]" />
            <span>Load Setup:</span>
          </label>
          <select
            id="preset-select"
            defaultValue=""
            onChange={(e) => {
              const p = HARD_POSITION_PRESETS.find((x) => x.id === e.target.value);
              if (p) handleLoadPreset(p.fen, p.turn);
              e.target.value = '';
            }}
            className="min-w-0 flex-1 w-full max-w-full px-2.5 py-1.5 rounded-lg border border-[#E5E5E2] dark:border-[#1F3F32] bg-[#F8F8F6] dark:bg-[#181818] text-xs font-semibold text-[#141518] dark:text-[#F4F5F7] focus:outline-none focus:ring-1 focus:ring-[#DFB247]"
          >
            <option value="" disabled>
              Select Hard Position / Study...
            </option>
            {HARD_POSITION_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.category}] {p.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetStarting}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E5E2] dark:border-[#1F3F32] text-xs font-semibold hover:border-[#DFB247] transition-colors"
          >
            <RotateCcw size={12} />
            <span>Standard Setup</span>
          </button>
          <button
            type="button"
            onClick={handleClearBoard}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E5E2] dark:border-[#1F3F32] text-xs font-semibold hover:border-rose-500 text-rose-600 dark:text-rose-400 transition-colors"
          >
            <Trash2 size={12} />
            <span>Clear Board</span>
          </button>
        </div>
      </div>

      {/* Editor Grid: Piece Palette + Interactive Board */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        {/* Left: Piece Palette */}
        <div className="md:col-span-4 flex flex-col gap-3 p-3 rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-[#F8F8F6] dark:bg-[#141414]">
          <div className="text-xs font-bold text-[#141518] dark:text-[#F4F5F7] flex items-center justify-between">
            <span>Piece Palette</span>
            <span className="text-[11px] font-normal text-[#8E93A0]">Tap piece, then tap square</span>
          </div>

          {/* White Pieces */}
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-bold tracking-wider text-[#8E93A0]">White Pieces</span>
            <div className="grid grid-cols-6 gap-1">
              {PALETTE_WHITE.map((type) => {
                const isSelected = selectedBrush !== 'trash' && selectedBrush?.type === type && selectedBrush?.color === 'w';
                return (
                  <button
                    key={`w-${type}`}
                    type="button"
                    title={`Select White ${type.toUpperCase()}`}
                    onClick={() => setSelectedBrush({ type, color: 'w' })}
                    className={`aspect-square p-1 rounded-lg border flex items-center justify-center transition-all ${
                      isSelected
                        ? 'border-[#DFB247] bg-[#DFB247]/20 shadow-[0_0_8px_rgba(232,180,0,0.3)]'
                        : 'border-[#E5E5E2] dark:border-[#282828] bg-white dark:bg-[#12261E] hover:border-[#DFB247]'
                    }`}
                  >
                    <ChessPieceSvg type={type} color="w" className="w-full h-full" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Black Pieces */}
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-bold tracking-wider text-[#8E93A0]">Black Pieces</span>
            <div className="grid grid-cols-6 gap-1">
              {PALETTE_BLACK.map((type) => {
                const isSelected = selectedBrush !== 'trash' && selectedBrush?.type === type && selectedBrush?.color === 'b';
                return (
                  <button
                    key={`b-${type}`}
                    type="button"
                    title={`Select Black ${type.toUpperCase()}`}
                    onClick={() => setSelectedBrush({ type, color: 'b' })}
                    className={`aspect-square p-1 rounded-lg border flex items-center justify-center transition-all ${
                      isSelected
                        ? 'border-[#DFB247] bg-[#DFB247]/20 shadow-[0_0_8px_rgba(232,180,0,0.3)]'
                        : 'border-[#E5E5E2] dark:border-[#282828] bg-white dark:bg-[#12261E] hover:border-[#DFB247]'
                    }`}
                  >
                    <ChessPieceSvg type={type} color="b" className="w-full h-full" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tools & Active Brush State */}
          <div className="pt-2 border-t border-[#E5E5E2] dark:border-[#242424] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedBrush('trash')}
              className={`flex-1 py-1.5 px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                selectedBrush === 'trash'
                  ? 'border-rose-500 bg-rose-500/20 text-rose-500 font-bold'
                  : 'border-[#E5E5E2] dark:border-[#282828] text-[#8E93A0] hover:text-rose-400'
              }`}
            >
              <Trash2 size={13} />
              <span>Eraser</span>
            </button>

            {selectedBrush && (
              <button
                type="button"
                onClick={() => setSelectedBrush(null)}
                className="py-1.5 px-2.5 rounded-lg border border-[#E5E5E2] dark:border-[#282828] text-xs font-semibold text-[#52555E] dark:text-[#8E93A0] hover:text-[#141518] dark:hover:text-white"
              >
                Deselect
              </button>
            )}
          </div>

          {/* Turn to Move Selector */}
          <div className="pt-2 border-t border-[#E5E5E2] dark:border-[#242424] space-y-1.5">
            <span className="text-[10px] uppercase font-bold tracking-wider text-[#8E93A0]">Side to Move First</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTurn('w')}
                className={`py-1.5 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                  turn === 'w'
                    ? 'border-[#DFB247] bg-[#DFB247]/20 text-[#B58900] dark:text-[#DFB247] font-bold'
                    : 'border-[#E5E5E2] dark:border-[#282828] text-[#8E93A0]'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-white border border-black/40" />
                <span>White to move</span>
              </button>
              <button
                type="button"
                onClick={() => setTurn('b')}
                className={`py-1.5 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                  turn === 'b'
                    ? 'border-[#DFB247] bg-[#DFB247]/20 text-[#B58900] dark:text-[#DFB247] font-bold'
                    : 'border-[#E5E5E2] dark:border-[#282828] text-[#8E93A0]'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#181818] border border-white/40" />
                <span>Black to move</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Interactive 8x8 Board */}
        <div className="md:col-span-8 flex flex-col items-center gap-2">
          <div className="w-full max-w-[340px] sm:max-w-[380px] aspect-square rounded-xl overflow-hidden ring-1 ring-black/20 dark:ring-white/10 shadow-xl grid grid-cols-8 grid-rows-8 touch-manipulation select-none">
            {board.flatMap((row, r) =>
              row.map((cell, c) => {
                const isLight = (r + c) % 2 === 0;
                return (
                  <div
                    key={`${r}-${c}`}
                    onClick={() => handleSquareClick(r, c)}
                    style={{ backgroundColor: isLight ? theme.light : theme.dark }}
                    className="relative flex items-center justify-center cursor-pointer hover:brightness-110 active:brightness-95 transition-all"
                  >
                    {/* Rank and File Labels on borders */}
                    {c === 0 && (
                      <span className="absolute top-0.5 left-1 text-[9px] font-bold font-mono opacity-50 select-none">
                        {8 - r}
                      </span>
                    )}
                    {r === 7 && (
                      <span className="absolute bottom-0.5 right-1 text-[9px] font-bold font-mono opacity-50 select-none">
                        {String.fromCharCode(97 + c)}
                      </span>
                    )}
                    {cell && (
                      <ChessPieceSvg type={cell.type} color={cell.color} className="w-[82%] h-[82%] drop-shadow" />
                    )}
                  </div>
                );
              }),
            )}
          </div>

          {/* Real-time Validation Status */}
          <div className="w-full max-w-[380px] flex items-center justify-between text-xs px-1">
            {validation.valid ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                <Check size={14} />
                Legal position · Ready to play
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium truncate">
                ⚠ {validation.error}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* FEN Input & Copy Bar */}
      <div className="p-3 rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-[#F8F8F6] dark:bg-[#141414] space-y-1.5">
        <div className="flex items-center justify-between text-xs font-semibold">
          <label htmlFor="fen-input" className="text-[#52555E] dark:text-[#9CA3AF]">
            FEN Position String
          </label>
          <button
            type="button"
            onClick={handleCopyFen}
            className="inline-flex items-center gap-1 text-[11px] text-[#B58900] dark:text-[#DFB247] hover:underline"
          >
            {copiedFen ? <Check size={12} /> : <Copy size={12} />}
            <span>{copiedFen ? 'Copied!' : 'Copy FEN'}</span>
          </button>
        </div>
        <input
          id="fen-input"
          type="text"
          value={fenInput}
          onChange={(e) => handleFenInputChange(e.target.value)}
          placeholder="Paste or edit FEN (e.g. 1K1R4/4P3/8/...)"
          className="w-full px-3 py-1.5 font-mono text-xs rounded-lg border border-[#E5E5E2] dark:border-[#1F3F32] bg-white dark:bg-[#1B1B1B] text-[#141518] dark:text-[#F4F5F7] focus:outline-none focus:ring-1 focus:ring-[#DFB247]"
        />
      </div>
    </div>
  );
};
