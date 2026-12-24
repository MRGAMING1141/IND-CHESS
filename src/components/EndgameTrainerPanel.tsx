import { useEffect, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { CheckCircle2, Crown, Lightbulb, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from './ChessBoard';
import {
  ENDGAME_DRILLS,
  evaluateEndgameMove,
  shouldEndgameAutoReply,
  type EndgameDrill,
} from '../chess/endgameTrainer';
import { chessSound } from '../chess/sound';
import { triggerHaptic } from '../chess/haptics';

const MASTERED_KEY = 'indchess_mastered_endgames_v1';

function loadMasteredEndgames(): string[] {
  try {
    const raw = localStorage.getItem(MASTERED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function EndgameTrainerPanel() {
  const { prefs, notify } = useApp();
  const [masteredIds, setMasteredIds] = useState<string[]>(() => loadMasteredEndgames());
  const [selectedDrill, setSelectedDrill] = useState<EndgameDrill>(() => ENDGAME_DRILLS[0]);
  const [chess, setChess] = useState(() => new Chess(ENDGAME_DRILLS[0].fen));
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

  function markMastered(id: string) {
    setMasteredIds((prev) => {
      if (prev.includes(id)) return prev;
      const updated = [...prev, id];
      try {
        localStorage.setItem(MASTERED_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage quota errors
      }
      return updated;
    });
  }

  function startDrill(drill: EndgameDrill) {
    clearTimer();
    setSelectedDrill(drill);
    setChess(new Chess(drill.fen));
    setPlyIndex(0);
    setStatus('active');
    setLastMove(null);
    setHintMove(null);
    setAwaitingReply(false);
  }

  function handleShowHint() {
    if (status === 'complete' || awaitingReply) return;
    const expectedUci = selectedDrill.moves[plyIndex];
    if (!expectedUci) return;
    setHintMove({ from: expectedUci.slice(0, 2), to: expectedUci.slice(2, 4) });
    triggerHaptic('hint');
    notify(`Hint: ${expectedUci.slice(0, 2).toUpperCase()} → ${expectedUci.slice(2, 4).toUpperCase()}`, 'info');
  }

  function handleMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (status === 'complete' || awaitingReply) return;
    const playedUci = `${from}${to}${promotion ?? ''}`;
    const evalRes = evaluateEndgameMove(selectedDrill, plyIndex, playedUci);
    if (!evalRes.ok) {
      setStatus('wrong');
      triggerHaptic('wrong');
      chessSound.playCapture();
      notify(`Not the strongest endgame move. ${selectedDrill.tip}`, 'error');
      return;
    }

    const nextBoard = new Chess(chess.fen());
    const mv = nextBoard.move({ from, to, promotion });
    if (!mv) return;
    setChess(nextBoard);
    setLastMove({ from: mv.from, to: mv.to });
    setHintMove(null);
    setPlyIndex(evalRes.nextPlyIndex);

    if (evalRes.isComplete) {
      setStatus('complete');
      chessSound.playGameOver(true);
      markMastered(selectedDrill.id);
      notify(`Mastered "${selectedDrill.title}"!`, 'success');
      return;
    }

    setStatus('active');
    if (mv.captured) chessSound.playCapture();
    else chessSound.playMove();

    if (shouldEndgameAutoReply(selectedDrill, evalRes.nextPlyIndex)) {
      const replyUci = selectedDrill.moves[evalRes.nextPlyIndex];
      clearTimer();
      setAwaitingReply(true);
      replyTimerRef.current = window.setTimeout(() => {
        replyTimerRef.current = null;
        setAwaitingReply(false);
        const after = new Chess(nextBoard.fen());
        const rMove = after.move({
          from: replyUci.slice(0, 2),
          to: replyUci.slice(2, 4),
          promotion: (replyUci[4] as PieceSymbol | undefined) || undefined,
        });
        if (rMove) {
          setChess(after);
          setLastMove({ from: rMove.from, to: rMove.to });
          const nextIdx = evalRes.nextPlyIndex + 1;
          setPlyIndex(nextIdx);
          if (nextIdx >= selectedDrill.moves.length) {
            setStatus('complete');
            chessSound.playGameOver(true);
            markMastered(selectedDrill.id);
            notify(`Mastered "${selectedDrill.title}"!`, 'success');
          } else {
            chessSound.playMove();
          }
        }
      }, 340);
    }
  }

  return (
    <div data-testid="endgame-trainer-panel" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 max-w-[580px] w-full mx-auto lg:mx-0 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="min-w-0">
            <div className="text-[11px] font-mono-num font-semibold text-[#9E7412] dark:text-[#F2CF6C]">
              {selectedDrill.category} · {selectedDrill.difficulty}
            </div>
            <h2 className="text-sm sm:text-base font-bold text-[#141518] dark:text-[#FAF5E8] truncate">
              {selectedDrill.title}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {status !== 'complete' && (
              <button
                type="button"
                data-testid="endgame-hint-btn"
                onClick={handleShowHint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C9971F]/65 dark:border-[#DFB247]/65 bg-[#DFB247]/22 hover:bg-[#DFB247]/32 text-[#7A5608] dark:text-[#F6D67B] text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                <Lightbulb size={13} />
                Hint
              </button>
            )}
            <button
              type="button"
              onClick={() => startDrill(selectedDrill)}
              className="ind-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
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
          className={`rounded-xl border px-4 py-3 text-xs space-y-1 ${
            status === 'complete'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : status === 'wrong'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                : 'border-[#E5E5E2] dark:border-[#1F3F32] bg-white dark:bg-[#0D1C16]/88 text-[#52555E] dark:text-[#BAC6BD]'
          }`}
        >
          <div className="font-semibold">
            {status === 'complete'
              ? `Endgame complete! ${selectedDrill.tip}`
              : status === 'wrong'
                ? `Try again. ${selectedDrill.tip}`
                : selectedDrill.goal}
          </div>
          <div className="font-mono-num text-[11px] opacity-85">
            {selectedDrill.side === 'w' ? 'White' : 'Black'} to move · Step{' '}
            {Math.min(plyIndex + 1, selectedDrill.moves.length)}/{selectedDrill.moves.length}
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5E5E2] dark:border-[#1F3F32] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#141518] dark:text-[#FAF5E8]">
            <Crown size={15} className="text-[#DFB247]" />
            Endgame Drills ({masteredIds.length}/{ENDGAME_DRILLS.length})
          </div>
          <span className="text-[11px] font-mono-num text-[#52555E] dark:text-[#A9B8B0]">
            Conversion Lab
          </span>
        </div>
        <div className="divide-y divide-[#ECECE8] dark:divide-[#1F3F32] max-h-[540px] overflow-y-auto">
          {ENDGAME_DRILLS.map((drill) => {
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
                  <div className="text-sm font-semibold text-[#141518] dark:text-[#FAF5E8] truncate">
                    {drill.title}
                  </div>
                  <div className="text-[11px] text-[#52555E] dark:text-[#9CA3AF] mt-0.5 font-mono-num">
                    {drill.category} · {drill.difficulty} · {drill.moves.length}{' '}
                    {drill.moves.length === 1 ? 'ply' : 'plies'}
                  </div>
                </div>
                {mastered && <CheckCircle2 size={16} className="text-emerald-500 shrink-0 mt-0.5" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
