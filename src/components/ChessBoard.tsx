import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  BOARD_THEMES,
  type AnimationPackId,
  type BoardThemeId,
  type PieceAnimationStyle,
  type PieceColor,
  type PieceStyleId,
} from '../chess/types';
import {
  getAttackedKingSquares,
  getCustomLegalMoves,
  type CustomGameState,
} from '../chess/customRules';
import {
  buildPieceFlightKeyframes,
  computeMoveDeltaSquares,
  detectCapturedPieceForMove,
  getCastlingRookCompanionMove,
  snapshotBoardFromFen,
  snapshotBoardFromMatrix,
  type BoardPieceSnapshot,
} from '../chess/boardAnimation';
import type {
  ReelModePreference,
  ReelSpeedMode,
} from '../chess/types';
import {
  getReelSpeedTiming,
  shouldDisableReelAnimations,
  type ReelGameContext,
} from '../chess/reelLogic';
import { chessSound } from '../chess/sound';
import { isPotentialPremoveMove, squareToBoardCenterPct } from '../chess/premoves';
import {
  ReelBoardFrame,
  ReelCapturePop,
  ReelCheckmateKingSkull,
  ReelCheckmateVignette,
  ReelCheckPulse,
  ReelMoveBadge,
  ReelTextPop,
} from '../animations/ReelMode';
import { ChessPieceSvg } from './ChessPieceSvg';
import { Piece } from './Piece';

const FILES = 'abcdefgh';

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

interface CaptureEffectState {
  key: number;
  square: string;
  piece: BoardPieceSnapshot;
}

export interface BoardGameOverBanner {
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  badge: string;
  title: string;
  subtitle: string;
}

export interface BoardPostMatchSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  bestCount: number;
  excellentCount: number;
  trickyCount: number;
  blunderCount: number;
}

interface ChessBoardProps {
  fen: string;
  customState?: CustomGameState | null;
  orientation?: 'white' | 'black';
  boardTheme?: BoardThemeId;
  pieceStyle?: PieceStyleId;
  animationStyle?: PieceAnimationStyle;
  animationPack?: AnimationPackId;
  showCoordinates?: boolean;
  interactive?: boolean;
  allowedColor?: PieceColor | 'both';
  lastMove?: { from: string; to: string } | null;
  hintMove?: { from: string; to: string } | null;
  isCheck?: boolean;
  gameOverBanner?: BoardGameOverBanner | null;
  postMatchSummary?: BoardPostMatchSummary | null;
  reelContext?: ReelGameContext;
  reelMode?: ReelModePreference;
  reelSpeed?: ReelSpeedMode;
  reelMoveBadge?: { square: string; badge: '!!' | '★' | '??'; key: string } | null;
  reelTextPop?: { text: string; key: string | number } | null;
  expectedMoveUci?: string | null;
  showHintArrows?: boolean;
  allowPremove?: boolean;
  premove?: { from: string; to: string } | null;
  highContrast?: boolean;
  onPremove?: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  onClearPremove?: () => void;
  onPlayAgain?: () => void;
  onAnalyzeGame?: () => void;
  onShareOverview?: () => void;
  onLeaveMatch?: () => void;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
}

interface BoardSquareProps {
  square: Square;
  rank: number;
  file: string;
  bgColor: string;
  labelColor: string;
  showRankLabel: boolean;
  showFileLabel: boolean;
  pieceType: PieceSymbol | null;
  pieceColor: PieceColor | null;
  pieceStyle: PieceStyleId;
  cartoonPieces: boolean;
  draggable: boolean;
  isHiddenByDrag: boolean;
  isTarget: boolean;
  isHint: boolean;
  isPremove: boolean;
  markColor: 'rose' | 'amber' | 'emerald' | null;
  isCheckedKing: boolean;
  isCheckmateShowcase: boolean;
  reelEnabled: boolean;
  reelCheckShakeKey: number;
  reelMoveBadgeValue: '!!' | '★' | '??' | null;
  reelMoveBadgeKey: string | null;
  captureEffect: BoardPieceSnapshot | null;
  onSquareClick: (sq: Square) => void;
  registerPieceRef: (sq: string, node: HTMLDivElement | null) => void;
}

