import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PieceSymbol, Square } from 'chess.js';
import { Chess } from 'chess.js';
import {
  ArrowLeftRight,
  Bot,
  Check,
  Copy,
  Lightbulb,
  Loader2,
  Minimize,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ChessBoard } from './ChessBoard';
import {
  buildNotationMovePairs,
  computeCapturedPieces,
  formatClockTime,
  canUndoOfflineMove,
  canRedoOfflineMove,
} from '../chess/fullScreenLogic';
import type { BoardThemeId, GameMode, PieceColor } from '../chess/types';
import type { LocalPreferences } from '../lib/localStore';

export interface FullScreenPassAndPlayProps {
  chess: Chess;
  orientation: 'white' | 'black';
  whiteTimeMs: number;
  blackTimeMs: number;
  isUnlimitedTime: boolean;
  timeControl: string;
  autoFlip: boolean;
  prefs: LocalPreferences;
  isClockPaused: boolean;
  isGameOver: boolean;
  gameResult: { result: string; reason: string; label: string } | null;
  mode?: GameMode;
  humanColor?: PieceColor;
  aiThinking?: boolean;
  botName?: string;
  botElo?: number;
  aiWhiteName?: string;
  aiBlackName?: string;
  aiVsAiRunning?: boolean;
  onToggleAiVsAiRunning?: () => void;
  onHint?: () => void;
  hintMove?: { from: string; to: string } | null;
  evalCp?: number;
  mateIn?: number | null;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  onUndo: () => void;
  onRedo?: () => void;
  canRedo?: boolean;
  onFlipBoard: () => void;
  onToggleAutoFlip: (enabled: boolean) => void;
  onToggleClockPause: () => void;
  onRestartGame: () => void;
  onResign: () => void;
  onDrawAgreement: () => void;
  onExitFullScreen: () => void;
  onUpdatePreferences: (patch: Partial<LocalPreferences>) => void;
  onAnalyzeGame?: (pgn: string) => void;
}

const UNICODE_PIECES: Record<string, string> = {
  p: '♟',
  n: '♞',
  b: '♝',
  r: '♜',
  q: '♛',
  P: '♙',
  N: '♘',
  B: '♗',
  R: '♖',
  Q: '♕',
};

const THEMES: { id: BoardThemeId; label: string }[] = [
  { id: 'forest', label: 'Forest Green' },
  { id: 'walnut', label: 'Warm Walnut' },
  { id: 'slate', label: 'Tournament Slate' },
  { id: 'reel_pink', label: 'Reel Pink' },
  { id: 'obsidian_gold', label: 'Obsidian Gold' },
  { id: 'midnight_indigo', label: 'Midnight Indigo' },
];

