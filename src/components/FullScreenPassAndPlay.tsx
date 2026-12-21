import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PieceSymbol, Square } from 'chess.js';
import { Chess } from 'chess.js';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Lightbulb,
  Minimize,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Share2,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ChessBoard, type BoardPostMatchSummary } from './ChessBoard';
import { Clock } from './Clock';
import {
  buildNotationMovePairs,
  computeCapturedPieces,
  canUndoOfflineMove,
} from '../chess/fullScreenLogic';
import {
  customStateToFen,
  getAttackedKingSquares,
  type CustomGameState,
} from '../chess/customRules';
import { isReelModeActiveForContext } from '../chess/reelLogic';
import {
  BOARD_THEMES,
  type BoardThemeId,
  type GameMode,
  type PieceColor,
  type ReelModePreference,
} from '../chess/types';
import type { LocalPreferences } from '../lib/localStore';

export interface FullScreenPassAndPlayProps {
  chess: Chess;
  customState?: CustomGameState | null;
  orientation: 'white' | 'black';
  whiteTimeMs: number;
  blackTimeMs: number;
  isUnlimitedTime: boolean;
  timeControl: string;
  autoFlip: boolean;
  prefs: LocalPreferences;
  ownedShopItems?: string[];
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
  reelMoveBadge?: { square: string; badge: '!!' | '??'; key: string } | null;
  reelTextPop?: { text: string; key: string | number } | null;
  evalCp?: number;
  mateIn?: number | null;
  postMatchSummary?: BoardPostMatchSummary | null;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  onUndo: () => void;
  onRedo?: () => void;
  canRedo?: boolean;
  onFlipBoard: () => void;
  onToggleAutoFlip: (enabled: boolean) => void;
  onToggleClockPause: () => void;
  onTimeoutSide?: (side: PieceColor) => void;
  onRestartGame: () => void;
  onResign: () => void;
  onDrawAgreement: () => void;
  onExitFullScreen: () => void;
  onLeaveMatch?: () => void;
  onShareOverview?: () => void;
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

const STARTER_BOARDS = new Set<BoardThemeId>(['forest', 'walnut', 'reel_pink']);

export const FullScreenPassAndPlay: React.FC<FullScreenPassAndPlayProps> = ({
  chess,
  customState = null,
  orientation,
  whiteTimeMs,
  blackTimeMs,
  isUnlimitedTime,
  timeControl,
  autoFlip,
  prefs,
  ownedShopItems,
  isClockPaused,
  isGameOver,
  gameResult,
  mode = 'local',
  humanColor = 'w',
  aiThinking = false,
  botName,
  aiWhiteName,
  aiBlackName,
  aiVsAiRunning = true,
  onToggleAiVsAiRunning,
  onHint,
  hintMove,
  reelMoveBadge = null,
  reelTextPop = null,
  evalCp,
  mateIn,
  onMove,
  onUndo,
  onRedo,
  canRedo = false,
  onFlipBoard,
  onToggleAutoFlip,
  onToggleClockPause,
  onTimeoutSide,
  onRestartGame,
  onResign,
  onDrawAgreement,
  onExitFullScreen,
  onUpdatePreferences,
  onAnalyzeGame,
  postMatchSummary = null,
  onLeaveMatch,
  onShareOverview,
}) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [faceToFaceClocks, setFaceToFaceClocks] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const notationScrollRef = useRef<HTMLDivElement | null>(null);