const BoardSquare = React.memo(function BoardSquare({
  square,
  rank,
  file,
  bgColor,
  labelColor,
  showRankLabel,
  showFileLabel,
  pieceType,
  pieceColor,
  pieceStyle,
  cartoonPieces,
  draggable,
  isHiddenByDrag,
  isTarget,
  isHint,
  isPremove,
  markColor,
  isCheckedKing,
  isCheckmateShowcase,
  reelEnabled,
  reelCheckShakeKey,
  reelMoveBadgeValue,
  reelMoveBadgeKey,
  captureEffect,
  onSquareClick,
  registerPieceRef,
}: BoardSquareProps) {
  const ariaLabel =
    pieceType && pieceColor
      ? `${square} ${pieceColor === 'w' ? 'white' : 'black'} ${PIECE_NAMES[pieceType]}`
      : `${square} empty`;

  return (
    <button
      type="button"
      role="gridcell"
      aria-label={ariaLabel}
      data-square={square}
      style={{ backgroundColor: bgColor }}
      onClick={() => onSquareClick(square)}
      className="relative flex items-center justify-center p-0 border-0 aspect-square min-w-0 min-h-0 focus-visible:z-10 select-none"
    >
      {isCheckedKing && reelEnabled && <ReelCheckPulse pulseKey={reelCheckShakeKey} />}

      {isCheckedKing && !reelEnabled && (
        <span
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-rose-600/45 ring-2 ring-inset ring-rose-500"
        />
      )}

      {isCheckedKing && isCheckmateShowcase && reelEnabled && <ReelCheckmateKingSkull />}

      {reelEnabled && reelMoveBadgeValue && reelMoveBadgeKey && (
        <ReelMoveBadge badge={reelMoveBadgeValue} badgeKey={reelMoveBadgeKey} />
      )}

      {isHint && (
        <span
          aria-hidden="true"
          className="absolute inset-0.5 rounded-sm border-2 border-[#E8B400] pointer-events-none z-[3]"
        />
      )}

      {isPremove && (
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-sky-400/35 ring-2 ring-inset ring-sky-400/70 pointer-events-none z-[2]"
        />
      )}

      {markColor && (
        <span
          aria-hidden="true"
          data-testid="square-mark-highlight"
          className={`absolute inset-0 pointer-events-none z-[2] ${
            markColor === 'emerald'
              ? 'bg-emerald-500/40 ring-2 ring-inset ring-emerald-400/80'
              : markColor === 'amber'
                ? 'bg-amber-400/40 ring-2 ring-inset ring-amber-400/80'
                : 'bg-rose-500/42 ring-2 ring-inset ring-rose-400/80'
          }`}
        />
      )}

      {captureEffect && reelEnabled && (
        <ReelCapturePop
          piece={captureEffect}
          pieceStyle={pieceStyle}
          cartoonOutline={cartoonPieces}
        />
      )}

      {pieceType && pieceColor && (
        <Piece
          square={square}
          type={pieceType}
          color={pieceColor}
          pieceStyle={pieceStyle}
          cartoonOutline={cartoonPieces}
          draggable={draggable}
          isHidden={isHiddenByDrag}
          blunderShake={Boolean(reelEnabled && reelMoveBadgeValue === '??')}
          registerPieceRef={registerPieceRef}
        />
      )}

      {isTarget && !pieceType && (
        <span
          aria-hidden="true"
          className="w-[26%] h-[26%] rounded-full bg-black/22 z-[2] pointer-events-none"
        />
      )}

      {isTarget && pieceType && (
        <span
          aria-hidden="true"
          className="absolute inset-[6%] rounded-full border-[4px] border-black/25 z-[2] pointer-events-none"
        />
      )}

      {showRankLabel && (
        <span
          aria-hidden="true"
          style={{ color: labelColor }}
          className="absolute top-0.5 left-1 text-[10px] opacity-80 font-mono-num font-semibold leading-none pointer-events-none select-none z-[2]"
        >
          {rank}
        </span>
      )}

      {showFileLabel && (
        <span
          aria-hidden="true"
          style={{ color: labelColor }}
          className="absolute bottom-0.5 right-1 text-[10px] opacity-80 font-mono-num font-semibold leading-none pointer-events-none select-none z-[2]"
        >
          {file}
        </span>
      )}
    </button>
  );
});

function pointToSquare(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  orientation: 'white' | 'black',
): Square | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const relX = clientX - rect.left;
  const relY = clientY - rect.top;
  if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) return null;
  const col = Math.floor((relX / rect.width) * 8);
  const row = Math.floor((relY / rect.height) * 8);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const file = orientation === 'white' ? FILES[col] : FILES[7 - col];
  const rank = orientation === 'white' ? 8 - row : row + 1;
  return `${file}${rank}` as Square;
}

