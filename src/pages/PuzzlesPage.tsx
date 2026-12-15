import { useEffect, useMemo, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { CheckCircle2, ChevronRight, Flame, Lightbulb, RotateCcw, Sparkles, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from '../components/ChessBoard';
import { getDailyPuzzle } from '../chess/puzzles';
import { loadCachedPuzzles } from '../lib/localStore';
import { chessSound } from '../chess/sound';
import { recordPuzzleAttemptToCloud } from '../lib/socialService';
import type { ChessPuzzle } from '../chess/types';

const DIFFICULTY_RANK: Record<ChessPuzzle['difficulty'], number> = {
  Beginner: 0,
  Intermediate: 1,
  Advanced: 2,
  Master: 3,
};

export function PuzzlesPage() {
  const { profile, prefs, puzzleProgress, updateLocalPuzzles, grantReward, notify, refreshProfile } = useApp();

  const sortedPuzzles = useMemo(
    () =>
      [...loadCachedPuzzles()].sort(
        (a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty] || a.rating - b.rating,
      ),
    [],
  );
  const dailyPuzzle = useMemo(() => getDailyPuzzle(), []);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('All');
  const [activePuzzle, setActivePuzzle] = useState<ChessPuzzle>(
    () => sortedPuzzles.find((p) => !puzzleProgress.solvedIds.includes(p.id)) ?? sortedPuzzles[0],
  );

  const [chess, setChess] = useState(() => new Chess(activePuzzle.fen));
  const [stepIndex, setStepIndex] = useState(0);
  const [status, setStatus] = useState<'solving' | 'wrong' | 'solved'>('solving');
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintMove, setHintMove] = useState<{ from: string; to: string } | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  const categories = ['All', 'Mate in 1', 'Back Rank', 'Fork', 'Pin', 'Skewer', 'Discovered Attack', 'Mate in 2', 'Endgame'];
  const difficulties = ['All', 'Beginner', 'Intermediate', 'Advanced', 'Master'];

  const filteredPuzzles = useMemo(
    () =>
      sortedPuzzles.filter((p) => {
        if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
        if (difficultyFilter !== 'All' && p.difficulty !== difficultyFilter) return false;
        return true;
      }),
    [sortedPuzzles, categoryFilter, difficultyFilter],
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

    if (solved) {
      grantReward(
        alreadySolved
          ? { coins: 5, exp: 5 }
          : { coins: 15, gems: 3, exp: 20 },
      );
    }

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
      chessSound.playCheckmate(true);
      recordResult(true);
      notify(`Solved "${activePuzzle.title}"!`, 'success');
      return;
    }

    setChess(next);
    setStepIndex(nextStep);
    if (mv.captured) chessSound.playCapture();
    else chessSound.playMove();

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
    const list = filteredPuzzles.length > 0 ? filteredPuzzles : sortedPuzzles;
    const idx = list.findIndex((p) => p.id === activePuzzle.id);
    const next = list[(idx + 1) % list.length];
    loadPuzzle(next);
  }

  const displayRating = profile ? profile.puzzleRating : puzzleProgress.rating;
  const displayStreak = profile ? profile.puzzleStreak : puzzleProgress.streak;

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E2] dark:border-[#1E2128] pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#141518] dark:text-[#F4F5F7]">
            Tactical Puzzles
          </h1>
          <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] mt-1">
            Sorted easiest to hardest so beginners build pattern recognition step by step.
          </p>
        </div>

        <div className="flex items-center gap-6 text-xs">
          <div>
            <span className="text-[#52555E] dark:text-[#8E93A0] block">Rating</span>
            <span className="font-mono-num text-lg font-bold">{displayRating}</span>
          </div>
          <div>
            <span className="text-[#52555E] dark:text-[#8E93A0] block">Streak</span>
            <span className="font-mono-num text-lg font-bold inline-flex items-center gap-1">
              <Flame size={15} className="text-amber-500" /> {displayStreak}
            </span>
          </div>
          <div>
            <span className="text-[#52555E] dark:text-[#8E93A0] block">Solved</span>
            <span className="font-mono-num text-lg font-bold">
              {puzzleProgress.solvedIds.length}/{sortedPuzzles.length}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Interactive Puzzle Board */}
        <div className="lg:col-span-7 max-w-[580px] w-full mx-auto lg:mx-0 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs text-[#52555E] dark:text-[#9CA3AF] px-0.5">
            <span className="font-semibold text-[#141518] dark:text-[#F4F5F7] truncate">
              {activePuzzle.id === dailyPuzzle.id ? 'Daily Puzzle · ' : ''}
              {activePuzzle.title}
            </span>
            <span className="font-mono-num shrink-0">
              {activePuzzle.difficulty} · {activePuzzle.category} · {activePuzzle.rating}
            </span>
          </div>

          <ChessBoard
            fen={chess.fen()}
            orientation={activePuzzle.fen.split(' ')[1] === 'b' ? 'black' : 'white'}
            boardTheme={prefs.boardTheme}
            pieceStyle={prefs.pieceStyle}
            animationStyle={prefs.pieceAnimation}
            animationPack={prefs.animationPack}
            showCoordinates={prefs.showCoordinates}
            interactive={status !== 'solved'}
            allowedColor={chess.turn()}
            lastMove={lastMove}
            hintMove={hintMove}
            onMove={handleMove}
          />

          {/* Clean Feedback & Action Bar */}
          <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {status === 'solved' && <CheckCircle2 size={18} className="text-emerald-500 shrink-0" />}
              {status === 'wrong' && <XCircle size={18} className="text-rose-500 shrink-0" />}
              <div className="text-sm">
                {status === 'solved' ? (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Solved! {activePuzzle.explanation}
                  </span>
                ) : status === 'wrong' ? (
                  <span className="text-rose-600 dark:text-rose-400">
                    Incorrect move. Look for a forcing check, capture, or threat.
                  </span>
                ) : (
                  <span className="font-medium">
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
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#EAEAE6] dark:bg-[#22252E] hover:bg-[#DFDFD9] dark:hover:bg-[#2B2F3B] text-xs font-semibold"
                >
                  <Lightbulb size={14} />
                  Hint
                </button>
              )}
              <button
                type="button"
                onClick={() => loadPuzzle(activePuzzle)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#EAEAE6] dark:bg-[#22252E] hover:bg-[#DFDFD9] dark:hover:bg-[#2B2F3B] text-xs font-semibold"
              >
                <RotateCcw size={14} />
                Retry
              </button>
              <button
                type="button"
                onClick={goToNextPuzzle}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00]"
              >
                Next puzzle
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Clean Unboxed Catalog & Recent Attempts */}
        <aside className="lg:col-span-5 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#141518] dark:text-[#F4F5F7]">
                Easiest → Hardest
              </span>
              <button
                type="button"
                onClick={() => loadPuzzle(dailyPuzzle)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B58900] dark:text-[#E8B400] hover:underline"
              >
                <Sparkles size={13} />
                Daily Puzzle
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="puz-diff" className="block text-[11px] font-medium text-[#52555E] dark:text-[#8E93A0] mb-1">
                  Level
                </label>
                <select
                  id="puz-diff"
                  value={difficultyFilter}
                  onChange={(e) => setDifficultyFilter(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5E5E2] dark:border-[#242731] bg-white dark:bg-[#17191F] text-xs"
                >
                  {difficulties.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="puz-cat" className="block text-[11px] font-medium text-[#52555E] dark:text-[#8E93A0] mb-1">
                  Theme
                </label>
                <select
                  id="puz-cat"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5E5E2] dark:border-[#242731] bg-white dark:bg-[#17191F] text-xs"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-[#E5E5E2] dark:divide-[#1E2128] border-t border-[#E5E5E2] dark:border-[#1E2128]">
              {filteredPuzzles.map((p, idx) => {
                const isSolved = puzzleProgress.solvedIds.includes(p.id);
                const isCurrent = p.id === activePuzzle.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => loadPuzzle(p)}
                    className={`w-full py-2.5 px-2.5 text-left flex items-center justify-between gap-2 rounded-lg transition-colors ${
                      isCurrent
                        ? 'bg-[#EAEAE6]/80 dark:bg-[#1C1F27] text-[#141518] dark:text-white'
                        : 'hover:bg-[#F0F0EC] dark:hover:bg-[#16181E]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        <span className="font-mono-num text-[#8E93A0] mr-1.5">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        {p.title}
                      </div>
                      <div className="text-[11px] text-[#52555E] dark:text-[#8E93A0] font-mono-num">
                        {p.difficulty} · {p.category} · {p.rating}
                      </div>
                    </div>
                    {isSolved && <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {puzzleProgress.attempts.length > 0 && (
            <div className="space-y-2 border-t border-[#E5E5E2] dark:border-[#1E2128] pt-4">
              <h2 className="text-xs font-bold text-[#52555E] dark:text-[#8E93A0]">
                Recent Attempts
              </h2>
              <ul className="divide-y divide-[#E5E5E2] dark:divide-[#1E2128] text-xs">
                {puzzleProgress.attempts.slice(0, 5).map((a, idx) => (
                  <li key={`${a.puzzleId}-${idx}`} className="py-2 flex items-center justify-between gap-2">
                    <span className="truncate">{a.title}</span>
                    <span className={a.solved ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-500'}>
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
