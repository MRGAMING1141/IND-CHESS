import { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, FlipVertical2, Play, RotateCcw, Timer } from 'lucide-react';
import {
  computeCoordinateAccuracy,
  formatCoordTimer,
  getDisplayBoardSquares,
  isLightSquare,
  pickRandomTargetSquare,
  updateBestCoordinateScore,
  type CoordinateBestScores,
  type CoordinateOrientation,
  type CoordinateTrainerDuration,
} from '../chess/coordinateTrainer';
import { chessSound } from '../chess/sound';
import { triggerHaptic } from '../chess/haptics';

const BEST_SCORES_KEY = 'indchess_coord_best_v1';

function loadBestScores(): CoordinateBestScores {
  try {
    const raw = localStorage.getItem(BEST_SCORES_KEY);
    if (!raw) return { white: 0, black: 0 };
    const parsed = JSON.parse(raw) as Partial<CoordinateBestScores>;
    return {
      white: typeof parsed.white === 'number' && parsed.white > 0 ? Math.floor(parsed.white) : 0,
      black: typeof parsed.black === 'number' && parsed.black > 0 ? Math.floor(parsed.black) : 0,
    };
  } catch {
    return { white: 0, black: 0 };
  }
}

export function CoordinateTrainerPanel() {
  const [duration, setDuration] = useState<CoordinateTrainerDuration>(30);
  const [orientation, setOrientation] = useState<CoordinateOrientation>('white');
  const [hideCoords, setHideCoords] = useState(true);
  const [phase, setPhase] = useState<'idle' | 'active' | 'finished'>('idle');
  const [secondsLeft, setSecondsLeft] = useState<number>(30);
  const [targetSquare, setTargetSquare] = useState<string>(() => pickRandomTargetSquare());
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [streak, setStreak] = useState(0);
  const [flash, setFlash] = useState<{ square: string; ok: boolean } | null>(null);
  const [bestScores, setBestScores] = useState<CoordinateBestScores>(() => loadBestScores());
  const flashTimerRef = useRef<number | null>(null);

  const squares = useMemo(() => getDisplayBoardSquares(orientation), [orientation]);
  const accuracy = computeCoordinateAccuracy(hits, misses);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (phase !== 'active') return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setPhase('finished');
          chessSound.playGameOver(true);
          triggerHaptic('move');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'finished') return;
    setBestScores((prev) => {
      const next = updateBestCoordinateScore(prev, orientation, hits);
      try {
        localStorage.setItem(BEST_SCORES_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, [phase, hits, orientation]);

  function startSession(nextDuration: CoordinateTrainerDuration = duration) {
    setDuration(nextDuration);
    setSecondsLeft(nextDuration);
    setHits(0);
    setMisses(0);
    setStreak(0);
    setFlash(null);
    setTargetSquare(pickRandomTargetSquare());
    setPhase('active');
    chessSound.playUiClick();
  }

  function stopSession() {
    setPhase('idle');
    setSecondsLeft(duration);
    setFlash(null);
  }

  function handleSquareClick(square: string) {
    if (phase !== 'active') return;
    const ok = square === targetSquare;
    setFlash({ square, ok });
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlash(null), 220);

    if (ok) {
      setHits((h) => h + 1);
      setStreak((s) => s + 1);
      setTargetSquare((prev) => pickRandomTargetSquare(prev));
      chessSound.playMove();
      triggerHaptic('move');
    } else {
      setMisses((m) => m + 1);
      setStreak(0);
      chessSound.playCapture();
      triggerHaptic('wrong');
    }
  }

  return (
    <div data-testid="coordinate-trainer-panel" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 max-w-[540px] w-full mx-auto lg:mx-0 space-y-3">
        {/* Prompt & Timer Bar */}
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/22 bg-white dark:bg-[#0D1C16]/88 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#DFB247]/15 border border-[#DFB247]/40 flex items-center justify-center shrink-0">
              <Crosshair size={18} className="text-[#9E7412] dark:text-[#F2CF6C]" />
            </div>
            <div>
              <div className="text-[11px] text-[#52555E] dark:text-[#A9B8B0]">
                {phase === 'active'
                  ? 'Tap square'
                  : phase === 'finished'
                    ? 'Round complete'
                    : 'Coordinate Vision'}
              </div>
              <div
                data-testid="coord-target-square"
                className="font-mono-num text-2xl font-bold text-[#141518] dark:text-[#FAF5E8] leading-none"
              >
                {phase === 'active' ? targetSquare.toUpperCase() : phase === 'finished' ? `${hits} hits` : '—'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span
              data-testid="coord-timer"
              className={`inline-flex items-center gap-1.5 font-mono-num text-base font-bold px-2.5 py-1 rounded-lg ${
                phase === 'active' && secondsLeft <= 7
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : 'bg-[#DFB247]/15 text-[#8A610C] dark:text-[#F2CF6C]'
              }`}
            >
              <Timer size={14} />
              {formatCoordTimer(secondsLeft)}
            </span>
          </div>
        </div>

        {/* Interactive 8x8 Coordinate Board */}
        <div
          className="aspect-square w-full rounded-xl overflow-hidden border border-[#8C6C2A]/35 dark:border-[#DFB247]/28 grid grid-cols-8 grid-rows-8 select-none shadow-sm"
          role="grid"
          aria-label={`Coordinate training board from ${orientation} perspective`}
        >
          {squares.map((sq, idx) => {
            const light = isLightSquare(sq);
            const row = Math.floor(idx / 8);
            const col = idx % 8;
            const showRank = !hideCoords && col === 0;
            const showFile = !hideCoords && row === 7;
            const isFlashed = flash?.square === sq;
            const flashClass = isFlashed
              ? flash.ok
                ? 'ring-2 ring-inset ring-emerald-400 brightness-110'
                : 'ring-2 ring-inset ring-rose-500 brightness-95'
              : '';
            return (
              <button
                key={sq}
                type="button"
                data-square={sq}
                aria-label={`Square ${sq}`}
                onClick={() => handleSquareClick(sq)}
                className={`relative w-full h-full flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DFB247] ${
                  light ? 'bg-[#E9EDD0] text-[#4E6B32]' : 'bg-[#779952] text-[#E9EDD0]'
                } ${phase === 'active' ? 'cursor-pointer active:brightness-110' : 'cursor-default'} ${flashClass}`}
              >
                {showRank && (
                  <span className="absolute top-0.5 left-1 text-[10px] font-mono-num font-bold opacity-85">
                    {sq[1]}
                  </span>
                )}
                {showFile && (
                  <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-num font-bold opacity-85">
                    {sq[0]}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Controls & Metrics */}
      <div className="lg:col-span-5 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card p-5 space-y-5">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-semibold text-[#141518] dark:text-[#FAF5E8]">
            Board Vision Sprint
          </h2>
          <p className="text-xs text-[#52555E] dark:text-[#A9B8B0]">
            Build instant square recognition for faster calculation and fewer missed checks.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <div className="text-[11px] text-[#52555E] dark:text-[#A9B8B0]">Score</div>
            <div data-testid="coord-score" className="font-mono-num text-2xl font-bold text-[#9E7412] dark:text-[#F2CF6C]">
              {hits}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#52555E] dark:text-[#A9B8B0]">Accuracy</div>
            <div className="font-mono-num text-2xl font-bold text-[#176849] dark:text-[#4EC290]">
              {accuracy}%
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#52555E] dark:text-[#A9B8B0]">Streak</div>
            <div className="font-mono-num text-2xl font-bold text-[#141518] dark:text-[#FAF5E8]">
              {streak}
            </div>
          </div>
        </div>

        <div className="space-y-3 pt-3 border-t border-[#ECECE8] dark:border-[#1F3F32]">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#52555E] dark:text-[#A9B8B0]">Duration</span>
            <div className="flex items-center gap-1.5">
              {([30, 60] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={phase === 'active'}
                  onClick={() => {
                    setDuration(sec);
                    setSecondsLeft(sec);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer ${
                    duration === sec
                      ? 'bg-[#DFB247] text-[#111610]'
                      : 'ind-btn-glass'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#52555E] dark:text-[#A9B8B0]">Board perspective</span>
            <button
              type="button"
              disabled={phase === 'active'}
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              className="ind-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold capitalize disabled:opacity-50 cursor-pointer"
            >
              <FlipVertical2 size={13} />
              {orientation}
            </button>
          </div>

          <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
            <span className="font-medium text-[#52555E] dark:text-[#A9B8B0]">
              Hide coordinates (hard mode)
            </span>
            <input
              type="checkbox"
              checked={hideCoords}
              onChange={(e) => setHideCoords(e.target.checked)}
              className="accent-[#DFB247]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {phase === 'active' ? (
            <button
              type="button"
              data-testid="coord-stop-btn"
              onClick={stopSession}
              className="w-full ind-btn-glass min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={14} />
              End Run
            </button>
          ) : (
            <button
              type="button"
              data-testid="coord-start-btn"
              onClick={() => startSession(duration)}
              className="w-full ind-cta-brass min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play size={14} />
              {phase === 'finished' ? 'Play Again' : `Start ${duration}s Sprint`}
            </button>
          )}
        </div>

        <div className="text-xs font-mono-num text-[#52555E] dark:text-[#98A69E] flex items-center justify-between pt-2 border-t border-[#ECECE8] dark:border-[#1F3F32]">
          <span>Best as White: {bestScores.white}</span>
          <span>Best as Black: {bestScores.black}</span>
        </div>
      </div>
    </div>
  );
}