export const ChessBoard = React.memo(function ChessBoard({
  fen,
  customState = null,
  orientation = 'white',
  boardTheme = 'forest',
  pieceStyle = 'classic',
  animationStyle = 'slide',
  animationPack = 'standard',
  showCoordinates = true,
  interactive = true,
  allowedColor = 'both',
  lastMove = null,
  hintMove = null,
  isCheck = false,
  gameOverBanner = null,
  postMatchSummary = null,
  reelContext = 'local',
  reelMode = 'auto',
  reelSpeed = 'fast',
  reelMoveBadge = null,
  reelTextPop = null,
  expectedMoveUci: _expectedMoveUci = null,
  showHintArrows: _showHintArrows = false,
  allowPremove = false,
  premove = null,
  highContrast = false,
  onPremove,
  onClearPremove,
  onPlayAgain,
  onAnalyzeGame,
  onShareOverview,
  onLeaveMatch,
  onMove,
}: ChessBoardProps) {
  const [selected, setSelected] = useState<Square | null>(null);
  const [markedSquares, setMarkedSquares] = useState<
    Record<string, 'rose' | 'amber' | 'emerald'>
  >({});
  const [drawnArrows, setDrawnArrows] = useState<
    Array<{ from: Square; to: Square; color: 'emerald' | 'amber' | 'rose' }>
  >([]);
  const rightDragFromRef = useRef<Square | null>(null);
  const [activeDragPiece, setActiveDragPiece] = useState<{
    square: Square;
    type: PieceSymbol;
    color: PieceColor;
    sizePx: number;
    initialX: number;
    initialY: number;
  } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: PieceColor;
  } | null>(null);
  const [captureEffect, setCaptureEffect] = useState<CaptureEffectState | null>(null);
  const [dismissedBannerKey, setDismissedBannerKey] = useState<string | null>(null);
  const [bannerReadyKey, setBannerReadyKey] = useState<string | null>(null);
  const [reelShowcaseTick, setReelShowcaseTick] = useState<number>(0);
  const [reelCheckShakeKey, setReelCheckShakeKey] = useState<number>(0);
  const [reelIntroActive, setReelIntroActive] = useState<boolean>(false);

  const boardGridRef = useRef<HTMLDivElement | null>(null);
  const dragLayerRef = useRef<HTMLDivElement | null>(null);
  const pieceElementRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevBoardSnapshotRef = useRef<{
    boardKey: string;
    pieces: Map<string, BoardPieceSnapshot>;
  } | null>(null);
  const captureTimerRef = useRef<number | null>(null);
  const suppressTimerRef = useRef<number | null>(null);
  const boardTransitionTimerRef = useRef<number | null>(null);
  const prevBoardThemeRef = useRef(boardTheme);
  const prevOrientationRef = useRef(orientation);
  const boardTransitionSlotRef = useRef<'a' | 'b'>('a');
  const justDraggedMoveRef = useRef<{ from: Square; to: Square } | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const [boardTransition, setBoardTransition] = useState<{
    kind: 'theme' | 'flip-black' | 'flip-white';
    slot: 'a' | 'b';
  } | null>(null);

  const pointerDragRef = useRef<{
    pointerId: number;
    from: Square;
    type: PieceSymbol;
    color: PieceColor;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    activeDrag: boolean;
    squareSize: number;
  } | null>(null);

  const reelEnabled = useMemo(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hw = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;
    const mem =
      typeof navigator !== 'undefined'
        ? (navigator as unknown as { deviceMemory?: number }).deviceMemory
        : undefined;
    return !shouldDisableReelAnimations({
      pref: reelMode,
      context: reelContext,
      prefersReducedMotion: prefersReduced,
      hardwareConcurrency: hw,
      deviceMemoryGb: mem,
    });
  }, [reelMode, reelContext]);

  const reelTiming = useMemo(() => getReelSpeedTiming(reelSpeed), [reelSpeed]);
  const cartoonPieces = boardTheme === 'reel_pink';

  // Trigger BoardIntro only in Puzzle / Lesson when Reel Mode is active
  useEffect(() => {
    if (!reelEnabled || (reelContext !== 'puzzles' && reelContext !== 'lessons')) {
      setReelIntroActive(false);
      return;
    }
    setReelIntroActive(true);
    const t = window.setTimeout(() => setReelIntroActive(false), 420);
    return () => window.clearTimeout(t);
  }, [reelEnabled, reelContext]);

  const bannerKey = gameOverBanner
    ? `${gameOverBanner.result}:${gameOverBanner.badge}:${gameOverBanner.title}`
    : null;

  useEffect(() => {
    setDismissedBannerKey(null);
    if (!bannerKey || !gameOverBanner) {
      setBannerReadyKey(null);
      return;
    }

    const isCheckmateFinish = gameOverBanner.badge.toLowerCase() === 'checkmate';
    if (isCheckmateFinish) {
      setBannerReadyKey(null);
      setReelShowcaseTick((t) => t + 1);
      const timer = window.setTimeout(() => {
        setBannerReadyKey(bannerKey);
      }, reelEnabled ? reelTiming.checkmateMs : 700);
      return () => window.clearTimeout(timer);
    }

    setBannerReadyKey(bannerKey);
  }, [bannerKey, gameOverBanner, reelEnabled, reelTiming.checkmateMs]);

  const chess = useMemo(() => {
    if (customState) return null;
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen, customState]);
  const theme = BOARD_THEMES[boardTheme] ?? BOARD_THEMES.forest;

  const isBoardGameOver = customState ? customState.result !== '*' : Boolean(chess?.isGameOver());
  const currentTurn: PieceColor = customState ? customState.turn : chess ? chess.turn() : 'w';

  const currentBoardKey = useMemo(
    () => (customState ? `c:${customState.history.length}:${customState.turn}` : `f:${fen}`),
    [customState, fen],
  );

  const currentSnapshot = useMemo(() => {
    if (customState) return snapshotBoardFromMatrix(customState.board);
    if (chess) {
      const map = new Map<string, BoardPieceSnapshot>();
      for (const row of chess.board()) {
        for (const cell of row) {
          if (cell) {
            map.set(cell.square, { type: cell.type, color: cell.color });
          }
        }
      }
      return map;
    }
    return snapshotBoardFromFen(fen);
  }, [customState, chess, fen]);

  // Clean up transient timers & selection when board resets
  useEffect(() => {
    return () => {
      if (captureTimerRef.current) window.clearTimeout(captureTimerRef.current);
      if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
      if (boardTransitionTimerRef.current) window.clearTimeout(boardTransitionTimerRef.current);
    };
  }, []);

  // Trigger smooth slide-and-fade transitions when theme or perspective changes (skip initial mount)
  useLayoutEffect(() => {
    const themeChanged = prevBoardThemeRef.current !== boardTheme;
    const orientationChanged = prevOrientationRef.current !== orientation;
    prevBoardThemeRef.current = boardTheme;
    prevOrientationRef.current = orientation;

    if (!themeChanged && !orientationChanged) return;

    const nextSlot: 'a' | 'b' = boardTransitionSlotRef.current === 'a' ? 'b' : 'a';
    boardTransitionSlotRef.current = nextSlot;
    const kind: 'theme' | 'flip-black' | 'flip-white' = orientationChanged
      ? orientation === 'black'
        ? 'flip-black'
        : 'flip-white'
      : 'theme';

    setBoardTransition({ kind, slot: nextSlot });
    if (boardTransitionTimerRef.current) {
      window.clearTimeout(boardTransitionTimerRef.current);
    }
    boardTransitionTimerRef.current = window.setTimeout(() => {
      setBoardTransition(null);
      boardTransitionTimerRef.current = null;
    }, 320);
  }, [boardTheme, orientation]);

  useEffect(() => {
    setSelected(null);
    setMarkedSquares((curr) => (Object.keys(curr).length > 0 ? {} : curr));
    setActiveDragPiece(null);
    pointerDragRef.current = null;
    suppressNextClickRef.current = false;
  }, [currentBoardKey]);

  // Position drag layer right when dragPiece activates without waiting for another pointermove
  useLayoutEffect(() => {
    if (!activeDragPiece || !dragLayerRef.current || !pointerDragRef.current) return;
    const half = activeDragPiece.sizePx / 2;
    const { lastX, lastY } = pointerDragRef.current;
    dragLayerRef.current.style.transform = `translate3d(${lastX - half}px, ${lastY - half}px, 0)`;
  }, [activeDragPiece]);

  // Trigger GPU-only 180ms transform flight for tap moves and AI moves (skipped after drag-drop!)
  useLayoutEffect(() => {
    const prev = prevBoardSnapshotRef.current;
    prevBoardSnapshotRef.current = { boardKey: currentBoardKey, pieces: currentSnapshot };

    if (!prev || prev.boardKey === currentBoardKey || !lastMove) {
      return;
    }

    const dragged = justDraggedMoveRef.current;
    if (dragged && dragged.from === lastMove.from && dragged.to === lastMove.to) {
      justDraggedMoveRef.current = null;
      return;
    }
    justDraggedMoveRef.current = null;

    if (animationStyle === 'off') {
      return;
    }
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const { from, to } = lastMove;
    const movedPiece = currentSnapshot.get(to);
    if (!movedPiece) return;

    if (reelEnabled) {
      const captured = detectCapturedPieceForMove(prev.pieces, currentSnapshot, from, to);
      if (captured) {
        if (captureTimerRef.current) window.clearTimeout(captureTimerRef.current);
        setCaptureEffect({
          key: Date.now() + Math.random(),
          square: captured.square,
          piece: captured.piece,
        });
        chessSound.playCapturePop();
        captureTimerRef.current = window.setTimeout(() => {
          setCaptureEffect(null);
        }, reelTiming.capturePopMs);
      }

      const inCheckNow =
        isCheck ||
        Boolean(chess && chess.inCheck()) ||
        Boolean(customState && getAttackedKingSquares(customState, customState.turn).length > 0);
      if (inCheckNow) {
        setReelCheckShakeKey((k) => k + 1);
      }
    }

    const flightsToRun: Array<{ moveFrom: string; moveTo: string; type: PieceSymbol }> = [
      { moveFrom: from, moveTo: to, type: movedPiece.type },
    ];
    const rookCompanion = getCastlingRookCompanionMove(from, to, movedPiece.type);
    if (rookCompanion && currentSnapshot.get(rookCompanion.to)?.type === 'r') {
      flightsToRun.push({ moveFrom: rookCompanion.from, moveTo: rookCompanion.to, type: 'r' });
    }

    for (const item of flightsToRun) {
      const el = pieceElementRefs.current.get(item.moveTo);
      if (!el || typeof el.animate !== 'function') continue;

      const delta = computeMoveDeltaSquares(item.moveFrom, item.moveTo, orientation);
      if (delta.dxSquares === 0 && delta.dySquares === 0) continue;

      if (typeof el.getAnimations === 'function') {
        for (const stale of el.getAnimations()) {
          stale.cancel();
        }
      }

      const flight = buildPieceFlightKeyframes({
        dxSquares: delta.dxSquares,
        dySquares: delta.dySquares,
        style: animationStyle,
        pieceType: item.type,
      });
      const baseMs = reelEnabled ? Math.min(reelTiming.moveMs, 130) : 110;
      const durationMs = Math.min(150, Math.max(90, animationStyle === 'jump' ? baseMs + 25 : baseMs));

      el.style.zIndex = '25';
      try {
        const anim = el.animate(flight.keyframes, {
          duration: durationMs,
          easing: flight.easing,
          fill: 'none',
        });
        anim.onfinish = () => {
          el.style.zIndex = '';
        };
        anim.oncancel = () => {
          el.style.zIndex = '';
        };
      } catch {
        el.style.zIndex = '';
      }
    }
  }, [
    currentBoardKey,
    currentSnapshot,
    lastMove,
    orientation,
    animationStyle,
    reelEnabled,
    reelTiming.capturePopMs,
    reelTiming.moveMs,
    isCheck,
    chess,
    customState,
  ]);

  const registerPieceRef = useCallback((sq: string, node: HTMLDivElement | null) => {
    if (node) pieceElementRefs.current.set(sq, node);
    else pieceElementRefs.current.delete(sq);
  }, []);

  const getPieceAt = useCallback(
    (sq: Square): { type: PieceSymbol; color: PieceColor } | null => {
      return currentSnapshot.get(sq) ?? null;
    },
    [currentSnapshot],
  );

  const isPremoveTurn = Boolean(
    allowPremove &&
      !customState &&
      interactive &&
      !isBoardGameOver &&
      allowedColor !== 'both' &&
      currentTurn !== allowedColor,
  );

  const canMoveSide = useCallback(
    (color: PieceColor): boolean => {
      if (!interactive || isBoardGameOver) return false;
      if (currentTurn !== color) return false;
      return allowedColor === 'both' || allowedColor === color;
    },
    [interactive, isBoardGameOver, currentTurn, allowedColor],
  );

  const canPickSide = useCallback(
    (color: PieceColor): boolean => {
      if (canMoveSide(color)) return true;
      return isPremoveTurn && allowedColor === color;
    },
    [canMoveSide, isPremoveTurn, allowedColor],
  );

  const activeSquare = activeDragPiece?.square ?? selected;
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

  const attemptMove = useCallback(
    (from: Square, to: Square, viaDrag = false) => {
      const piece = getPieceAt(from);
      if (isPremoveTurn && piece && piece.color === allowedColor && onPremove) {
        if (from === to || !isPotentialPremoveMove(fen, from, to, allowedColor)) {
          setSelected(null);
          return;
        }
        const promotion: PieceSymbol | undefined =
          piece.type === 'p' && ((piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1'))
            ? 'q'
            : undefined;
        setSelected(null);
        onPremove(from, to, promotion);
        return;
      }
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
          return;
        }
        if (viaDrag) justDraggedMoveRef.current = { from, to };
        setSelected(null);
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
        return;
      }
      if (viaDrag) justDraggedMoveRef.current = { from, to };
      setSelected(null);
      onMove(from, to);
    },
    [getPieceAt, isPremoveTurn, allowedColor, onPremove, fen, canMoveSide, customState, chess, onMove],
  );

  const handleSquareClick = useCallback(
    (square: Square) => {
      setMarkedSquares((curr) => (Object.keys(curr).length > 0 ? {} : curr));
      setDrawnArrows((curr) => (curr.length > 0 ? [] : curr));
      if (suppressNextClickRef.current) {
        suppressNextClickRef.current = false;
        return;
      }
      if (!interactive || isBoardGameOver) return;
      if (isPremoveTurn && selected) {
        if (selected === square) {
          setSelected(null);
          onClearPremove?.();
          return;
        }
        const targetPiece = getPieceAt(square);
        if (targetPiece && targetPiece.color === allowedColor) {
          setSelected(square);
          return;
        }
        attemptMove(selected, square, false);
        return;
      }
      if (selected && legalTargets.has(square)) {
        attemptMove(selected, square, false);
        return;
      }
      if (selected === square) {
        setSelected(null);
        return;
      }
      const piece = getPieceAt(square);
      if (piece && canPickSide(piece.color)) {
        setSelected(square);
      } else {
        setSelected(null);
        if (premove) onClearPremove?.();
      }
    },
    [
      interactive,
      isBoardGameOver,
      isPremoveTurn,
      selected,
      allowedColor,
      legalTargets,
      attemptMove,
      getPieceAt,
      canPickSide,
      premove,
      onClearPremove,
    ],
  );

  const finalizeDragMove = useCallback(
    (clientX: number, clientY: number, cancelled: boolean) => {
      const drag = pointerDragRef.current;
      if (!drag) return;
      pointerDragRef.current = null;

      const grid = boardGridRef.current;
      if (grid) {
        try {
          if (grid.hasPointerCapture?.(drag.pointerId)) {
            grid.releasePointerCapture(drag.pointerId);
          }
        } catch {
          // Ignore
        }
      }

      if (drag.activeDrag) {
        suppressNextClickRef.current = true;
        if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 80);
        setActiveDragPiece(null);

        if (!cancelled && grid) {
          const rect = grid.getBoundingClientRect();
          const dropSq = pointToSquare(clientX, clientY, rect, orientation);
          if (dropSq && dropSq !== drag.from) {
            attemptMove(drag.from, dropSq, true);
          }
        }
      }
    },
    [orientation, attemptMove],
  );

  // Global window pointer listeners guarantee drag drop works even if pointer leaves board or capture fails
  useEffect(() => {
    if (!activeDragPiece) return;

    const onWindowPointerMove = (e: PointerEvent) => {
      const drag = pointerDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      const layer = dragLayerRef.current;
      if (layer) {
        const half = drag.squareSize / 2;
        layer.style.transform = `translate3d(${e.clientX - half}px, ${e.clientY - half}px, 0)`;
      }
    };

    const onWindowPointerUp = (e: PointerEvent) => {
      const drag = pointerDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      finalizeDragMove(e.clientX, e.clientY, false);
    };

    const onWindowPointerCancel = (e: PointerEvent) => {
      const drag = pointerDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      finalizeDragMove(drag.lastX, drag.lastY, true);
    };

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerCancel);
    };
  }, [activeDragPiece, finalizeDragMove]);

  // Native non-passive touchmove listener: blocks page scroll ONLY while dragging
  // a movable piece so swiping up/down from empty or opponent squares scrolls cleanly.
  useEffect(() => {
    const grid = boardGridRef.current;
    if (!grid) return;
    const onNativeTouchMove = (e: TouchEvent) => {
      if (pointerDragRef.current && e.cancelable) {
        e.preventDefault();
      }
    };
    grid.addEventListener('touchmove', onNativeTouchMove, { passive: false });
    return () => {
      grid.removeEventListener('touchmove', onNativeTouchMove);
    };
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!interactive || isBoardGameOver) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      // Clear any leftover drag/click suppression state without triggering redundant re-renders
      setActiveDragPiece((curr) => (curr ? null : curr));
      suppressNextClickRef.current = false;

      const grid = boardGridRef.current;
      if (!grid) return;
      const rect = grid.getBoundingClientRect();
      const sq = pointToSquare(e.clientX, e.clientY, rect, orientation);
      if (!sq) return;

      const piece = getPieceAt(sq);
      if (!piece || !canPickSide(piece.color)) return;

      pointerDragRef.current = {
        pointerId: e.pointerId,
        from: sq,
        type: piece.type,
        color: piece.color,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        activeDrag: false,
        squareSize: rect.width / 8,
      };
    },
    [interactive, isBoardGameOver, orientation, getPieceAt, canPickSide],
  );

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = pointerDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    drag.lastX = e.clientX;
    drag.lastY = e.clientY;

    if (!drag.activeDrag) {
      const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      const dragThreshold = e.pointerType === 'touch' ? 7 : 4;
      if (dist < dragThreshold) return;
      drag.activeDrag = true;
      const grid = boardGridRef.current;
      if (grid) {
        try {
          grid.setPointerCapture(e.pointerId);
        } catch {
          // Ignore in headless environments
        }
      }
      setSelected(drag.from);
      setActiveDragPiece({
        square: drag.from,
        type: drag.type,
        color: drag.color,
        sizePx: drag.squareSize,
        initialX: e.clientX,
        initialY: e.clientY,
      });
      return;
    }

    // Transform-only DOM update: zero React setState on pointermove!
    const layer = dragLayerRef.current;
    if (layer) {
      const half = drag.squareSize / 2;
      layer.style.transform = `translate3d(${e.clientX - half}px, ${e.clientY - half}px, 0)`;
    }
  }, []);

  const finishPointerDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const drag = pointerDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      finalizeDragMove(e.clientX, e.clientY, cancelled);
    },
    [finalizeDragMove],
  );

  // Cache static board geometry for current orientation
  const boardGeometry = useMemo(() => {
    const ranks = orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
    const cols = orientation === 'white' ? [...FILES] : [...FILES].reverse();
    return ranks.flatMap((rank) =>
      cols.map((file) => {
        const square = `${file}${rank}` as Square;
        const isLight = (rank + FILES.indexOf(file)) % 2 === 0;
        return { square, rank, file, isLight };
      }),
    );
  }, [orientation]);

  const isCheckmateShowcase =
    gameOverBanner?.badge.toLowerCase() === 'checkmate' && bannerReadyKey !== bannerKey;

  const boardTransitionClass = boardTransition
    ? boardTransition.kind === 'theme'
      ? `ind-board-theme-swap-${boardTransition.slot}`
      : boardTransition.kind === 'flip-black'
        ? `ind-board-flip-black-${boardTransition.slot}`
        : `ind-board-flip-white-${boardTransition.slot}`
    : '';

  return (
    <ReelBoardFrame
      enabled={reelEnabled}
      introActive={reelIntroActive}
      checkShakeKey={reelCheckShakeKey}
      checkmateActive={Boolean(reelEnabled && isCheckmateShowcase)}
    >
      <div
        data-animation-style={animationStyle}
        data-reel-mode={reelEnabled ? 'on' : 'off'}
        data-board-theme={boardTheme}
        data-high-contrast={highContrast ? 'on' : 'off'}
        data-orientation={orientation}
        data-board-transition={boardTransition?.kind}
        className={`relative w-full h-full aspect-square rounded-lg overflow-hidden select-none ${
          highContrast
            ? 'ring-2 ring-amber-400/90'
            : 'ring-1 ring-black/15 dark:ring-white/10'
        }`}
        style={{ touchAction: 'pan-y', WebkitTapHighlightColor: 'transparent' }}
      >
        <div
          ref={boardGridRef}
          className={`board-grid${boardTransitionClass ? ` ${boardTransitionClass}` : ''}`}
          role="grid"
          aria-label="Chessboard"
          data-testid="chessboard"
          onDragStart={(e) => e.preventDefault()}
          onContextMenu={(e) => {
            e.preventDefault();
          }}
          onPointerDown={(e) => {
            if (e.button === 2 && e.pointerType === 'mouse') {
              const grid = boardGridRef.current;
              if (!grid) return;
              const rect = grid.getBoundingClientRect();
              const sq = pointToSquare(e.clientX, e.clientY, rect, orientation);
              rightDragFromRef.current = sq;
              return;
            }
            handlePointerDown(e);
          }}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => {
            if (e.button === 2 && e.pointerType === 'mouse') {
              const startSq = rightDragFromRef.current;
              rightDragFromRef.current = null;
              if (premove && onClearPremove) {
                onClearPremove();
              }
              const grid = boardGridRef.current;
              if (!grid || !startSq) return;
              const rect = grid.getBoundingClientRect();
              const endSq = pointToSquare(e.clientX, e.clientY, rect, orientation);
              if (!endSq) return;
              const color: 'emerald' | 'amber' | 'rose' = e.shiftKey
                ? 'emerald'
                : e.altKey
                  ? 'amber'
                  : 'rose';
              if (startSq === endSq) {
                setMarkedSquares((curr) => {
                  const next = { ...curr };
                  if (next[endSq] === color) delete next[endSq];
                  else next[endSq] = color;
                  return next;
                });
              } else {
                setDrawnArrows((curr) => {
                  const existsIdx = curr.findIndex(
                    (a) => a.from === startSq && a.to === endSq && a.color === color,
                  );
                  if (existsIdx >= 0) {
                    return curr.filter((_, i) => i !== existsIdx);
                  }
                  return [...curr, { from: startSq, to: endSq, color }];
                });
              }
              return;
            }
            finishPointerDrag(e, false);
          }}
          onPointerCancel={(e) => {
            rightDragFromRef.current = null;
            finishPointerDrag(e, true);
          }}
        >
          {boardGeometry.map(({ square, rank, file, isLight }) => {
            const piece = currentSnapshot.get(square) ?? null;
            const isSelected = selected === square;
            const isLast = lastMove?.from === square || lastMove?.to === square;
            const isHint = hintMove?.from === square || hintMove?.to === square;
            const isPremove = premove?.from === square || premove?.to === square;
            const isTarget = !isPremoveTurn && legalTargets.has(square);
            const isCheckedKing = checkedKingSquares.has(square);

            // Colorblind-safe high-contrast palette (crisp Ivory & Slate-Blue with Amber highlights)
            let bgColor = highContrast
              ? isLight
                ? '#F4F1E8'
                : '#3B6588'
              : isLight
                ? theme.light
                : theme.dark;
            if (isLast) {
              bgColor = highContrast
                ? isLight
                  ? '#F4D57A'
                  : '#B58927'
                : isLight
                  ? theme.lastLight
                  : theme.lastDark;
            }
            if (isSelected) bgColor = highContrast ? '#E09F1F' : theme.selected;

            const labelColor = highContrast
              ? isLight
                ? '#1F3B52'
                : '#F8F6F0'
              : isLight
                ? theme.dark
                : theme.light;
            const draggable = Boolean(piece && canPickSide(piece.color));
            const isHiddenByDrag = activeDragPiece?.square === square;

            return (
              <BoardSquare
                key={square}
                square={square}
                rank={rank}
                file={file}
                bgColor={bgColor}
                labelColor={labelColor}
                showRankLabel={showCoordinates && file === (orientation === 'white' ? 'a' : 'h')}
                showFileLabel={showCoordinates && rank === (orientation === 'white' ? 1 : 8)}
                pieceType={piece?.type ?? null}
                pieceColor={piece?.color ?? null}
                pieceStyle={pieceStyle}
                cartoonPieces={cartoonPieces}
                draggable={draggable}
                isHiddenByDrag={isHiddenByDrag}
                isTarget={isTarget}
                isHint={isHint}
                isPremove={isPremove}
                markColor={markedSquares[square] ?? null}
                isCheckedKing={isCheckedKing}
                isCheckmateShowcase={isCheckmateShowcase}
                reelEnabled={reelEnabled}
                reelCheckShakeKey={reelCheckShakeKey}
                reelMoveBadgeValue={
                  reelEnabled && reelMoveBadge?.square === square ? reelMoveBadge.badge : null
                }
                reelMoveBadgeKey={
                  reelEnabled && reelMoveBadge?.square === square ? reelMoveBadge.key : null
                }
                captureEffect={
                  reelEnabled && captureEffect?.square === square ? captureEffect.piece : null
                }
                onSquareClick={handleSquareClick}
                registerPieceRef={registerPieceRef}
              />
            );
          })}
        </div>

        {/* Queued Premove Dashed Arrow Overlay */}
        {premove && (() => {
          const start = squareToBoardCenterPct(premove.from, orientation);
          const end = squareToBoardCenterPct(premove.to, orientation);
          if (!start || !end) return null;
          const dx = end.x - start.x;
          const dy = end.y - start.y;
          const len = Math.hypot(dx, dy);
          if (len < 0.1) return null;
          const ux = dx / len;
          const uy = dy / len;
          const x1 = start.x + ux * 2.2;
          const y1 = start.y + uy * 2.2;
          const x2 = end.x - ux * 3.1;
          const y2 = end.y - uy * 3.1;
          return (
            <svg
              viewBox="0 0 100 100"
              aria-hidden="true"
              data-testid="premove-arrow"
              className="absolute inset-0 w-full h-full pointer-events-none z-[15]"
            >
              <defs>
                <marker
                  id="ind-premove-arrowhead"
                  markerWidth="4.2"
                  markerHeight="4.2"
                  refX="2.4"
                  refY="2.1"
                  orient="auto"
                  markerUnits="strokeWidth"
                >
                  <path d="M 0 0 L 4.2 2.1 L 0 4.2 z" fill="#38bdf8" fillOpacity="0.92" />
                </marker>
              </defs>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="#38bdf8"
                strokeWidth="1.9"
                strokeOpacity="0.88"
                strokeLinecap="round"
                strokeDasharray="2.8 2.2"
                markerEnd="url(#ind-premove-arrowhead)"
              />
            </svg>
          );
        })()}

        {/* User Right-Click Drawn Tactical Arrows Overlay */}
        {drawnArrows.length > 0 && (
          <svg
            viewBox="0 0 100 100"
            aria-hidden="true"
            data-testid="drawn-arrows-overlay"
            className="absolute inset-0 w-full h-full pointer-events-none z-[16]"
          >
            <defs>
              <marker id="ind-draw-arrow-emerald" markerWidth="4.4" markerHeight="4.4" refX="2.5" refY="2.2" orient="auto" markerUnits="strokeWidth">
                <path d="M 0 0 L 4.4 2.2 L 0 4.4 z" fill="#10b981" fillOpacity="0.92" />
              </marker>
              <marker id="ind-draw-arrow-amber" markerWidth="4.4" markerHeight="4.4" refX="2.5" refY="2.2" orient="auto" markerUnits="strokeWidth">
                <path d="M 0 0 L 4.4 2.2 L 0 4.4 z" fill="#f59e0b" fillOpacity="0.92" />
              </marker>
              <marker id="ind-draw-arrow-rose" markerWidth="4.4" markerHeight="4.4" refX="2.5" refY="2.2" orient="auto" markerUnits="strokeWidth">
                <path d="M 0 0 L 4.4 2.2 L 0 4.4 z" fill="#f43f5e" fillOpacity="0.92" />
              </marker>
            </defs>
            {drawnArrows.map((arrow) => {
              const start = squareToBoardCenterPct(arrow.from, orientation);
              const end = squareToBoardCenterPct(arrow.to, orientation);
              if (!start || !end) return null;
              const dx = end.x - start.x;
              const dy = end.y - start.y;
              const len = Math.hypot(dx, dy);
              if (len < 0.1) return null;
              const ux = dx / len;
              const uy = dy / len;
              const hex =
                arrow.color === 'emerald' ? '#10b981' : arrow.color === 'amber' ? '#f59e0b' : '#f43f5e';
              return (
                <line
                  key={`${arrow.from}-${arrow.to}-${arrow.color}`}
                  x1={start.x + ux * 2.2}
                  y1={start.y + uy * 2.2}
                  x2={end.x - ux * 3.3}
                  y2={end.y - uy * 3.3}
                  stroke={hex}
                  strokeWidth="2.1"
                  strokeOpacity="0.86"
                  strokeLinecap="round"
                  markerEnd={`url(#ind-draw-arrow-${arrow.color})`}
                />
              );
            })}
          </svg>
        )}

        {/* Portal GPU-transform drag layer to document.body so parent transforms/overflow never clip or offset it */}
        {activeDragPiece &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={dragLayerRef}
              data-testid="drag-layer-piece"
              aria-hidden="true"
              className="drag-layer-piece"
              style={{
                width: `${activeDragPiece.sizePx}px`,
                height: `${activeDragPiece.sizePx}px`,
                transform: `translate3d(${activeDragPiece.initialX - activeDragPiece.sizePx / 2}px, ${activeDragPiece.initialY - activeDragPiece.sizePx / 2}px, 0)`,
              }}
            >
              <ChessPieceSvg
                type={activeDragPiece.type}
                color={activeDragPiece.color}
                pieceStyle={pieceStyle}
                cartoonOutline={cartoonPieces}
                className="w-[88%] h-[88%]"
              />
            </div>,
            document.body,
          )}

        {reelEnabled && reelTextPop && (
          <ReelTextPop text={reelTextPop.text} popKey={reelTextPop.key} />
        )}

        {reelEnabled && isCheckmateShowcase && (
          <ReelCheckmateVignette winnerConfetti={true} />
        )}

        {/* Pawn Promotion Picker Modal */}
        {pendingPromotion && (
          <div
            className="absolute inset-0 z-30 ind-modal-backdrop flex items-center justify-center p-4"
            role="dialog"
            aria-label="Choose promotion piece"
          >
            <div className="rounded-2xl border ind-modal-panel p-5">
              <p className="text-xs font-semibold text-[#52555E] dark:text-[#A9B8B0] mb-3.5 text-center">
                Promote pawn to
              </p>
              <div className="grid grid-cols-4 gap-2.5">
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
                    className="w-14 h-14 rounded-xl border ind-modal-well hover:border-[#DFB247] dark:hover:border-[#E9C974] hover:bg-[#DFB247]/10 flex items-center justify-center transition-colors"
                  >
                    <ChessPieceSvg
                      type={sym}
                      color={pendingPromotion.color}
                      pieceStyle={pieceStyle}
                      cartoonOutline={cartoonPieces}
                      className="w-11 h-11"
                    />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPendingPromotion(null)}
                className="mt-3.5 w-full py-1.5 text-xs font-medium text-[#52555E] dark:text-[#A9B8B0] hover:text-[#141518] dark:hover:text-[#FAF5E8] transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Non-blocking CHECK! On-Board Alert Pill */}
        {(isCheck || checkedKingSquares.size > 0) && !isBoardGameOver && !gameOverBanner && (
          <div
            data-testid="board-check-banner"
            aria-live="polite"
            className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3 py-1 rounded-full bg-rose-600 text-white text-[11px] font-bold tracking-wider uppercase shadow-md"
          >
            CHECK!
          </div>
        )}

        {/* On-board Checkmate Reel Showcase Stamp */}
        {isCheckmateShowcase && (
          <div
            key={`mate-stamp-${reelShowcaseTick}`}
            data-testid="checkmate-reel-stamp"
            aria-hidden="true"
            className="absolute inset-0 z-25 pointer-events-none flex items-center justify-center"
          >
            <div
              className={`px-6 py-2.5 rounded-2xl border-2 font-display text-2xl sm:text-3xl font-black tracking-wider uppercase shadow-2xl animate-reel-stamp ${
                animationPack === 'cinema_reel'
                  ? 'bg-[#0F0F0F]/95 border-[#E8B400] text-[#E8B400]'
                  : animationPack === 'emerald_surge'
                    ? 'bg-[#06281E]/95 border-[#10B981] text-[#34D399]'
                    : animationPack === 'royal_lightning'
                      ? 'bg-[#1D0910]/95 border-[#F43F5E] text-[#FFD54F]'
                      : animationPack === 'sapphire_nova'
                        ? 'bg-[#0B1933]/95 border-[#3B82F6] text-[#93C5FD]'
                        : animationPack === 'amber_comet'
                          ? 'bg-[#281306]/95 border-[#F97316] text-[#FDBA74]'
                          : animationPack === 'aurora_pulse'
                            ? 'bg-[#0B1F24]/95 border-[#2DD4BF] text-[#C4B5FD]'
                            : animationPack === 'solar_crown'
                              ? 'bg-[#1F1704]/95 border-[#FACC15] text-[#FEF08A]'
                              : animationPack === 'crimson_eclipse'
                                ? 'bg-[#210A0E]/95 border-[#DC2626] text-[#FCD34D]'
                                : animationPack === 'obsidian_legend'
                                  ? 'bg-[#0D0F12]/95 border-[#E5B200] text-[#F7E59A]'
                                  : 'bg-[#161616]/95 border-white/25 text-white'
              }`}
            >
              CHECKMATE!
            </div>
          </div>
        )}

        {/* Dismissible Checkmate / Stalemate / Draw Overlay Banner */}
        {gameOverBanner && bannerReadyKey === bannerKey && dismissedBannerKey !== bannerKey && (
          <div
            data-testid="board-result-banner"
            role="dialog"
            aria-label={gameOverBanner.title}
            className="absolute inset-0 z-30 ind-modal-backdrop flex items-center justify-center p-4"
          >
            <div
              className={`relative w-full max-w-xs rounded-2xl border ind-modal-panel p-5 sm:p-6 text-center animate-banner-pop space-y-3.5 ${
                animationPack === 'cinema_reel'
                  ? 'border-[#E8B400] ring-2 ring-[#E8B400]/30'
                  : animationPack === 'emerald_surge'
                    ? 'border-[#10B981] ring-2 ring-[#10B981]/30'
                    : animationPack === 'royal_lightning'
                      ? 'border-[#F43F5E] ring-2 ring-[#E8B400]/40'
                      : animationPack === 'sapphire_nova'
                        ? 'border-[#3B82F6] ring-2 ring-[#60A5FA]/35'
                        : animationPack === 'amber_comet'
                          ? 'border-[#F97316] ring-2 ring-[#FB923C]/35'
                          : animationPack === 'aurora_pulse'
                            ? 'border-[#2DD4BF] ring-2 ring-[#A78BFA]/35'
                            : animationPack === 'solar_crown'
                              ? 'border-[#FACC15] ring-2 ring-[#FDE047]/45'
                              : animationPack === 'crimson_eclipse'
                                ? 'border-[#DC2626] ring-2 ring-[#F59E0B]/40'
                                : animationPack === 'obsidian_legend'
                                  ? 'border-[#E5B200] ring-2 ring-[#E5B200]/35'
                                  : ''
              }`}
            >
              <div className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#DFB247]/15 border border-[#DFB247]/28 text-[#9E7412] dark:text-[#E9C974] text-[11px] font-bold uppercase tracking-wider">
                {gameOverBanner.badge}
              </div>
              <div>
                <h3 className="font-display text-xl font-extrabold text-[#141518] dark:text-[#FAF5E8]">
                  {gameOverBanner.title}
                </h3>
                <p className="text-xs text-[#52555E] dark:text-[#A9B8B0] mt-1">
                  {gameOverBanner.subtitle}
                </p>
              </div>
              {postMatchSummary && (
                <div className="rounded-xl ind-modal-well border p-3 text-[11px] space-y-1.5">
                  <div className="flex items-center justify-between font-mono-num font-bold">
                    <span className="text-[#9E7412] dark:text-[#E9C974]">
                      W: {postMatchSummary.whiteAccuracy}%
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      B: {postMatchSummary.blackAccuracy}%
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 font-mono-num text-[10px] text-[#52555E] dark:text-[#A9B8B0]">
                    <span>Best {postMatchSummary.bestCount}</span>
                    <span>Exc {postMatchSummary.excellentCount}</span>
                    <span>Tricky {postMatchSummary.trickyCount}</span>
                    <span className="text-rose-500 font-semibold">
                      Blund {postMatchSummary.blunderCount}
                    </span>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {onPlayAgain && (
                  <button
                    type="button"
                    data-testid="banner-play-again-btn"
                    onClick={onPlayAgain}
                    className="px-4 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00]"
                  >
                    Play again
                  </button>
                )}
                {onAnalyzeGame && (
                  <button
                    type="button"
                    data-testid="banner-analyze-btn"
                    onClick={onAnalyzeGame}
                    className="px-3.5 py-2 rounded-lg ind-modal-well border hover:border-[#DFB247]/45 text-xs font-semibold transition-colors"
                  >
                    Analyze
                  </button>
                )}
                {onShareOverview && (
                  <button
                    type="button"
                    data-testid="banner-share-btn"
                    onClick={onShareOverview}
                    className="px-3.5 py-2 rounded-lg bg-[#1F6F50] hover:bg-[#17573F] text-[#FAF5E8] text-xs font-semibold transition-colors"
                  >
                    Share
                  </button>
                )}
                {onLeaveMatch && (
                  <button
                    type="button"
                    data-testid="banner-leave-btn"
                    onClick={onLeaveMatch}
                    className="px-3.5 py-2 rounded-lg border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold"
                  >
                    Leave
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDismissedBannerKey(bannerKey)}
                  className="px-3.5 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#244A3B] text-xs font-semibold text-[#52555E] dark:text-[#A9B8B0] hover:text-[#141518] dark:hover:text-[#FAF5E8] hover:border-[#DFB247]/40 transition-colors"
                >
                  View board
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ReelBoardFrame>
  );
});
