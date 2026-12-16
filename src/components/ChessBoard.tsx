import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  squareToCoords,
  type CustomGameState,
} from '../chess/customRules';
import {
  buildDustBurstParticles,
  buildPieceFlightKeyframes,
  computeHintArrowGeometry,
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
  findBestAttackArrowForSelectedSquare,
  getReelSpeedTiming,
  shouldDisableReelAnimations,
  type ReelGameContext,
} from '../chess/reelLogic';
import { chessSound } from '../chess/sound';
import {
  ReelAttackArrow,
  ReelBoardFrame,
  ReelCapturePop,
  ReelCheckmateKingSkull,
  ReelCheckmateVignette,
  ReelCheckPulse,
  ReelMoveBadge,
  ReelTextPop,
} from '../animations/ReelMode';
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

const DUST_PARTICLES = buildDustBurstParticles(14);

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
  showHintArrow?: boolean;
  isCheck?: boolean;
  gameOverBanner?: BoardGameOverBanner | null;
  reelContext?: ReelGameContext;
  reelMode?: ReelModePreference;
  reelSpeed?: ReelSpeedMode;
  reelMoveBadge?: { square: string; badge: '!!' | '??'; key: string } | null;
  reelTextPop?: { text: string; key: string | number } | null;
  expectedMoveUci?: string | null;
  onPlayAgain?: () => void;
  onAnalyzeGame?: () => void;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
}