  const turn = customState ? customState.turn : chess.turn();
  const fen = useMemo(
    () => (customState ? customStateToFen(customState) : chess.fen()),
    [customState, chess],
  );
  const verboseHistory = useMemo(() => (customState ? [] : chess.history({ verbose: true })), [customState, fen, chess]);
  const history = useMemo(
    () => (customState ? customState.history.map((m) => m.san) : verboseHistory.map((m) => m.san)),
    [customState, verboseHistory],
  );
  const lastMove = useMemo(() => {
    if (customState) {
      const last = customState.history[customState.history.length - 1];
      return last ? { from: last.from, to: last.to } : null;
    }
    const last = verboseHistory[verboseHistory.length - 1];
    return last ? { from: last.from, to: last.to } : null;
  }, [customState, verboseHistory]);
  const movePairs = useMemo(() => buildNotationMovePairs(history), [history]);
  const captures = useMemo(() => computeCapturedPieces(fen), [fen]);
  const boardIsCheck = useMemo(() => {
    if (isGameOver) return false;
    if (customState) return getAttackedKingSquares(customState, customState.turn).length > 0;
    return chess.inCheck();
  }, [isGameOver, customState, chess]);
  const reelContext = mode === 'ai' ? 'computer' : 'local';
  const reelActive = isReelModeActiveForContext(prefs.reelMode, reelContext);
  const availableBoardThemes = useMemo(() => {
    const ownedSet = ownedShopItems ? new Set(ownedShopItems) : null;
    return (Object.keys(BOARD_THEMES) as BoardThemeId[]).filter((id) => {
      if (id === prefs.boardTheme || STARTER_BOARDS.has(id)) return true;
      return ownedSet ? ownedSet.has(`board:${id}`) : true;
    });
  }, [ownedShopItems, prefs.boardTheme]);