export const FullScreenPassAndPlay: React.FC<FullScreenPassAndPlayProps> = ({
  chess,
  orientation,
  whiteTimeMs,
  blackTimeMs,
  isUnlimitedTime,
  timeControl,
  autoFlip,
  prefs,
  isClockPaused,
  isGameOver,
  gameResult,
  mode = 'local',
  humanColor = 'w',
  aiThinking = false,
  botName,
  botElo,
  aiWhiteName,
  aiBlackName,
  aiVsAiRunning = true,
  onToggleAiVsAiRunning,
  onHint,
  hintMove,
  evalCp,
  mateIn,
  onMove,
  onUndo,
  onRedo,
  canRedo = false,
  onFlipBoard,
  onToggleAutoFlip,
  onToggleClockPause,
  onRestartGame,
  onResign,
  onDrawAgreement,
  onExitFullScreen,
  onUpdatePreferences,
  onAnalyzeGame,
}) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [faceToFaceClocks, setFaceToFaceClocks] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const notationScrollRef = useRef<HTMLDivElement | null>(null);

  const turn = chess.turn(); // 'w' | 'b'
  const fen = chess.fen();
  const history = useMemo(() => chess.history(), [fen]);
  const movePairs = useMemo(() => buildNotationMovePairs(history), [history]);
  const captures = useMemo(() => computeCapturedPieces(fen), [fen]);

  // Auto-scroll notation list to latest move
  useEffect(() => {
    if (notationScrollRef.current) {
      notationScrollRef.current.scrollTop = notationScrollRef.current.scrollHeight;
    }
  }, [history.length]);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        onExitFullScreen();
      } else if (e.key === 'ArrowLeft' || e.key === 'z') {
        if (canUndoOfflineMove(history.length, isGameOver)) {
          e.preventDefault();
          onUndo();
        }
      } else if (e.key === 'ArrowRight' || e.key === 'y') {
        if (canRedo && onRedo && !isGameOver) {
          e.preventDefault();
          onRedo();
        }
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        onFlipBoard();
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (mode === 'ai_vs_ai' && onToggleAiVsAiRunning) {
          onToggleAiVsAiRunning();
        } else {
          onToggleClockPause();
        }
      } else if (e.key === 'h' || e.key === 'H') {
        if (mode === 'ai' && onHint && !isGameOver && turn === humanColor && !aiThinking) {
          e.preventDefault();
          onHint();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [history.length, isGameOver, canRedo, onUndo, onRedo, onFlipBoard, onToggleClockPause, onExitFullScreen, mode, onToggleAiVsAiRunning, onHint, turn, humanColor, aiThinking]);

  const handleCopyPgn = () => {
    const pgn = chess.pgn();
    if (!pgn) return;
    navigator.clipboard.writeText(pgn).then(() => {
      setCopiedPgn(true);
      setTimeout(() => setCopiedPgn(false), 2000);
    });
  };

  const isWhiteTop = orientation === 'black';
  const topColor: PieceColor = isWhiteTop ? 'w' : 'b';
  const bottomColor: PieceColor = isWhiteTop ? 'b' : 'w';

  const topTime = isWhiteTop ? whiteTimeMs : blackTimeMs;
  const bottomTime = isWhiteTop ? blackTimeMs : whiteTimeMs;

  const topIsTurn = turn === topColor && !isGameOver && !isClockPaused;
  const bottomIsTurn = turn === bottomColor && !isGameOver && !isClockPaused;

  const isTopBot = mode === 'ai_vs_ai' || (mode === 'ai' && topColor !== humanColor);
  const isBottomBot = mode === 'ai_vs_ai' || (mode === 'ai' && bottomColor !== humanColor);

  const topName = useMemo(() => {
    if (mode === 'ai_vs_ai') return isWhiteTop ? (aiWhiteName || 'Stockfish White') : (aiBlackName || 'Stockfish Black');
    if (mode === 'ai') return isTopBot ? (botName || 'Computer') : 'You';
    return isWhiteTop ? 'White' : 'Black';
  }, [mode, isWhiteTop, isTopBot, botName, aiWhiteName, aiBlackName]);

  const bottomName = useMemo(() => {
    if (mode === 'ai_vs_ai') return !isWhiteTop ? (aiWhiteName || 'Stockfish White') : (aiBlackName || 'Stockfish Black');
    if (mode === 'ai') return isBottomBot ? (botName || 'Computer') : 'You';
    return !isWhiteTop ? 'White' : 'Black';
  }, [mode, isWhiteTop, isBottomBot, botName, aiWhiteName, aiBlackName]);

  const allowedColorProp: PieceColor | 'both' | undefined = useMemo(() => {
    if (mode === 'ai_vs_ai') return undefined;
    if (mode === 'ai') return humanColor;
    return 'both';
  }, [mode, humanColor]);

  const topCaptures = isWhiteTop ? captures.blackCaptures : captures.whiteCaptures;
  const bottomCaptures = isWhiteTop ? captures.whiteCaptures : captures.blackCaptures;

  const topMaterialLead = isWhiteTop ? captures.materialScore : -captures.materialScore;
  const bottomMaterialLead = isWhiteTop ? -captures.materialScore : captures.materialScore;

  return (
    <div
      data-testid="fullscreen-pass-and-play"
      className="fixed inset-0 z-50 bg-[#0F0F0F] text-[#F4F5F7] flex flex-col md:flex-row overflow-hidden select-none font-sans"
    >
      {/* Main Board Stage */}
      <div className="flex-1 flex flex-col items-center justify-between p-2 sm:p-4 min-h-0 relative">
        {/* Top Floating Control Bar */}
        <div className="w-full max-w-2xl flex items-center justify-between gap-2 px-2 py-1 text-xs shrink-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#222222] text-[#B58900] dark:text-[#E8B400] font-semibold text-[11px] tracking-wide uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E8B400] animate-pulse" />
              {mode === 'ai'
                ? `Computer (${botName || 'AI'})`
                : mode === 'ai_vs_ai'
                  ? 'AI vs AI Exhibition'
                  : 'Pass & Play 1v1'}
            </span>
            <span className="text-[#8E93A0] hidden sm:inline">· {timeControl}</span>
            {evalCp !== undefined && !isGameOver && (
              <span
                className={`font-mono text-xs px-2 py-0.5 rounded font-bold ${
                  evalCp >= 50
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : evalCp <= -50
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-[#242424] text-gray-300'
                }`}
              >
                {mateIn ? `M${mateIn}` : `${evalCp > 0 ? '+' : ''}${(evalCp / 100).toFixed(1)}`}
              </span>
            )}
            {isClockPaused && !isGameOver && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[11px]">
                <Pause size={11} /> PAUSED
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={mode === 'ai_vs_ai' && onToggleAiVsAiRunning ? onToggleAiVsAiRunning : onToggleClockPause}
              title={
                mode === 'ai_vs_ai'
                  ? aiVsAiRunning
                    ? 'Pause Exhibition Engine (Space)'
                    : 'Resume Exhibition Engine (Space)'
                  : isClockPaused
                    ? 'Resume match clock (Space)'
                    : 'Pause match clock (Space)'
              }
              className={`p-1.5 rounded-lg border transition-colors ${
                (mode === 'ai_vs_ai' ? !aiVsAiRunning : isClockPaused)
                  ? 'bg-[#E8B400] text-[#0F0F0F] border-[#E8B400]'
                  : 'bg-[#1C1C1C] border-[#2C2C2C] text-[#C4C7CF] hover:text-white'
              }`}
            >
              {(mode === 'ai_vs_ai' ? !aiVsAiRunning : isClockPaused) ? <Play size={14} /> : <Pause size={14} />}
            </button>
            <button
              type="button"
              onClick={() => setIsSidebarOpen((v) => !v)}
              title={isSidebarOpen ? 'Hide controls sidebar' : 'Show controls sidebar'}
              className="p-1.5 rounded-lg bg-[#1C1C1C] border border-[#2C2C2C] text-[#C4C7CF] hover:text-white transition-colors"
            >
              {isSidebarOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
            </button>
            <button
              type="button"
              onClick={onExitFullScreen}
              title="Exit Fullscreen (Esc)"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#242424] hover:bg-[#323232] text-xs font-semibold text-white transition-colors border border-[#3A3A3A]"
            >
              <Minimize size={13} />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>

        {/* Top Player Strip */}
        <div
          className={`w-full max-w-2xl px-2 py-1.5 rounded-xl transition-all duration-200 flex items-center justify-between gap-3 ${
            topIsTurn ? 'bg-[#1C1C1C] ring-1 ring-[#E8B400]/40' : 'bg-transparent'
          } ${faceToFaceClocks ? 'rotate-180 origin-center' : ''}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-3.5 h-3.5 rounded-full border border-black/40 shadow-sm shrink-0 ${
                isWhiteTop ? 'bg-white' : 'bg-[#181818] border-white/20'
              }`}
            />
            <div className="min-w-0">
              <div className="text-sm font-bold flex items-center gap-2 truncate">
                {isTopBot && <Bot size={14} className="text-[#E8B400] shrink-0" />}
                <span>{topName}</span>
                {isTopBot && botElo && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#2A2A2A] text-[#9CA3AF] font-mono">
                    {botElo}
                  </span>
                )}
                {isTopBot && aiThinking && topIsTurn ? (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-semibold flex items-center gap-1">
                    <Loader2 size={9} className="animate-spin" /> Thinking...
                  </span>
                ) : topIsTurn ? (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#E8B400]/20 text-[#E8B400] font-semibold uppercase">
                    Turn
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#8E93A0] min-h-[16px]">
                {topCaptures.length > 0 && (
                  <span className="font-mono text-sm tracking-tight text-white/80">
                    {topCaptures.map((p, idx) => (
                      <span key={idx}>{UNICODE_PIECES[p] || p}</span>
                    ))}
                  </span>
                )}
                {topMaterialLead > 0 && (
                  <span className="text-[11px] font-bold text-[#E8B400]">+{topMaterialLead}</span>
                )}
              </div>
            </div>
          </div>

          <div
            className={`px-3 py-1 rounded-xl font-mono-num text-lg sm:text-xl font-bold tracking-tight transition-all shrink-0 ${
              topIsTurn
                ? 'bg-[#E8B400] text-[#0F0F0F] shadow-[0_0_15px_rgba(232,180,0,0.3)]'
                : 'bg-[#1E1E1E] text-[#9CA3AF] border border-[#2D2D2D]'
            }`}
          >
            {formatClockTime(topTime, isUnlimitedTime)}
          </div>
        </div>

        {/* Center: Responsive Chess Board */}
        <div className="flex-1 w-full flex items-center justify-center p-1 sm:p-2 min-h-0">
          <div className="w-full max-w-[min(100vw-24px,calc(100vh-175px))] md:max-w-[min(calc(100vw-360px),calc(100vh-160px))] aspect-square">
            <ChessBoard
              fen={fen}
              orientation={orientation}
              boardTheme={prefs.boardTheme}
              pieceStyle={prefs.pieceStyle}
              animationStyle={prefs.pieceAnimation}
              animationPack={prefs.animationPack}
              showCoordinates={prefs.showCoordinates}
              interactive={!isGameOver && !isClockPaused && mode !== 'ai_vs_ai' && (!aiThinking || mode !== 'ai')}
              allowedColor={allowedColorProp}
              reelContext={mode === 'local' ? 'local' : 'analysis'}
              reelMode={prefs.reelMode}
              reelSpeed={prefs.reelSpeed}
              hintMove={hintMove}
              onMove={onMove}
            />
          </div>
        </div>

        {/* Bottom Player Strip */}
        <div
          className={`w-full max-w-2xl px-2 py-1.5 rounded-xl transition-all duration-200 flex items-center justify-between gap-3 ${
            bottomIsTurn ? 'bg-[#1C1C1C] ring-1 ring-[#E8B400]/40' : 'bg-transparent'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-3.5 h-3.5 rounded-full border border-black/40 shadow-sm shrink-0 ${
                !isWhiteTop ? 'bg-white' : 'bg-[#181818] border-white/20'
              }`}
            />
            <div className="min-w-0">
              <div className="text-sm font-bold flex items-center gap-2 truncate">
                {isBottomBot && <Bot size={14} className="text-[#E8B400] shrink-0" />}
                <span>{bottomName}</span>
                {isBottomBot && botElo && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#2A2A2A] text-[#9CA3AF] font-mono">
                    {botElo}
                  </span>
                )}
                {isBottomBot && aiThinking && bottomIsTurn ? (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-semibold flex items-center gap-1">
                    <Loader2 size={9} className="animate-spin" /> Thinking...
                  </span>
                ) : bottomIsTurn ? (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#E8B400]/20 text-[#E8B400] font-semibold uppercase">
                    Turn
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#8E93A0] min-h-[16px]">
                {bottomCaptures.length > 0 && (
                  <span className="font-mono text-sm tracking-tight text-white/80">
                    {bottomCaptures.map((p, idx) => (
                      <span key={idx}>{UNICODE_PIECES[p] || p}</span>
                    ))}
                  </span>
                )}
                {bottomMaterialLead > 0 && (
                  <span className="text-[11px] font-bold text-[#E8B400]">+{bottomMaterialLead}</span>
                )}
              </div>
            </div>
          </div>

          <div
            className={`px-3 py-1 rounded-xl font-mono-num text-lg sm:text-xl font-bold tracking-tight transition-all shrink-0 ${
              bottomIsTurn
                ? 'bg-[#E8B400] text-[#0F0F0F] shadow-[0_0_15px_rgba(232,180,0,0.3)]'
                : 'bg-[#1E1E1E] text-[#9CA3AF] border border-[#2D2D2D]'
            }`}
          >
            {formatClockTime(bottomTime, isUnlimitedTime)}
          </div>
        </div>

        {/* Floating Quick Navigation Dock */}
        <div className="w-full max-w-2xl px-2 py-1.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndoOfflineMove(history.length, isGameOver) || aiThinking}
              title="Undo Move (← or Z)"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1C1C1C] hover:bg-[#282828] border border-[#2C2C2C] text-xs font-semibold text-white disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <RotateCcw size={13} />
              <span>Back Move</span>
            </button>

            {canRedo && onRedo && (
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedoOfflineMove(1, isGameOver) || aiThinking}
                title="Redo Move (→ or Y)"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1C1C1C] hover:bg-[#282828] border border-[#2C2C2C] text-xs font-semibold text-white transition-colors"
              >
                <RotateCw size={13} />
                <span>Forward</span>
              </button>
            )}

            {mode === 'ai' && onHint && (
              <button
                type="button"
                onClick={onHint}
                disabled={isGameOver || turn !== humanColor || aiThinking}
                title="Get Engine Hint (H)"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1C1C1C] hover:bg-[#282828] border border-[#2C2C2C] text-xs font-semibold text-[#E8B400] disabled:opacity-30 disabled:pointer-events-none transition-colors"
              >
                <Lightbulb size={13} />
                <span>Hint</span>
              </button>
            )}

            {mode === 'ai_vs_ai' && onToggleAiVsAiRunning && (
              <button
                type="button"
                onClick={onToggleAiVsAiRunning}
                title={aiVsAiRunning ? 'Pause Engine Exhibition (Space)' : 'Resume Engine Exhibition (Space)'}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold transition-colors shadow-sm"
              >
                {aiVsAiRunning ? <Pause size={13} /> : <Play size={13} />}
                <span>{aiVsAiRunning ? 'Pause' : 'Play'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onFlipBoard}
              title="Flip Board 180° (F)"
              className="p-1.5 rounded-lg bg-[#1C1C1C] hover:bg-[#282828] border border-[#2C2C2C] text-[#C4C7CF] hover:text-white transition-colors"
            >
              <ArrowLeftRight size={14} />
            </button>

            {mode === 'local' && (
              <button
                type="button"
                onClick={() => setFaceToFaceClocks((f) => !f)}
                title="Invert opponent clock for face-to-face table play"
                className={`p-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                  faceToFaceClocks
                    ? 'bg-[#E8B400]/20 border-[#E8B400] text-[#E8B400]'
                    : 'bg-[#1C1C1C] border-[#2C2C2C] text-[#8E93A0] hover:text-white'
                }`}
              >
                <span className="font-mono text-[10px] uppercase font-bold">OTB</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs text-[#8E93A0]">
            <span className="hidden sm:inline font-mono-num">{history.length} plies</span>
            <button
              type="button"
              onClick={() => setIsSidebarOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1C1C1C] hover:bg-[#282828] border border-[#2C2C2C] text-white font-semibold text-xs transition-colors"
            >
              {isSidebarOpen ? 'Hide Sheet' : 'Sheet & Moves'}
            </button>
          </div>
        </div>

        {/* Game Over Banner Overlay */}
        {isGameOver && gameResult && (
          <div className="absolute inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-[#161616] border border-[#2E2E2E] rounded-2xl p-6 text-center space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#E8B400]/20 text-[#E8B400]">
                <Sparkles size={24} />
              </div>
              <div>
                <div className="text-xs uppercase tracking-wider font-bold text-[#E8B400]">
                  Match Concluded
                </div>
                <h3 className="text-2xl font-black mt-1 font-display tracking-tight text-white">
                  {gameResult.label}
                </h3>
                <p className="text-xs text-[#9CA3AF] mt-1 font-mono-num">
                  Result: {gameResult.result} ({history.length} moves)
                </p>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={onRestartGame}
                  className="flex-1 py-3 rounded-xl bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold transition-all shadow-md"
                >
                  Play Again
                </button>
                {onAnalyzeGame && chess.pgn() && (
                  <button
                    type="button"
                    onClick={() => onAnalyzeGame(chess.pgn())}
                    className="flex-1 py-3 rounded-xl bg-[#242424] hover:bg-[#2F2F2F] text-white text-xs font-semibold transition-all"
                  >
                    Analyze Game
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExitFullScreen}
                  className="py-3 px-4 rounded-xl bg-[#1C1C1C] hover:bg-[#262626] text-[#A1A1AA] hover:text-white text-xs font-semibold transition-all border border-[#2E2E2E]"
                >
                  Exit
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Docked / Collapsible Sidebar */}
      {isSidebarOpen && (
        <aside
          data-testid="fullscreen-sidebar"
          className="w-full md:w-80 lg:w-96 shrink-0 h-[45vh] md:h-full bg-[#141414] border-t md:border-t-0 md:border-l border-[#242424] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-right-4 duration-200"
        >
          {/* Sidebar Header */}
          <div className="p-3.5 border-b border-[#222222] flex items-center justify-between gap-2 shrink-0 bg-[#171717]">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold tracking-tight text-white">Match Sheet</span>
              <span className="text-[11px] font-mono-num px-2 py-0.5 rounded bg-[#242424] text-[#A1A1AA]">
                {history.length} moves
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyPgn}
                disabled={history.length === 0}
                title="Copy PGN Notation"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#222222] hover:bg-[#2A2A2A] text-[11px] font-semibold text-[#CBD5E1] transition-colors disabled:opacity-30"
              >
                {copiedPgn ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                <span>PGN</span>
              </button>
              <button
                type="button"
                onClick={() => setIsSidebarOpen(false)}
                title="Collapse Sidebar"
                className="p-1 rounded-md text-[#8E93A0] hover:text-white hover:bg-[#242424] transition-colors"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Quick Dual Clocks & Turn Banner inside Sidebar */}
          <div className="p-3 border-b border-[#222222] bg-[#111111] grid grid-cols-2 gap-2 shrink-0">
            <div
              className={`p-2.5 rounded-xl border flex flex-col items-center justify-center transition-all ${
                turn === 'w' && !isGameOver && !isClockPaused
                  ? 'bg-[#1C1C1C] border-[#E8B400] shadow-[0_0_12px_rgba(232,180,0,0.2)]'
                  : 'bg-[#161616] border-[#222222]'
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-[#8E93A0] flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-white border border-black/40" />
                White {turn === 'w' && !isGameOver && '• Turn'}
              </div>
              <div className="font-mono-num text-xl font-bold tracking-tight mt-0.5">
                {formatClockTime(whiteTimeMs, isUnlimitedTime)}
              </div>
            </div>

            <div
              className={`p-2.5 rounded-xl border flex flex-col items-center justify-center transition-all ${
                turn === 'b' && !isGameOver && !isClockPaused
                  ? 'bg-[#1C1C1C] border-[#E8B400] shadow-[0_0_12px_rgba(232,180,0,0.2)]'
                  : 'bg-[#161616] border-[#222222]'
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-[#8E93A0] flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#181818] border border-white/40" />
                Black {turn === 'b' && !isGameOver && '• Turn'}
              </div>
              <div className="font-mono-num text-xl font-bold tracking-tight mt-0.5">
                {formatClockTime(blackTimeMs, isUnlimitedTime)}
              </div>
            </div>
          </div>

          {/* Back Move & Navigation Action Center */}
          <div className="p-3 border-b border-[#222222] bg-[#141414] shrink-0 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#737373] px-0.5">
              Move Controls
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndoOfflineMove(history.length, isGameOver)}
                className="py-2.5 px-3 rounded-xl bg-[#222222] hover:bg-[#2C2C2C] border border-[#2E2E2E] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-30 disabled:pointer-events-none active:scale-98 shadow-sm"
              >
                <RotateCcw size={14} className="text-[#E8B400]" />
                <span>Back Move</span>
              </button>

              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo || !onRedo || isGameOver}
                className="py-2.5 px-3 rounded-xl bg-[#222222] hover:bg-[#2C2C2C] border border-[#2E2E2E] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-30 disabled:pointer-events-none active:scale-98 shadow-sm"
              >
                <RotateCw size={14} className="text-[#E8B400]" />
                <span>Forward</span>
              </button>
            </div>
            <p className="text-[10px] text-[#636363] text-center">
              Shortcuts: <kbd className="px-1 py-0.5 rounded bg-[#202020] text-gray-300">←</kbd> Back move ·{' '}
              <kbd className="px-1 py-0.5 rounded bg-[#202020] text-gray-300">→</kbd> Forward ·{' '}
              <kbd className="px-1 py-0.5 rounded bg-[#202020] text-gray-300">Space</kbd> Pause
            </p>
          </div>

          {/* Scrollable Notation Sheet */}
          <div
            ref={notationScrollRef}
            className="flex-1 min-h-[120px] overflow-y-auto divide-y divide-[#1F1F1F] text-xs font-mono-num"
          >
            {movePairs.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center text-[#737373]">
                <p>No moves recorded yet.</p>
                <p className="text-[11px] mt-1 text-[#555555]">
                  White moves first. Moves will appear here automatically.
                </p>
              </div>
            ) : (
              movePairs.map((pair) => (
                <div
                  key={pair.num}
                  className="grid grid-cols-12 py-2 px-3 hover:bg-[#1A1A1A] transition-colors"
                >
                  <span className="col-span-2 text-[#636363]">{pair.num}.</span>
                  <span className="col-span-5 font-semibold text-white">{pair.white}</span>
                  <span className="col-span-5 font-semibold text-[#D4D4D8]">
                    {pair.black || ''}
                  </span>
                </div>
              ))
            )}
          </div>

          {/* OTB Board & Device Utilities */}
          <div className="p-3 border-t border-[#222222] bg-[#161616] shrink-0 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-[#C4C7CF] hover:text-white">
                <input
                  type="checkbox"
                  checked={autoFlip}
                  onChange={(e) => onToggleAutoFlip(e.target.checked)}
                  className="accent-[#E8B400] rounded"
                />
                <span>Auto-flip board on turn</span>
              </label>

              <button
                type="button"
                onClick={onFlipBoard}
                className="p-1 rounded bg-[#222222] hover:bg-[#2C2C2C] text-[#CBD5E1]"
                title="Flip board 180°"
              >
                <ArrowLeftRight size={13} />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#222222]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdatePreferences({ soundEnabled: !prefs.soundEnabled })}
                  className={`p-2 rounded-lg border text-xs font-semibold transition-colors ${
                    prefs.soundEnabled
                      ? 'bg-[#222222] border-[#333333] text-white'
                      : 'bg-[#1C1C1C] border-[#2A2A2A] text-[#737373]'
                  }`}
                  title={prefs.soundEnabled ? 'Mute sound' : 'Enable sound'}
                >
                  {prefs.soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                </button>

                <select
                  value={prefs.boardTheme}
                  onChange={(e) =>
                    onUpdatePreferences({ boardTheme: e.target.value as BoardThemeId })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-[#222222] border border-[#333333] text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-[#E8B400]"
                >
                  {THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onDrawAgreement}
                  disabled={isGameOver || history.length < 2}
                  title="Offer / Agree Draw"
                  className="px-2.5 py-1.5 rounded-lg bg-[#222222] hover:bg-[#2A2A2A] text-[11px] font-semibold text-[#CBD5E1] transition-colors disabled:opacity-30"
                >
                  Draw
                </button>
                <button
                  type="button"
                  onClick={onResign}
                  disabled={isGameOver}
                  title="Resign Current Turn"
                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-semibold text-rose-400 transition-colors disabled:opacity-30"
                >
                  Resign
                </button>
              </div>
            </div>

            <div className="pt-1 flex gap-2">
              <button
                type="button"
                onClick={onRestartGame}
                className="flex-1 py-2 px-3 rounded-lg bg-[#242424] hover:bg-[#2F2F2F] text-xs font-semibold text-white transition-colors text-center"
              >
                New Game
              </button>
              <button
                type="button"
                onClick={onExitFullScreen}
                className="py-2 px-3 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-xs font-bold text-[#0F0F0F] transition-colors"
              >
                Exit Fullscreen
              </button>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