export function ChessBoard({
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
  showHintArrow = true,
  isCheck = false,
  gameOverBanner = null,
  reelContext = 'local',
  reelMode = 'auto',
  reelSpeed = 'fast',
  reelMoveBadge = null,
  reelTextPop = null,
  expectedMoveUci = null,
  onPlayAgain,
  onAnalyzeGame,
  onMove,
}: ChessBoardProps) {
  const [selected, setSelected] = useState<Square | null>(null);
  const [dragFrom, setDragFrom] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: PieceColor;
  } | null>(null);
  const [animatingSquares, setAnimatingSquares] = useState<string[]>([]);
  const [originTrailSquare, setOriginTrailSquare] = useState<string | null>(null);
  const [captureEffect, setCaptureEffect] = useState<CaptureEffectState | null>(null);
  const [dismissedBannerKey, setDismissedBannerKey] = useState<string | null>(null);
  const [bannerReadyKey, setBannerReadyKey] = useState<string | null>(null);
  const [reelShowcaseTick, setReelShowcaseTick] = useState<number>(0);
  const [reelCheckShakeKey, setReelCheckShakeKey] = useState<number>(0);
  const [reelIntroActive, setReelIntroActive] = useState<boolean>(false);
  const [attackArrow, setAttackArrow] = useState<{ from: string; to: string; key: number } | null>(null);
  const pointerDragFromRef = useRef<Square | null>(null);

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

  // AttackArrow on selected piece in Puzzle / Lesson (fades after 800ms)
  useEffect(() => {
    if (!reelEnabled || (reelContext !== 'puzzles' && reelContext !== 'lessons') || !selected || customState) {
      setAttackArrow(null);
      return;
    }
    const target = findBestAttackArrowForSelectedSquare(fen, selected, expectedMoveUci);
    if (!target) {
      setAttackArrow(null);
      return;
    }
    setAttackArrow({ from: target.from, to: target.to, key: Date.now() });
    const t = window.setTimeout(() => setAttackArrow(null), reelTiming.arrowFadeMs);
    return () => window.clearTimeout(t);
  }, [reelEnabled, reelContext, selected, fen, customState, expectedMoveUci, reelTiming.arrowFadeMs]);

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

  const pieceElementRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevBoardSnapshotRef = useRef<{
    boardKey: string;
    pieces: Map<string, BoardPieceSnapshot>;
  } | null>(null);
  const captureTimerRef = useRef<number | null>(null);
  const animTimerRef = useRef<number | null>(null);

  const chess = useMemo(() => (customState ? null : new Chess(fen)), [fen, customState]);
  const theme = BOARD_THEMES[boardTheme] ?? BOARD_THEMES.forest;

  const isBoardGameOver = customState ? customState.result !== '*' : Boolean(chess?.isGameOver());
  const currentTurn: PieceColor = customState ? customState.turn : chess ? chess.turn() : 'w';

  const currentBoardKey = useMemo(
    () => (customState ? `c:${customState.history.length}:${customState.turn}` : `f:${fen}`),
    [customState, fen],
  );

  const currentSnapshot = useMemo(
    () => (customState ? snapshotBoardFromMatrix(customState.board) : snapshotBoardFromFen(fen)),
    [customState, fen],
  );

  // Clean up transient animation timers on unmount
  useEffect(() => {
    return () => {
      if (captureTimerRef.current) window.clearTimeout(captureTimerRef.current);
      if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
    };
  }, []);

  // Trigger smooth compositor piece movement, origin trail & capture dust burst on every move
  useLayoutEffect(() => {
    const prev = prevBoardSnapshotRef.current;
    prevBoardSnapshotRef.current = { boardKey: currentBoardKey, pieces: currentSnapshot };

    if (!prev || prev.boardKey === currentBoardKey || !lastMove) {
      return;
    }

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

    // 1. Capture burst + fading/shattering captured piece ghost (or Reel CapturePop)
    const captured = detectCapturedPieceForMove(prev.pieces, currentSnapshot, from, to);
    if (captured) {
      if (captureTimerRef.current) window.clearTimeout(captureTimerRef.current);
      setCaptureEffect({
        key: Date.now() + Math.random(),
        square: captured.square,
        piece: captured.piece,
      });
      if (reelEnabled) {
        chessSound.playCapturePop();
      }
      captureTimerRef.current = window.setTimeout(() => {
        setCaptureEffect(null);
      }, reelEnabled ? reelTiming.capturePopMs : 500);
    }

    // Trigger CheckPulse 4px board shake when check arrives
    if (reelEnabled && (isCheck || (chess && chess.inCheck()))) {
      setReelCheckShakeKey((k) => k + 1);
    }

    // 2. Smooth slide / jump / Reel MoveSlide bounce flight from `from` -> `to`
    const flightsToRun: Array<{
      moveFrom: string;
      moveTo: string;
      pieceType: PieceSymbol;
    }> = [{ moveFrom: from, moveTo: to, pieceType: movedPiece.type }];

    const rookCompanion = getCastlingRookCompanionMove(from, to, movedPiece.type);
    if (rookCompanion && currentSnapshot.get(rookCompanion.to)?.type === 'r') {
      flightsToRun.push({
        moveFrom: rookCompanion.from,
        moveTo: rookCompanion.to,
        pieceType: 'r',
      });
    }

    const activeTargets: string[] = [];
    let maxDurationMs = 0;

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
        pieceType: item.pieceType,
      });
      const durationMs = reelEnabled ? reelTiming.moveMs : flight.durationMs;
      const keyframes = reelEnabled
        ? [
            {
              transform: `translate3d(${delta.dxSquares * 100}%, ${delta.dySquares * 100}%, 0) scale(1)`,
            },
            {
              transform: 'translate3d(0, 0, 0) scale(1.08)',
              offset: 0.78,
            },
            {
              transform: 'translate3d(0, 0, 0) scale(1)',
            },
          ]
        : flight.keyframes;
      maxDurationMs = Math.max(maxDurationMs, durationMs);
      activeTargets.push(item.moveTo);

      try {
        el.animate(keyframes, {
          duration: durationMs,
          easing: reelEnabled ? 'cubic-bezier(0.22, 1, 0.36, 1)' : flight.easing,
          fill: 'none',
        });
      } catch {
        // Ignore WAAPI fallback errors in non-DOM test environments
      }
    }

    if (activeTargets.length === 0) return;

    setAnimatingSquares(activeTargets);
    setOriginTrailSquare(from);
    if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
    animTimerRef.current = window.setTimeout(() => {
      setAnimatingSquares([]);
      setOriginTrailSquare((curr) => (curr === from ? null : curr));
    }, maxDurationMs + 40);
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
  ]);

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

  const hintArrow = useMemo(() => {
    if (!showHintArrow || !hintMove) return null;
    return computeHintArrowGeometry(hintMove.from, hintMove.to, orientation);
  }, [showHintArrow, hintMove, orientation]);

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

  const isCheckmateShowcase =
    gameOverBanner?.badge.toLowerCase() === 'checkmate' && bannerReadyKey !== bannerKey;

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
        className="relative w-full aspect-square rounded-lg overflow-hidden ring-1 ring-black/15 dark:ring-white/10 shadow-[0_14px_34px_-12px_rgba(0,0,0,0.45)] select-none"
      >
        <div
          className="grid grid-cols-8 grid-rows-8 w-full h-full touch-manipulation"
          role="grid"
          aria-label="Chessboard"
          data-testid="chessboard"
          onPointerUp={(e) => {
            if (e.pointerType !== 'touch') return;
            const startSq = pointerDragFromRef.current;
            pointerDragFromRef.current = null;
            if (!startSq || !interactive || isBoardGameOver) return;
            const targetEl = document
              .elementFromPoint(e.clientX, e.clientY)
              ?.closest('[data-square]') as HTMLElement | null;
            const dropSq = targetEl?.dataset.square as Square | undefined;
            if (dropSq && dropSq !== startSq) {
              attemptMove(startSq, dropSq);
            }
          }}
          onPointerCancel={() => {
            pointerDragFromRef.current = null;
          }}
        >
        {squares.map(({ square, rank, file, isLight, piece }) => {
          const isSelected = selected === square;
          const isLast = lastMove?.from === square || lastMove?.to === square;
          const isHint = hintMove?.from === square || hintMove?.to === square;
          const isTarget = legalTargets.has(square);
          const isCheckedKing = checkedKingSquares.has(square);
          const isAnimating = animatingSquares.includes(square);
          const hasCaptureEffect = captureEffect?.square === square;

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
              data-animating={isAnimating ? 'true' : undefined}
              style={{ backgroundColor: bg }}
              onPointerDown={(e) => {
                if (e.pointerType === 'touch' && draggable) {
                  pointerDragFromRef.current = square;
                }
              }}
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
              className={`relative flex items-center justify-center p-0 border-0 aspect-square min-w-0 min-h-0 focus-visible:z-10 ${
                isAnimating ? 'z-20' : ''
              }`}
            >
              {originTrailSquare === square && (
                <span
                  aria-hidden="true"
                  className="absolute inset-2 rounded-full border-2 border-[#E8B400]/75 animate-origin-trail pointer-events-none z-[2]"
                />
              )}

              {isCheckedKing && reelEnabled && (
                <ReelCheckPulse pulseKey={reelCheckShakeKey} />
              )}

              {isCheckedKing && !reelEnabled && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none bg-rose-600/45 ring-2 ring-inset ring-rose-500"
                />
              )}

              {isCheckedKing && isCheckmateShowcase && reelEnabled && <ReelCheckmateKingSkull />}

              {isCheckedKing &&
                gameOverBanner?.badge.toLowerCase() === 'checkmate' &&
                bannerReadyKey !== bannerKey && (
                  <span
                    key={`mate-king-${reelShowcaseTick}`}
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center pointer-events-none z-[18]"
                  >
                    <span className="absolute w-[110%] h-[110%] rounded-full border-[3px] border-[#E8B400] animate-reel-ring" />
                    <span className="absolute w-[110%] h-[110%] rounded-full border-2 border-rose-400 animate-reel-ring-delayed" />
                  </span>
                )}

              {reelEnabled && reelMoveBadge?.square === square && (
                <ReelMoveBadge badge={reelMoveBadge.badge} badgeKey={reelMoveBadge.key} />
              )}

              {isHint && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0.5 rounded-sm border-2 border-[#E8B400] pointer-events-none"
                />
              )}

              {/* Captured piece shatter/fade ghost + dust burst or Reel CapturePop */}
              {hasCaptureEffect && captureEffect && reelEnabled && (
                <ReelCapturePop
                  piece={captureEffect.piece}
                  pieceStyle={pieceStyle}
                  cartoonOutline={cartoonPieces}
                />
              )}
              {hasCaptureEffect && captureEffect && !reelEnabled && (
                <span
                  key={captureEffect.key}
                  data-testid="capture-burst"
                  aria-hidden="true"
                  className="absolute inset-0 flex items-center justify-center pointer-events-none z-[15]"
                >
                  <span className="absolute w-[88%] h-[88%] rounded-full bg-[#FFF7D6]/75 animate-impact-flash pointer-events-none" />
                  <span className="w-full h-full flex items-center justify-center animate-captured-shatter">
                    <ChessPieceSvg
                      type={captureEffect.piece.type}
                      color={captureEffect.piece.color}
                      pieceStyle={pieceStyle}
                      cartoonOutline={cartoonPieces}
                    />
                  </span>
                  {animationPack === 'cinema_reel' && (
                    <>
                      <span className="absolute w-[95%] h-[95%] rounded-full border-[3px] border-[#E8B400] animate-reel-ring pointer-events-none" />
                      <span className="absolute w-[95%] h-[95%] rounded-full border-2 border-[#FFF3B0] animate-reel-ring-delayed pointer-events-none" />
                    </>
                  )}
                  {animationPack === 'emerald_surge' && (
                    <>
                      <span className="absolute w-[95%] h-[95%] rounded-full border-[3px] border-[#10B981] animate-reel-ring pointer-events-none" />
                      <span className="absolute w-[95%] h-[95%] rounded-full border-2 border-[#6EE7B7] animate-reel-ring-delayed pointer-events-none" />
                    </>
                  )}
                  {DUST_PARTICLES.map((p) => (
                    <span
                      key={p.id}
                      className="absolute rounded-full animate-dust-burst shadow-[0_0_4px_rgba(0,0,0,0.35)]"
                      style={
                        {
                          width: `${p.sizePx}px`,
                          height: `${p.sizePx}px`,
                          backgroundColor:
                            animationPack === 'emerald_surge' && p.id % 2 === 0
                              ? '#10B981'
                              : animationPack === 'emerald_surge' && p.id % 3 === 0
                                ? '#6EE7B7'
                                : animationPack === 'cinema_reel' && p.id % 2 === 0
                                  ? '#E8B400'
                                  : p.color,
                          animationDelay: `${p.delayMs}ms`,
                          '--dust-x': `${p.dxPx}px`,
                          '--dust-y': `${p.dyPx}px`,
                        } as React.CSSProperties
                      }
                    />
                  ))}
                </span>
              )}

              {piece && (
                <div
                  ref={(node) => {
                    if (node) pieceElementRefs.current.set(square, node);
                    else pieceElementRefs.current.delete(square);
                  }}
                  draggable={draggable}
                  onDragStart={(e) => {
                    if (!draggable) return;
                    setDragFrom(square);
                    setSelected(square);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', square);
                  }}
                  onDragEnd={() => setDragFrom(null)}
                  className={`w-full h-full flex items-center justify-center will-change-transform ${
                    isAnimating ? 'z-20' : 'z-[1]'
                  } ${
                    reelEnabled &&
                    reelMoveBadge?.badge === '??' &&
                    reelMoveBadge.square === square
                      ? 'reel-blunder-shake-x'
                      : ''
                  } ${
                    reelEnabled &&
                    reelMoveBadge?.badge === '!!' &&
                    reelMoveBadge.square === square
                      ? 'drop-shadow-[0_0_8px_rgba(16,185,129,0.9)]'
                      : ''
                  } ${draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
                >
                  <ChessPieceSvg
                    type={piece.type}
                    color={piece.color}
                    pieceStyle={pieceStyle}
                    cartoonOutline={cartoonPieces}
                  />
                </div>
              )}

              {isTarget && !piece && !(reelEnabled && Boolean(attackArrow)) && (
                <span
                  aria-hidden="true"
                  className="w-[26%] h-[26%] rounded-full bg-black/22 z-[2] pointer-events-none"
                />
              )}

              {isTarget && piece && !(reelEnabled && Boolean(attackArrow)) && (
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

      {/* Reel Mode: AttackArrow (Puzzle/Lesson on piece select), Meme TextPop, Checkmate Red Vignette & Confetti */}
      {reelEnabled && attackArrow && (
        <ReelAttackArrow
          from={attackArrow.from}
          to={attackArrow.to}
          orientation={orientation}
        />
      )}

      {reelEnabled && reelTextPop && (
        <ReelTextPop text={reelTextPop.text} popKey={reelTextPop.key} />
      )}

      {reelEnabled && isCheckmateShowcase && (
        <ReelCheckmateVignette winnerConfetti={true} />
      )}

      {/* Optional Hint Highlight Arrow Overlay */}
      {hintArrow && hintMove && (
        <svg
          key={`hint-arrow-${hintMove.from}-${hintMove.to}-${orientation}`}
          data-testid="board-hint-arrow"
          viewBox="0 0 800 800"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full z-[25] animate-hint-arrow"
        >
          <line
            x1={hintArrow.x1}
            y1={hintArrow.y1}
            x2={hintArrow.x2}
            y2={hintArrow.y2}
            stroke="rgba(15, 15, 15, 0.45)"
            strokeWidth="22"
            strokeLinecap="round"
          />
          <polygon
            points="0,-24 38,0 0,24"
            fill="rgba(15, 15, 15, 0.45)"
            transform={`translate(${hintArrow.tipX} ${hintArrow.tipY}) rotate(${hintArrow.angleDeg}) translate(-34 0)`}
          />
          <line
            x1={hintArrow.x1}
            y1={hintArrow.y1}
            x2={hintArrow.x2}
            y2={hintArrow.y2}
            stroke="#E8B400"
            strokeWidth="14"
            strokeLinecap="round"
          />
          <polygon
            points="0,-20 34,0 0,20"
            fill="#E8B400"
            transform={`translate(${hintArrow.tipX} ${hintArrow.tipY}) rotate(${hintArrow.angleDeg}) translate(-32 0)`}
          />
        </svg>
      )}

      {/* Pawn Promotion Picker Modal */}
      {pendingPromotion && (
        <div
          className="absolute inset-0 z-30 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-label="Choose promotion piece"
        >
          <div className="rounded-xl border border-[#E5E5E2] dark:border-[#262626] bg-white dark:bg-[#161616] p-4 shadow-2xl">
            <p className="text-xs font-medium text-[#52555E] dark:text-[#9CA3AF] mb-3 text-center">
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
                  className="w-14 h-14 rounded-lg border border-[#E5E5E2] dark:border-[#2A2A2A] bg-[#F5F5F3] dark:bg-[#1F1F1F] hover:border-[#E8B400] flex items-center justify-center transition-colors"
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
              className="mt-3 w-full py-1.5 text-xs text-[#52555E] dark:text-[#9CA3AF] hover:text-[#141518] dark:hover:text-white"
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

      {/* On-board Checkmate Reel Showcase Stamp (visible right as mate lands before modal) */}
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
          className="absolute inset-0 z-30 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            className={`relative w-full max-w-xs rounded-2xl border bg-white dark:bg-[#161616] p-5 text-center shadow-2xl animate-banner-pop space-y-3 ${
              animationPack === 'cinema_reel'
                ? 'border-[#E8B400] ring-2 ring-[#E8B400]/30'
                : animationPack === 'emerald_surge'
                  ? 'border-[#10B981] ring-2 ring-[#10B981]/30'
                  : 'border-[#E5E5E2] dark:border-[#2C2C2C]'
            }`}
          >
            {(animationPack === 'cinema_reel' || animationPack === 'emerald_surge') && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 rounded-2xl border-2 animate-reel-ring ${
                  animationPack === 'emerald_surge' ? 'border-[#10B981]' : 'border-[#E8B400]'
                }`}
              />
            )}
            <div className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E8B400]/15 text-[#B58900] dark:text-[#E8B400] text-[11px] font-bold uppercase tracking-wider">
              {gameOverBanner.badge}
            </div>
            <div>
              <h3 className="font-display text-xl font-extrabold text-[#141518] dark:text-[#F4F5F7]">
                {gameOverBanner.title}
              </h3>
              <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-1">
                {gameOverBanner.subtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {onPlayAgain && (
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="px-4 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00]"
                >
                  Play again
                </button>
              )}
              {onAnalyzeGame && (
                <button
                  type="button"
                  onClick={onAnalyzeGame}
                  className="px-3.5 py-2 rounded-lg bg-[#EAEAE6] dark:bg-[#242424] hover:bg-[#DFDFD9] dark:hover:bg-[#303030] text-xs font-semibold"
                >
                  Analyze
                </button>
              )}
              <button
                type="button"
                onClick={() => setDismissedBannerKey(bannerKey)}
                className="px-3.5 py-2 rounded-lg border border-[#E5E5E2] dark:border-[#2E2E2E] text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] hover:text-[#141518] dark:hover:text-white"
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
}