  // Auto-scroll notation list to latest move
  useEffect(() => {
    if (notationScrollRef.current) {
      notationScrollRef.current.scrollTop = notationScrollRef.current.scrollHeight;
    }
  }, [history.length]);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target?.tagName ?? '')
      ) {
        return;
      }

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
  }, [
    history.length,
    isGameOver,
    canRedo,
    onUndo,
    onRedo,
    onFlipBoard,
    onToggleClockPause,
    onExitFullScreen,
    mode,
    onToggleAiVsAiRunning,
    onHint,
    turn,
    humanColor,
    aiThinking,
  ]);

  const handleCopyPgn = async () => {
    const pgn = customState
      ? customState.history
          .map((m, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ${m.san}` : m.san))
          .join(' ')
      : chess.pgn();
    if (!pgn) return;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard access is unavailable in this browser.');
      }
      await navigator.clipboard.writeText(pgn);
      setCopiedPgn(true);
      window.setTimeout(() => setCopiedPgn(false), 2000);
    } catch {
      // Clipboard can be blocked by browser permissions or an insecure context.
      setCopiedPgn(false);
    }
  };

  const cycleReelMode = () => {
    const current = prefs.reelMode ?? 'auto';
    const next: ReelModePreference =
      current === 'auto' ? 'on' : current === 'on' ? 'off' : 'auto';
    onUpdatePreferences({ reelMode: next });
  };

  const clocksActive =
    !isGameOver &&
    !isClockPaused &&
    history.length > 0 &&
    (mode !== 'ai_vs_ai' || aiVsAiRunning);

  const whiteClockRunning = clocksActive && turn === 'w';
  const blackClockRunning = clocksActive && turn === 'b';

  const allowedColorProp: PieceColor | 'both' | undefined = useMemo(() => {
    if (mode === 'ai_vs_ai') return undefined;
    if (mode === 'ai') return humanColor;
    return 'both';
  }, [mode, humanColor]);

  const headerTitle = useMemo(() => {
    if (customState) {
      return mode === 'ai' ? `Custom vs ${botName || 'Bot'}` : 'Custom 1v1';
    }
    if (mode === 'ai') return `Computer (${botName || 'Adaptive Bot'})`;
    if (mode === 'ai_vs_ai') {
      return `${aiWhiteName || 'White AI'} vs ${aiBlackName || 'Black AI'}`;
    }
    return 'Pass & Play 1v1';
  }, [customState, mode, botName, aiWhiteName, aiBlackName]);

  const overlay = (
    <div
      data-testid="fullscreen-pass-and-play"
      data-sidebar-open={isSidebarOpen ? 'true' : 'false'}
      className="game-page fixed inset-0 z-[60] md:flex-row bg-[#0F0F0F] text-[#F4F5F7] select-none font-sans"
    >
      {/* Left/Main Stage Column */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col h-full overflow-hidden">
        {/* Fixed 56px Solid Header — Never transparent, never overlapped */}
        <header className="shrink-0 h-[56px] flex items-center justify-between gap-2 px-3 z-20 bg-[#0F0F0F] border-b border-[#1E1E1E]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1C1C1C] text-[#E8B400] font-semibold text-[11px] tracking-wide uppercase truncate max-w-[200px] sm:max-w-xs">
              {aiThinking && (
                <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-emerald-400 animate-pulse" />
              )}
              <span className="truncate">{headerTitle}</span>
            </span>

            {aiThinking && (
              <span className="text-[11px] font-semibold text-[#E8B400] shrink-0 hidden sm:inline">
                Thinking...
              </span>
            )}

            <span className="text-[#8E93A0] text-xs hidden sm:inline shrink-0">· {timeControl}</span>

            {evalCp !== undefined && !isGameOver && (
              <span
                className={`font-mono-num text-xs px-2 py-0.5 rounded font-bold shrink-0 ${
                  evalCp >= 50
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : evalCp <= -50
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-[#222222] text-gray-300'
                }`}
              >
                {mateIn ? `M${mateIn}` : `${evalCp > 0 ? '+' : ''}${(evalCp / 100).toFixed(1)}`}
              </span>
            )}

            {isClockPaused && !isGameOver && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[10px] shrink-0">
                <Pause size={10} />
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={
                mode === 'ai_vs_ai' && onToggleAiVsAiRunning ? onToggleAiVsAiRunning : onToggleClockPause
              }
              title={
                mode === 'ai_vs_ai'
                  ? aiVsAiRunning
                    ? 'Pause Engine Exhibition (Space)'
                    : 'Resume Engine Exhibition (Space)'
                  : isClockPaused
                    ? 'Resume match clock (Space)'
                    : 'Pause match clock (Space)'
              }
              aria-label={isClockPaused ? 'Resume clock' : 'Pause clock'}
              className={`p-2 rounded-lg border transition-colors ${
                (mode === 'ai_vs_ai' ? !aiVsAiRunning : isClockPaused)
                  ? 'bg-[#E8B400] text-[#0F0F0F] border-[#E8B400]'
                  : 'bg-[#1C1C1C] border-[#2C2C2C] text-[#C4C7CF] hover:text-white'
              }`}
            >
              {(mode === 'ai_vs_ai' ? !aiVsAiRunning : isClockPaused) ? (
                <Play size={14} />
              ) : (
                <Pause size={14} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsSidebarOpen((v) => !v)}
              title={isSidebarOpen ? 'Hide Match Sheet' : 'Show Match Sheet'}
              aria-label={isSidebarOpen ? 'Hide Match Sheet' : 'Show Match Sheet'}
              className="p-2 rounded-lg bg-[#1C1C1C] border border-[#2C2C2C] text-[#C4C7CF] hover:text-white transition-colors"
            >
              {isSidebarOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
            </button>

            <button
              type="button"
              onClick={onExitFullScreen}
              title="Exit Fullscreen (Esc)"
              aria-label="Exit Fullscreen"
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#242424] hover:bg-[#323232] text-xs font-semibold text-white transition-colors border border-[#3A3A3A]"
            >
              <Minimize size={14} />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </header>

        {/* Center Safe Board Stage — Board MUST stay strictly inside board-wrap */}
        <main className="game-board-stage flex-1 min-h-0 flex items-center justify-center px-2 py-1 overflow-hidden">
          <div className="board-wrap rounded-lg ring-1 ring-white/10">
            <ChessBoard
              fen={fen}
              customState={customState}
              orientation={orientation}
              boardTheme={prefs.boardTheme}
              pieceStyle={prefs.pieceStyle}
              animationStyle={prefs.pieceAnimation}
              animationPack={prefs.animationPack}
              showCoordinates={prefs.showCoordinates}
              interactive={
                !isGameOver &&
                !isClockPaused &&
                mode !== 'ai_vs_ai' &&
                (!aiThinking || mode !== 'ai')
              }
              allowedColor={allowedColorProp}
              lastMove={lastMove}
              isCheck={boardIsCheck}
              reelContext={reelContext}
              reelMode={prefs.reelMode}
              reelSpeed={prefs.reelSpeed}
              reelMoveBadge={reelMoveBadge}
              reelTextPop={reelTextPop}
              hintMove={hintMove}
              postMatchSummary={postMatchSummary}
              onShareOverview={onShareOverview}
              onLeaveMatch={onLeaveMatch ?? onExitFullScreen}
              onMove={onMove}
            />
          </div>
        </main>

        {/* Mobile Normal-Flow Footer (Never overlaps board, no duplicate Back Move bar) */}
        <footer className="game-mobile-sheet shrink-0 md:hidden bg-[#0F0F0F] border-t border-[#1E1E1E] z-20 px-3 py-2 space-y-2">
          {isSidebarOpen ? (
            <>
              {/* Match Sheet Header + Compact Utility Icons */}
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-white whitespace-nowrap">Match Sheet</span>
                  <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded bg-[#202020] text-[#9CA3AF] whitespace-nowrap shrink-0">
                    {history.length} moves
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {mode === 'ai' && onHint && (
                    <button
                      type="button"
                      onClick={onHint}
                      disabled={isGameOver || turn !== humanColor || aiThinking}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#1C1C1C] border border-[#2C2C2C] text-[11px] font-semibold text-[#E8B400] whitespace-nowrap disabled:opacity-35"
                    >
                      <Lightbulb size={12} />
                      <span>Hint</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onFlipBoard}
                    title="Flip Board"
                    aria-label="Flip Board"
                    className="p-1.5 rounded-md bg-[#1C1C1C] border border-[#2C2C2C] text-[#CBD5E1] shrink-0"
                  >
                    <ArrowLeftRight size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyPgn}
                    disabled={history.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#1C1C1C] border border-[#2C2C2C] text-[11px] font-semibold text-[#CBD5E1] whitespace-nowrap disabled:opacity-35"
                  >
                    {copiedPgn ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                    <span>PGN</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSidebarOpen(false)}
                    aria-label="Hide Match Sheet"
                    className="px-2 py-1 rounded-md bg-[#1C1C1C] border border-[#2C2C2C] text-[11px] font-semibold text-[#9CA3AF] whitespace-nowrap"
                  >
                    <span className="sm:hidden">Hide</span>
                    <span className="hidden sm:inline">Hide Sheet</span>
                  </button>
                </div>
              </div>

              {/* Isolated Clocks Grid */}
              <div className="grid grid-cols-2 gap-2">
                <div
                  className={`px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 ${
                    turn === 'w' && !isGameOver && !isClockPaused
                      ? 'bg-[#1A1A1A] border-[#E8B400]'
                      : 'bg-[#151515] border-[#242424]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-white shrink-0" />
                    <span className="text-[10px] font-bold uppercase text-[#9CA3AF] truncate">
                      White {turn === 'w' && !isGameOver ? '• Turn' : ''}
                    </span>
                  </div>
                  <Clock
                    baseTimeMs={whiteTimeMs}
                    isRunning={whiteClockRunning}
                    isUnlimited={isUnlimitedTime}
                    onTimeout={() => onTimeoutSide?.('w')}
                    className="font-mono-num text-base font-bold text-white shrink-0"
                  />
                </div>

                <div
                  className={`px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 ${
                    turn === 'b' && !isGameOver && !isClockPaused
                      ? 'bg-[#1A1A1A] border-[#E8B400]'
                      : 'bg-[#151515] border-[#242424]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-[#181818] border border-white/40 shrink-0" />
                    <span className="text-[10px] font-bold uppercase text-[#9CA3AF] truncate">
                      Black {turn === 'b' && !isGameOver ? '• Turn' : ''}
                    </span>
                  </div>
                  <Clock
                    baseTimeMs={blackTimeMs}
                    isRunning={blackClockRunning}
                    isUnlimited={isUnlimitedTime}
                    onTimeout={() => onTimeoutSide?.('b')}
                    className="font-mono-num text-base font-bold text-white shrink-0"
                  />
                </div>
              </div>

              {/* Single MOVE CONTROLS row (ONLY Back Move & Forward — zero duplicate!) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#737373]">
                    Move Controls
                  </span>
                  <div className="inline-flex items-center gap-1">
                    <span className="text-[10px] font-bold uppercase text-[#9CA3AF]">Reel</span>
                    <div className="inline-flex rounded-md border border-[#2C2C2C] bg-[#141414] p-0.5">
                      {(['auto', 'on', 'off'] as ReelModePreference[]).map((rm) => (
                        <button
                          key={rm}
                          type="button"
                          data-testid={`fs-mobile-reel-mode-${rm}`}
                          onClick={() => onUpdatePreferences({ reelMode: rm })}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase transition-colors ${
                            (prefs.reelMode ?? 'auto') === rm
                              ? 'bg-[#E8B400] text-[#0F0F0F]'
                              : 'text-[#9CA3AF]'
                          }`}
                        >
                          {rm}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onUndo}
                    disabled={!canUndoOfflineMove(history.length, isGameOver) || aiThinking}
                    className="py-2 px-3 rounded-xl bg-[#1E1E1E] hover:bg-[#282828] border border-[#2E2E2E] text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-35"
                  >
                    <RotateCcw size={13} className="text-[#E8B400]" />
                    <span>Back Move</span>
                  </button>

                  <button
                    type="button"
                    onClick={onRedo}
                    disabled={!canRedo || !onRedo || isGameOver || aiThinking}
                    className="py-2 px-3 rounded-xl bg-[#1E1E1E] hover:bg-[#282828] border border-[#2E2E2E] text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-35"
                  >
                    <RotateCw size={13} className="text-[#E8B400]" />
                    <span>Forward</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* Compact Collapsed Footer Bar when Hide Sheet is active */
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="px-2 py-1 rounded-lg bg-[#161616] border border-[#242424] flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-white" />
                  <Clock
                    baseTimeMs={whiteTimeMs}
                    isRunning={whiteClockRunning}
                    isUnlimited={isUnlimitedTime}
                    onTimeout={() => onTimeoutSide?.('w')}
                    className="font-mono-num text-xs font-bold"
                  />
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#161616] border border-[#242424] flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#181818] border border-white/40" />
                  <Clock
                    baseTimeMs={blackTimeMs}
                    isRunning={blackClockRunning}
                    isUnlimited={isUnlimitedTime}
                    onTimeout={() => onTimeoutSide?.('b')}
                    className="font-mono-num text-xs font-bold"
                  />
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {mode === 'ai' && onHint && (
                  <button
                    type="button"
                    onClick={onHint}
                    disabled={isGameOver || turn !== humanColor || aiThinking}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#1C1C1C] border border-[#2C2C2C] text-[11px] font-semibold text-[#E8B400] disabled:opacity-35"
                  >
                    <Lightbulb size={12} />
                    <span>Hint</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="fs-mobile-reel-cycle"
                  onClick={cycleReelMode}
                  title="Cycle Reel FX (Auto / On / Off)"
                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold uppercase ${
                    reelActive
                      ? 'bg-[#E8B400]/20 border-[#E8B400] text-[#E8B400]'
                      : 'bg-[#1C1C1C] border-[#2C2C2C] text-[#9CA3AF]'
                  }`}
                >
                  Reel:{prefs.reelMode ?? 'auto'}
                </button>
                <button
                  type="button"
                  onClick={onFlipBoard}
                  aria-label="Flip Board"
                  className="p-1.5 rounded-lg bg-[#1C1C1C] border border-[#2C2C2C] text-[#CBD5E1]"
                >
                  <ArrowLeftRight size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsSidebarOpen(true)}
                  className="px-2 py-1.5 rounded-lg bg-[#1C1C1C] border border-[#2C2C2C] text-[11px] font-semibold text-white"
                >
                  Sheet
                </button>
              </div>
            </div>
          )}
        </footer>
      </div>

      {/* Desktop Docked Sidebar (hidden on mobile; mobile uses structured <footer> above) */}
      {isSidebarOpen && (
        <aside
          data-testid="fullscreen-sidebar"
          className="hidden md:flex w-80 lg:w-96 shrink-0 h-full bg-[#141414] border-l border-[#242424] flex-col overflow-hidden"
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
                aria-label="Collapse Sidebar"
                className="p-1 rounded-md text-[#8E93A0] hover:text-white hover:bg-[#242424] transition-colors"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Dual Clocks inside Desktop Sidebar */}
          <div className="p-3 border-b border-[#222222] bg-[#111111] grid grid-cols-2 gap-2 shrink-0">
            <div
              className={`p-2.5 rounded-xl border flex flex-col items-center justify-center ${
                turn === 'w' && !isGameOver && !isClockPaused
                  ? 'bg-[#1C1C1C] border-[#E8B400]'
                  : 'bg-[#161616] border-[#222222]'
              } ${faceToFaceClocks ? 'rotate-180' : ''}`}
            >
              <div className="text-[10px] uppercase font-bold text-[#8E93A0] flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-white border border-black/40" />
                White {turn === 'w' && !isGameOver && '• Turn'}
              </div>
              <Clock
                baseTimeMs={whiteTimeMs}
                isRunning={whiteClockRunning}
                isUnlimited={isUnlimitedTime}
                onTimeout={() => onTimeoutSide?.('w')}
                className="font-mono-num text-xl font-bold tracking-tight mt-0.5"
              />
              {captures.whiteCaptures.length > 0 && (
                <div className="text-[11px] text-white/75 truncate max-w-full">
                  {captures.whiteCaptures.slice(0, 6).map((p) => UNICODE_PIECES[p] || p)}
                  {captures.materialScore > 0 ? ` +${captures.materialScore}` : ''}
                </div>
              )}
            </div>

            <div
              className={`p-2.5 rounded-xl border flex flex-col items-center justify-center ${
                turn === 'b' && !isGameOver && !isClockPaused
                  ? 'bg-[#1C1C1C] border-[#E8B400]'
                  : 'bg-[#161616] border-[#222222]'
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-[#8E93A0] flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#181818] border border-white/40" />
                Black {turn === 'b' && !isGameOver && '• Turn'}
              </div>
              <Clock
                baseTimeMs={blackTimeMs}
                isRunning={blackClockRunning}
                isUnlimited={isUnlimitedTime}
                onTimeout={() => onTimeoutSide?.('b')}
                className="font-mono-num text-xl font-bold tracking-tight mt-0.5"
              />
              {captures.blackCaptures.length > 0 && (
                <div className="text-[11px] text-white/75 truncate max-w-full">
                  {captures.blackCaptures.slice(0, 6).map((p) => UNICODE_PIECES[p] || p)}
                  {captures.materialScore < 0 ? ` +${-captures.materialScore}` : ''}
                </div>
              )}
            </div>
          </div>

          {/* Single MOVE CONTROLS Center */}
          <div className="p-3 border-b border-[#222222] bg-[#141414] shrink-0 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#737373]">
                Move Controls
              </span>
              {mode === 'ai' && onHint && (
                <button
                  type="button"
                  onClick={onHint}
                  disabled={isGameOver || turn !== humanColor || aiThinking}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#222222] hover:bg-[#2C2C2C] text-[11px] font-semibold text-[#E8B400] disabled:opacity-35"
                >
                  <Lightbulb size={12} />
                  <span>Hint (H)</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndoOfflineMove(history.length, isGameOver) || aiThinking}
                className="py-2.5 px-3 rounded-xl bg-[#222222] hover:bg-[#2C2C2C] border border-[#2E2E2E] text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-30 disabled:pointer-events-none"
              >
                <RotateCcw size={14} className="text-[#E8B400]" />
                <span>Back Move</span>
              </button>

              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo || !onRedo || isGameOver || aiThinking}
                className="py-2.5 px-3 rounded-xl bg-[#222222] hover:bg-[#2C2C2C] border border-[#2E2E2E] text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-30 disabled:pointer-events-none"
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
                  <span className="col-span-5 font-semibold text-[#D4D4D8]">{pair.black || ''}</span>
                </div>
              ))
            )}
          </div>

          {/* Desktop Board & Device Utilities */}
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

              <div className="flex items-center gap-1">
                {mode === 'local' && (
                  <button
                    type="button"
                    onClick={() => setFaceToFaceClocks((f) => !f)}
                    className={`px-1.5 py-1 rounded text-[10px] font-bold border ${
                      faceToFaceClocks
                        ? 'bg-[#E8B400]/20 border-[#E8B400] text-[#E8B400]'
                        : 'bg-[#222222] border-[#333333] text-[#9CA3AF]'
                    }`}
                    title="Invert white clock for face-to-face play"
                  >
                    OTB
                  </button>
                )}
                <button
                  type="button"
                  onClick={onFlipBoard}
                  className="p-1.5 rounded bg-[#222222] hover:bg-[#2C2C2C] text-[#CBD5E1]"
                  title="Flip board 180° (F)"
                >
                  <ArrowLeftRight size={13} />
                </button>
              </div>
            </div>

            {/* In-Game Reel FX Selector */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#222222]">
              <span className="text-[11px] font-bold text-[#9CA3AF]">Reel FX</span>
              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-lg border border-[#2E2E2E] bg-[#111111] p-0.5">
                  {(['auto', 'on', 'off'] as ReelModePreference[]).map((rm) => (
                    <button
                      key={rm}
                      type="button"
                      data-testid={`fs-reel-mode-${rm}`}
                      onClick={() => onUpdatePreferences({ reelMode: rm })}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase transition-colors ${
                        (prefs.reelMode ?? 'auto') === rm
                          ? 'bg-[#E8B400] text-[#0F0F0F]'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {rm}
                    </button>
                  ))}
                </div>
                {reelActive && (
                  <button
                    type="button"
                    data-testid="fs-reel-speed-toggle"
                    onClick={() =>
                      onUpdatePreferences({
                        reelSpeed: prefs.reelSpeed === 'cinematic' ? 'fast' : 'cinematic',
                      })
                    }
                    className="px-2 py-1 rounded-md border border-[#333333] bg-[#222222] text-[10px] font-bold text-[#E8B400]"
                    title="Toggle Reel animation speed"
                  >
                    {prefs.reelSpeed === 'cinematic' ? 'Cine' : 'Fast'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#222222]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdatePreferences({ soundEnabled: !prefs.soundEnabled })}
                  className={`p-2 rounded-lg border text-xs font-semibold ${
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
                  {availableBoardThemes.map((id) => (
                    <option key={id} value={id}>
                      {BOARD_THEMES[id]?.name ?? id}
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
                  className="px-2.5 py-1.5 rounded-lg bg-[#222222] hover:bg-[#2A2A2A] text-[11px] font-semibold text-[#CBD5E1] disabled:opacity-30"
                >
                  Draw
                </button>
                <button
                  type="button"
                  onClick={onResign}
                  disabled={isGameOver}
                  title="Resign Current Turn"
                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-semibold text-rose-400 disabled:opacity-30"
                >
                  Resign
                </button>
              </div>
            </div>

            <div className="pt-1 flex gap-2">
              <button
                type="button"
                onClick={onRestartGame}
                className="flex-1 py-2 px-3 rounded-lg bg-[#242424] hover:bg-[#2F2F2F] text-xs font-semibold text-white text-center"
              >
                New Game
              </button>
              <button
                type="button"
                onClick={onExitFullScreen}
                className="py-2 px-3 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-xs font-bold text-[#0F0F0F]"
              >
                Exit Fullscreen
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Game Over Banner Overlay */}
      {isGameOver && gameResult && (
        <div className="fixed inset-0 z-[65] bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#161616] border border-[#2E2E2E] rounded-2xl p-6 text-center space-y-4">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#E8B400]/20 text-[#E8B400]">
              <Trophy size={24} />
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

            {postMatchSummary && (
              <div className="rounded-xl bg-[#0F0F0F] border border-[#262626] p-3 text-left space-y-2">
                <div className="flex items-center justify-between text-xs font-mono-num">
                  <span className="text-[#E8B400] font-bold">
                    W {postMatchSummary.whiteAccuracy}% Acc
                  </span>
                  <span className="text-[#779952] font-bold">
                    B {postMatchSummary.blackAccuracy}% Acc
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center text-[10px] font-mono-num">
                  <div className="px-1.5 py-1 rounded bg-[#161616]">
                    <div className="text-emerald-400 font-bold">{postMatchSummary.bestCount}</div>
                    <div className="text-[#9CA3AF]">Best</div>
                  </div>
                  <div className="px-1.5 py-1 rounded bg-[#161616]">
                    <div className="text-[#779952] font-bold">{postMatchSummary.excellentCount}</div>
                    <div className="text-[#9CA3AF]">Excellent</div>
                  </div>
                  <div className="px-1.5 py-1 rounded bg-[#161616]">
                    <div className="text-[#E8B400] font-bold">{postMatchSummary.trickyCount}</div>
                    <div className="text-[#9CA3AF]">Tricky</div>
                  </div>
                  <div className="px-1.5 py-1 rounded bg-[#161616]">
                    <div className="text-rose-400 font-bold">{postMatchSummary.blunderCount}</div>
                    <div className="text-[#9CA3AF]">Blunder</div>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onRestartGame}
                className="flex-1 min-w-[110px] min-h-[44px] py-2.5 px-3 rounded-xl bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold"
              >
                Play Again
              </button>
              {onAnalyzeGame && chess.pgn() && (
                <button
                  type="button"
                  onClick={() => onAnalyzeGame(chess.pgn())}
                  className="flex-1 min-w-[100px] min-h-[44px] py-2.5 px-3 rounded-xl bg-[#242424] hover:bg-[#2F2F2F] text-white text-xs font-semibold"
                >
                  Analyze
                </button>
              )}
              {onShareOverview && (
                <button
                  type="button"
                  onClick={onShareOverview}
                  className="min-h-[44px] py-2.5 px-3.5 rounded-xl bg-[#242424] hover:bg-[#2F2F2F] text-[#E8B400] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Share2 size={13} />
                  <span>Share</span>
                </button>
              )}
              <button
                type="button"
                onClick={onLeaveMatch ?? onExitFullScreen}
                className="min-h-[44px] py-2.5 px-4 rounded-xl bg-[#1C1C1C] hover:bg-[#262626] text-[#A1A1AA] hover:text-white text-xs font-semibold border border-[#2E2E2E]"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(overlay, document.body) : overlay;
};
