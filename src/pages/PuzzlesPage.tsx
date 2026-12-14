import { useEffect, useMemo, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { CheckCircle2, ChevronRight, Flame, Lightbulb, RotateCcw, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from '../components/ChessBoard';
import { ACTIVE_PUZZLES, getDailyPuzzle } from '../chess/puzzles';
import { chessSound } from '../chess/sound';
import { recordPuzzleAttemptToCloud } from '../lib/socialService';
import type { ChessPuzzle } from '../chess/types';

export function PuzzlesPage() {
  const { profile, prefs, puzzleProgress, updateLocalPuzzles, notify, refreshProfile } = useApp();

  const dailyPuzzle = useMemo(() => getDailyPuzzle(), []);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('All');
  const [activePuzzle, setActivePuzzle] = useState<ChessPuzzle>(dailyPuzzle);

  const [chess, setChess] = useState(() => new Chess(dailyPuzzle.fen));
  const [stepIndex, setStepIndex] = useState(0);
  const [status, setStatus] = useState<'solving' | 'wrong' | 'solved'>('solving');
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintMove, setHintMove] = useState<{ from: string; to: string } | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  const categories = ['All', 'Mate in 1', 'Mate in 2', 'Back Rank', 'Fork', 'Pin', 'Skewer', 'Discovered Attack', 'Endgame'];
  const difficulties = ['All', 'Beginner', 'Intermediate', 'Advanced', 'Master'];

  const filteredPuzzles = useMemo(
    () =>
      ACTIVE_PUZZLES.filter((p) => {
        if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
        if (difficultyFilter !== 'All' && p.difficulty !== difficultyFilter) return false;
        return true;
      }),
    [categoryFilter, difficultyFilter],
  );

  function loadPuzzle(p: ChessPuzzle) {
    setActivePuzzle(p);
    setChess(new Chess(p.fen));
    setStepIndex(0);
    setStatus('solving');
    setHintsUsed(0);
    setHintMove(null);
    setLastMove(null);
  }

  // Keep active puzzle synced when filter leaves it out (only if user clicks another)
  useEffect(() => {
    setChess(new Chess(activePuzzle.fen));
    setStepIndex(0);
    setStatus('solving');
    setHintsUsed(0);
    setHintMove(null);
    setLastMove(null);
  }, [activePuzzle]);

  function recordResult(solved: boolean) {
    const alreadySolved = puzzleProgress.solvedIds.includes(activePuzzle.id);
    const delta = solved ? (hintsUsed > 0 ? 6 : 14) : -8;
    const nextSolved = solved
      ? Array.from(new Set([...puzzleProgress.solvedIds, activePuzzle.id]))
      : puzzleProgress.solvedIds;
    const nextStreak = solved ? puzzleProgress.streak + 1 : 0;
    const nextRating = Math.min(3500, Math.max(400, puzzleProgress.rating + (alreadySolved && solved ? 0 : delta)));

    updateLocalPuzzles({
      solvedIds: nextSolved,
      rating: nextRating,
      streak: nextStreak,
      bestStreak: Math.max(puzzleProgress.bestStreak, nextStreak),
      attempts: [
        {
          puzzleId: activePuzzle.id,
          title: activePuzzle.title,
          category: activePuzzle.category,
          solved,
          dateIso: new Date().toISOString(),
        },
        ...puzzleProgress.attempts,
      ].slice(0, 40),
    });

    if (profile && (!alreadySolved || !solved)) {
      void recordPuzzleAttemptToCloud(profile, {
        puzzleId: activePuzzle.id,
        category: activePuzzle.category,
        difficulty: activePuzzle.difficulty,
        solved,
        hintsUsed,
        ratingDelta: delta,
      })
        .then(() => refreshProfile())
        .catch(() => {});
    }
  }

  function handleMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (status === 'solved') return;
    const expectedUci = activePuzzle.solution[stepIndex];
    const playedUci = from + to + (promotion ?? '');

    if (playedUci !== expectedUci) {
      setStatus('wrong');
      chessSound.playCapture();
      recordResult(false);
      notify('Not the strongest continuation. Try again or use a hint.', 'error');
      return;
    }

    const next = new Chess(chess.fen());
    const mv = next.move({ from, to, promotion });
    if (!mv) return;

    setLastMove({ from, to });
    setHintMove(null);
    setStatus('solving');

    const nextStep = stepIndex + 1;
    if (nextStep >= activePuzzle.solution.length) {
      setChess(next);
      setStepIndex(nextStep);
      setStatus('solved');
      chessSound.playGameOver(true);
      recordResult(true);
      notify(`Solved "${activePuzzle.title}"!`, 'success');
      return;
    }

    // Play opponent's forced auto-reply after a crisp beat
    setChess(next);
    setStepIndex(nextStep);
    chessSound.playMove();

    const replyUci = activePuzzle.solution[nextStep];
    window.setTimeout(() => {
      const afterReply = new Chess(next.fen());
      const replyMove = afterReply.move({
        from: replyUci.slice(0, 2),
        to: replyUci.slice(2, 4),
        promotion: (replyUci[4] as PieceSymbol | undefined) || undefined,
      });
      if (replyMove) {
        setChess(afterReply);
        setLastMove({ from: replyMove.from, to: replyMove.to });
        setStepIndex(nextStep + 1);
        chessSound.playMove();
      }
    }, 340);
  }

  function handleShowHint() {
    if (status === 'solved') return;
    const expected = activePuzzle.solution[stepIndex];
    if (!expected) return;
    setHintsUsed((h) => h + 1);
    setHintMove({ from: expected.slice(0, 2), to: expected.slice(2, 4) });
    notify(activePuzzle.hint, 'info');
  }

  function goToNextPuzzle() {
    const idx = ACTIVE_PUZZLES.findIndex((p) => p.id === activePuzzle.id);
    const next = ACTIVE_PUZZLES[(idx + 1) % ACTIVE_PUZZLES.length];
    loadPuzzle(next);
  }

  const displayRating = profile ? profile.puzzleRating : puzzleProgress.rating;
  const displayStreak = profile ? profile.puzzleStreak : puzzleProgress.streak;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#141D18] dark:text-[#F2F4EE]">
            Tactical Puzzles
          </h1>
          <p className="text-sm text-[#55635B] dark:text-[#9AA89F] mt-1">
            Verified forcing sequences. Every move is checked against the exact chess solution.
          </p>
        </div>

        <div className="flex items-center gap-5 text-xs">
          <div>
            <span className="text-[#55635B] dark:text-[#9AA89F] block">Puzzle Rating</span>
            <span className="font-mono-num text-lg font-semibold">{displayRating}</span>
          </div>
          <div>
            <span className="text-[#55635B] dark:text-[#9AA89F] block">Streak</span>
            <span className="font-mono-num text-lg font-semibold inline-flex items-center gap-1">
              <Flame size={15} className="text-amber-500" /> {displayStreak}
            </span>
          </div>
          <div>
            <span className="text-[#55635B] dark:text-[#9AA89F] block">Solved</span>
            <span className="font-mono-num text-lg font-semibold">
              {puzzleProgress.solvedIds.length}/{ACTIVE_PUZZLES.length}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Puzzle Board */}
        <div className="lg:col-span-7 max-w-[600px] w-full mx-auto lg:mx-0 space-y-3">
          <div className="flex items-center justify-between text-xs text-[#55635B] dark:text-[#9AA89F] px-1">
            <span className="font-semibold text-[#141D18] dark:text-[#F2F4EE]">
              {activePuzzle.id === dailyPuzzle.id ? 'Daily Puzzle · ' : ''}
              {activePuzzle.title}
            </span>
            <span className="font-mono-num">
              {activePuzzle.category} · {activePuzzle.difficulty} · {activePuzzle.rating}
            </span>
          </div>

          <ChessBoard
            fen={chess.fen()}
            orientation={activePuzzle.fen.split(' ')[1] === 'b' ? 'black' : 'white'}
            boardTheme={prefs.boardTheme}
            showCoordinates={prefs.showCoordinates}
            interactive={status !== 'solved'}
            allowedColor={chess.turn()}
            lastMove={lastMove}
            hintMove={hintMove}
            onMove={handleMove}
          />

          {/* Status Feedback Bar */}
          <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {status === 'solved' && <CheckCircle2 size={18} className="text-emerald-500 shrink-0" />}
              {status === 'wrong' && <XCircle size={18} className="text-red-500 shrink-0" />}
              <div className="text-sm">
                {status === 'solved' ? (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Solved! {activePuzzle.explanation}
                  </span>
                ) : status === 'wrong' ? (
                  <span className="text-red-600 dark:text-red-400">
                    Incorrect move. Look for a forcing check, capture, or threat.
                  </span>
                ) : (
                  <span>
                    {chess.turn() === 'w' ? 'White' : 'Black'} to move — find the best move.
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {status !== 'solved' && (
                <button
                  type="button"
                  onClick={handleShowHint}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold"
                >
                  <Lightbulb size={14} />
                  Hint
                </button>
              )}
              <button
                type="button"
                onClick={() => loadPuzzle(activePuzzle)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold"
              >
                <RotateCcw size={14} />
                Retry
              </button>
              <button
                type="button"
                onClick={goToNextPuzzle}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold"
              >
                Next puzzle
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Right Side: Filterable Puzzle Catalog & Recent Attempts */}
        <aside className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="puz-cat" className="block text-[11px] font-semibold text-[#55635B] dark:text-[#9AA89F] mb-1">
                  Theme
                </label>
                <select
                  id="puz-cat"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] text-xs"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="puz-diff" className="block text-[11px] font-semibold text-[#55635B] dark:text-[#9AA89F] mb-1">
                  Difficulty
                </label>
                <select
                  id="puz-diff"
                  value={difficultyFilter}
                  onChange={(e) => setDifficultyFilter(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] text-xs"
                >
                  {difficulties.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-[#EFF2EC] dark:divide-[#222E27]">
              {filteredPuzzles.map((p) => {
                const isSolved = puzzleProgress.solvedIds.includes(p.id);
                const isCurrent = p.id === activePuzzle.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => loadPuzzle(p)}
                    className={`w-full py-2.5 px-2.5 text-left flex items-center justify-between gap-2 rounded-lg transition-colors ${
                      isCurrent
                        ? 'bg-[#EFF5EE] dark:bg-[#202F24]'
                        : 'hover:bg-[#F7F8F5] dark:hover:bg-[#1A241F]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{p.title}</div>
                      <div className="text-[11px] text-[#55635B] dark:text-[#9AA89F]">
                        {p.category} · {p.difficulty} · {p.rating}
                      </div>
                    </div>
                    {isSolved && <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {puzzleProgress.attempts.length > 0 && (
            <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4">
              <h2 className="text-xs font-semibold text-[#55635B] dark:text-[#9AA89F] mb-2">
                Recent Attempts
              </h2>
              <ul className="divide-y divide-[#EFF2EC] dark:divide-[#222E27] text-xs">
                {puzzleProgress.attempts.slice(0, 5).map((a, idx) => (
                  <li key={`${a.puzzleId}-${idx}`} className="py-2 flex items-center justify-between gap-2">
                    <span className="truncate">{a.title}</span>
                    <span className={a.solved ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-red-500'}>
                      {a.solved ? 'Solved' : 'Missed'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
