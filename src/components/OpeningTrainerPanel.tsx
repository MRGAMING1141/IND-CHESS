import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { BookOpen, CheckCircle2, Lightbulb, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from './ChessBoard';
import {
  OPENING_DRILLS,
  evaluateDrillMove,
  shouldAutoReply,
  type OpeningDrill,
} from '../chess/openingTrainer';
import { chessSound } from '../chess/sound';
import { triggerHaptic } from '../chess/haptics';

const MASTERED_STORAGE_KEY = 'indchess_mastered_openings_v1';

function loadMasteredOpenings(): string[] {
  try {
    const raw = localStorage.getItem(MASTERED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function OpeningTrainerPanel() {
  const { prefs, notify } = useApp();
  const [masteredIds, setMasteredIds] = useState<string[]>(() => loadMasteredOpenings());
  const [selectedDrill, setSelectedDrill] = useState<OpeningDrill>(() => OPENING_DRILLS[0]);
  const [chess, setChess] = useState(() => new Chess());
  const [plyIndex, setPlyIndex] = useState(0);
  const [status, setStatus] = useState<'active' | 'wrong' | 'complete'>('active');
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [hintMove, setHintMove] = useState<{ from: string; to: string } | null>(null);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const replyTimerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  function startDrill(drill: OpeningDrill) {
    clearTimer();
    const fresh = new Chess();
    setSelectedDrill(drill);
    setChess(fresh);
    setPlyIndex(0);
    setStatus('active');
    setLastMove(null);
    setHintMove(null);
    setAwaitingReply(false);

    if (shouldAutoReply(drill, 0)) {
      const openingSan = drill.moves[0];
      setAwaitingReply(true);
      replyTimerRef.current = window.setTimeout(() => {
        replyTimerRef.current = null;
        setAwaitingReply(false);
        const after = new Chess();
        const mv = after.move(openingSan);
        if (mv) {
          setChess(after);
          setLastMove({ from: mv.from, to: mv.to });
          setPlyIndex(1);
          chessSound.playMove();
        }
      }, 320);
    }
  }

  function handleShowHint() {
    if (status === 'complete' || awaitingReply) return;
    const expectedSan = selectedDrill.moves[plyIndex];
    if (!expectedSan) return;
    const probe = new Chess(chess.fen());
    const mv = probe.move(expectedSan);
    if (!mv) return;
    setHintMove({ from: mv.from, to: mv.to });
    triggerHaptic('hint');
    notify(`Next book move: ${expectedSan}`, 'info');
  }

  function handleMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (status === 'complete' || awaitingReply) return;
    const attemptBoard = new Chess(chess.fen());
    const mv = attemptBoard.move({ from, to, promotion });
    if (!mv) return;

    const evalRes = evaluateDrillMove(selectedDrill, plyIndex, mv.san);
    if (!evalRes.ok) {
      setStatus('wrong');
      triggerHaptic('wrong');
      chessSound.playCapture();
      notify(`Expected ${evalRes.expectedSan ?? 'book move'} in the ${selectedDrill.name}.`, 'error');
      return;
    }

    setChess(attemptBoard);
    setLastMove({ from: mv.from, to: mv.to });
    setHintMove(null);
    setStatus(evalRes.isComplete ? 'complete' : 'active');
    setPlyIndex(evalRes.nextPlyIndex);

    if (evalRes.isComplete) {
      chessSound.playGameOver(true);
      if (!masteredIds.includes(selectedDrill.id)) {
        const updated = [...masteredIds, selectedDrill.id];
        setMasteredIds(updated);
        try {
          localStorage.setItem(MASTERED_STORAGE_KEY, JSON.stringify(updated));
        } catch {
          // Ignore storage quota errors
        }
      }
      notify(`Mastered ${selectedDrill.name}!`, 'success');
      return;
    }

    if (mv.captured) chessSound.playCapture();
    else chessSound.playMove();

    if (shouldAutoReply(selectedDrill, evalRes.nextPlyIndex)) {
      const replySan = selectedDrill.moves[evalRes.nextPlyIndex];
      clearTimer();
      setAwaitingReply(true);
      replyTimerRef.current = window.setTimeout(() => {
        replyTimerRef.current = null;
        setAwaitingReply(false);
        const afterReply = new Chess(attemptBoard.fen());
        const replyMv = afterReply.move(replySan);
        if (replyMv) {
          setChess(afterReply);
          setLastMove({ from: replyMv.from, to: replyMv.to });
          const nextIdx = evalRes.nextPlyIndex + 1;
          setPlyIndex(nextIdx);
          if (nextIdx >= selectedDrill.moves.length) {
            setStatus('complete');
            chessSound.playGameOver(true);
            if (!masteredIds.includes(selectedDrill.id)) {
              const updated = [...masteredIds, selectedDrill.id];
              setMasteredIds(updated);
              try {
                localStorage.setItem(MASTERED_STORAGE_KEY, JSON.stringify(updated));
              } catch {
                // Ignore storage quota errors
              }
            }
            notify(`Mastered ${selectedDrill.name}!`, 'success');
          } else {
            chessSound.playMove();
          }
        }
      }, 340);
    }
  }

  const linePreview = useMemo(() => {
    const pairs: string[] = [];
    for (let i = 0; i < selectedDrill.moves.length; i += 2) {
      const num = Math.floor(i / 2) + 1;
      const w = i < plyIndex ? selectedDrill.moves[i] : '…';
      const b =
        i + 1 < selectedDrill.moves.length
          ? i + 1 < plyIndex
            ? selectedDrill.moves[i + 1]
            : '…'
          : '';
      pairs.push(`${num}. ${w}${b ? ` ${b}` : ''}`);
    }
    return pairs.join('  ');
  }, [selectedDrill.moves, plyIndex]);

  return (
    <div data-testid="opening-trainer-panel" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 max-w-[580px] w-full mx-auto lg:mx-0 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono-num text-xs font-bold text-[#9E7412] dark:text-[#F2CF6C]">
                {selectedDrill.eco}
              </span>
              <h2 className="text-sm sm:text-base font-bold text-[#141518] dark:text-[#FAF5E8] truncate">
                {selectedDrill.name}
                {selectedDrill.variation ? ` · ${selectedDrill.variation}` : ''}
              </h2>
            </div>
            <p className="text-xs text-[#52555E] dark:text-[#A9B8B0]">
              Play as {selectedDrill.side === 'w' ? 'White' : 'Black'} · Move{' '}
              {Math.min(plyIndex + 1, selectedDrill.moves.length)} of {selectedDrill.moves.length}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {status !== 'complete' && (
              <button
                type="button"
                data-testid="opening-hint-btn"
                onClick={handleShowHint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C9971F]/65 dark:border-[#DFB247]/65 bg-[#DFB247]/22 hover:bg-[#DFB247]/32 text-[#7A5608] dark:text-[#F6D67B] text-xs font-bold cursor-pointer"
              >
                <Lightbulb size={13} />
                Hint
              </button>
            )}
            <button
              type="button"
              onClick={() => startDrill(selectedDrill)}
              className="ind-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <RotateCcw size={13} />
              Reset
            </button>
          </div>
        </div>

        <div className="-mx-2 sm:mx-0">
          <ChessBoard
            fen={chess.fen()}
            orientation={selectedDrill.side === 'w' ? 'white' : 'black'}
            boardTheme={prefs.boardTheme}
            pieceStyle={prefs.pieceStyle}
            animationStyle={prefs.pieceAnimation}
            animationPack={prefs.animationPack}
            showCoordinates={prefs.showCoordinates}
            highContrast={prefs.highContrastBoard}
            showHintArrows={Boolean(hintMove)}
            interactive={status !== 'complete' && !awaitingReply}
            allowedColor={selectedDrill.side}
            lastMove={lastMove}
            hintMove={hintMove}
            onMove={handleMove}
          />
        </div>

        <div
          className={`rounded-xl border px-4 py-3 text-xs space-y-1.5 ${
            status === 'complete'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : status === 'wrong'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                : 'border-[#E5E5E2] dark:border-[#1F3F32] bg-white dark:bg-[#0D1C16]/88 text-[#52555E] dark:text-[#BAC6BD]'
          }`}
        >
          <div className="font-semibold">
            {status === 'complete'
              ? `Line complete! You mastered the ${selectedDrill.name}.`
              : status === 'wrong'
                ? 'That deviates from the main line — try again or tap Hint.'
                : selectedDrill.summary}
          </div>
          <div className="font-mono-num text-[11px] opacity-90">{linePreview}</div>
        </div>
      </div>

      <div className="lg:col-span-5 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5E5E2] dark:border-[#1F3F32] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#141518] dark:text-[#FAF5E8]">
            <BookOpen size={15} className="text-[#DFB247]" />
            Opening Drills ({masteredIds.length}/{OPENING_DRILLS.length})
          </div>
          <span className="text-[11px] font-mono-num text-[#52555E] dark:text-[#A9B8B0]">
            ECO Book
          </span>
        </div>
        <div className="divide-y divide-[#ECECE8] dark:divide-[#1F3F32] max-h-[540px] overflow-y-auto">
          {OPENING_DRILLS.map((drill) => {
            const active = drill.id === selectedDrill.id;
            const mastered = masteredIds.includes(drill.id);
            return (
              <button
                key={drill.id}
                type="button"
                onClick={() => startDrill(drill)}
                className={`w-full text-left px-4 py-3 flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#DFB247]/12 dark:bg-[#DFB247]/14'
                    : 'hover:bg-black/[0.025] dark:hover:bg-[#132920]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-[11px] font-bold text-[#9E7412] dark:text-[#F2CF6C]">
                      {drill.eco}
                    </span>
                    <span className="text-sm font-semibold text-[#141518] dark:text-[#FAF5E8] truncate">
                      {drill.name}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#52555E] dark:text-[#9CA3AF] mt-0.5 truncate">
                    {drill.side === 'w' ? 'White' : 'Black'} · {drill.moves.length} plies
                    {drill.variation ? ` · ${drill.variation}` : ''}
                  </div>
                </div>
                {mastered && (
                  <CheckCircle2 size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
