import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronRight,
  Flame,
  Lightbulb,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from '../components/ChessBoard';
import { CoinIcon, ExpIcon, GemIcon } from '../components/CurrencyIcons';
import { getDailyPuzzle } from '../chess/puzzles';
import { HINT_COST_GEMS } from '../chess/hints';
import { computeDailyPuzzleStreakUpdate } from '../chess/progression';
import { loadCachedPuzzles } from '../lib/localStore';
import { getReelSpeedTiming } from '../chess/reelLogic';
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
  const {
    profile,
    prefs,
    puzzleProgress,
    dailyPuzzleStatus,
    updateLocalPuzzles,
    grantReward,
    notify,
    refreshProfile,
    dailyHintsStatus,
    requestPaidHint,
    dailyPuzzleRequested,
    consumeDailyPuzzleRequest,
    recordQuestEvent,
  } = useApp();

  const sortedPuzzles = useMemo(
    () =>
      [...loadCachedPuzzles()].sort(
        (a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty] || a.rating - b.rating,
      ),
    [],
  );
  const dailyPuzzle = useMemo(() => getDailyPuzzle(), []);
  const todayDateLabel = useMemo(() => {
    return `${new Date().toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    })} UTC`;
  }, []);

  const [categoryFilter, setCategoryFilter] = useState<string>(() =>
    dailyPuzzleRequested ? 'Daily' : 'All',
  );
  const [difficultyFilter, setDifficultyFilter] = useState<string>('All');
  const [activePuzzle, setActivePuzzle] = useState<ChessPuzzle>(() => {
    if (dailyPuzzleRequested || !dailyPuzzleStatus.completedToday) {
      return dailyPuzzle;
    }
    return sortedPuzzles.find((p) => !puzzleProgress.solvedIds.includes(p.id)) ?? sortedPuzzles[0];
  });

  const [chess, setChess] = useState(() => new Chess(activePuzzle.fen));
  const [stepIndex, setStepIndex] = useState(0);
  const [status, setStatus] = useState<'solving' | 'wrong' | 'solved'>('solving');
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintMove, setHintMove] = useState<{ from: string; to: string } | null>(null);
  const [activeHintText, setActiveHintText] = useState<{ text: string; fromSquare: string } | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [lastEarnedReward, setLastEarnedReward] = useState<{
    coins: number;
    gems: number;
    exp: number;
    isDailyBonus?: boolean;
    streak?: number;
  } | null>(null);
  const [reelMoveBadge, setReelMoveBadge] = useState<{
    square: string;
    badge: '!!' | '??';
    key: string;
  } | null>(null);
  const [reelTextPop, setReelTextPop] = useState<{ text: string; key: number } | null>(null);
  const replyTimerRef = useRef<number | null>(null);
  const reelClearTimerRef = useRef<number | null>(null);
  const missedCurrentStepRef = useRef<boolean>(false);

  const categories = [
    'All',
    'Daily',
    'Mate in 1',
    'Mate in 2',
    'Back Rank',
    'Fork',
    'Pin',
    'Skewer',
    'Discovered Attack',
    'Endgame',
  ];
  const difficulties = ['All', 'Beginner', 'Intermediate', 'Advanced', 'Master'];

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: sortedPuzzles.length, Daily: 1 };
    for (const p of sortedPuzzles) {
      counts[p.category] = (counts[p.category] ?? 0) + 1;
    }
    return counts;
  }, [sortedPuzzles]);

  const filteredPuzzles = useMemo(
    () =>
      sortedPuzzles.filter((p) => {
        if (categoryFilter === 'Daily') {
          return p.id === dailyPuzzle.id;
        }
        if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
        if (difficultyFilter !== 'All' && p.difficulty !== difficultyFilter) return false;
        return true;
      }),
    [sortedPuzzles, categoryFilter, difficultyFilter, dailyPuzzle.id],
  );

  function clearReelFeedbackTimers() {
    if (reelClearTimerRef.current) {
      window.clearTimeout(reelClearTimerRef.current);
      reelClearTimerRef.current = null;
    }
  }

  function scheduleReelFeedbackClear() {
    clearReelFeedbackTimers();
    const timing = getReelSpeedTiming(prefs.reelSpeed);
    reelClearTimerRef.current = window.setTimeout(() => {
      setReelMoveBadge(null);
      setReelTextPop(null);
    }, Math.max(timing.badgeMs, timing.textPopMs) + 250);
  }

  function clearPendingReply() {
    if (replyTimerRef.current) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    setAwaitingReply(false);
  }

  function loadPuzzle(p: ChessPuzzle) {
    clearPendingReply();
    clearReelFeedbackTimers();
    missedCurrentStepRef.current = false;
    setActivePuzzle(p);
    setChess(new Chess(p.fen));
    setStepIndex(0);
    setStatus('solving');
    setHintsUsed(0);
    setHintMove(null);
    setActiveHintText(null);
    setLastMove(null);
    setLastEarnedReward(null);
    setReelMoveBadge(null);
    setReelTextPop(null);
  }

  useEffect(() => {
    if (dailyPuzzleRequested) {
      setCategoryFilter('Daily');
      setDifficultyFilter('All');
      loadPuzzle(dailyPuzzle);
      consumeDailyPuzzleRequest();
    }
  }, [dailyPuzzleRequested, dailyPuzzle, consumeDailyPuzzleRequest]);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current) {
        window.clearTimeout(replyTimerRef.current);
        replyTimerRef.current = null;
      }
      if (reelClearTimerRef.current) {
        window.clearTimeout(reelClearTimerRef.current);
        reelClearTimerRef.current = null;
      }
    };
  }, []);

  function recordResult(solved: boolean) {
    const alreadySolved = puzzleProgress.solvedIds.includes(activePuzzle.id);
    const delta = solved ? (alreadySolved ? 0 : hintsUsed > 0 ? 6 : 14) : -8;
    const nextSolved = solved
      ? Array.from(new Set([...puzzleProgress.solvedIds, activePuzzle.id]))
      : puzzleProgress.solvedIds;
    const nextStreak = solved ? puzzleProgress.streak + 1 : 0;
    const nextRating = Math.min(3500, Math.max(400, puzzleProgress.rating + delta));

    const isDailyPuzzle = activePuzzle.id === dailyPuzzle.id;
    const cloudDate = profile?.lastDailyPuzzleDate ?? '';
    const localDate = puzzleProgress.lastDailyDate ?? '';
    const effectiveLastDailyDate =
      profile && cloudDate && cloudDate >= localDate ? cloudDate : localDate;

    const dailyUpdate =
      solved && isDailyPuzzle
        ? computeDailyPuzzleStreakUpdate({
            currentStreak: dailyPuzzleStatus.effectiveStreak,
            bestStreak: dailyPuzzleStatus.bestStreak,
            lastSolvedUtcDate: effectiveLastDailyDate,
          })
        : null;

    updateLocalPuzzles({
      solvedIds: nextSolved,
      rating: nextRating,
      streak: nextStreak,
      bestStreak: Math.max(puzzleProgress.bestStreak, nextStreak),
      dailyStreak: dailyUpdate ? dailyUpdate.nextStreak : puzzleProgress.dailyStreak,
      bestDailyStreak: dailyUpdate ? dailyUpdate.nextBestStreak : puzzleProgress.bestDailyStreak,
      lastDailyDate: dailyUpdate ? dailyUpdate.lastSolvedUtcDate : puzzleProgress.lastDailyDate,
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
      const baseCoins = alreadySolved ? 3 : 10;
      const baseGems = alreadySolved ? 0 : 2;
      const baseExp = alreadySolved ? 5 : 20;
      const bonus = dailyUpdate?.awardedToday ? dailyUpdate.bonus : null;
      const totalCoins = baseCoins + (bonus?.coins ?? 0);
      const totalGems = baseGems + (bonus?.gems ?? 0);
      const totalExp = baseExp + (bonus?.exp ?? 0);

      setLastEarnedReward({
        coins: totalCoins,
        gems: totalGems,
        exp: totalExp,
        isDailyBonus: Boolean(dailyUpdate?.awardedToday),
        streak: dailyUpdate?.nextStreak,
      });

      grantReward({
        coins: totalCoins,
        gems: totalGems,
        exp: totalExp,
      });
      recordQuestEvent('puzzle_solved');

      if (dailyUpdate?.awardedToday && bonus) {
        notify(
          `Daily Puzzle Streak ${dailyUpdate.nextStreak}d! Bonus: +${bonus.coins} Coins, +${bonus.gems} Gems, +${bonus.exp} EXP.`,
          'success',
        );
      }
    }

    if (profile && (!alreadySolved || !solved || Boolean(dailyUpdate?.awardedToday))) {
      void recordPuzzleAttemptToCloud(profile, {
        puzzleId: activePuzzle.id,
        category: activePuzzle.category,
        difficulty: activePuzzle.difficulty,
        solved,
        hintsUsed,
        ratingDelta: delta,
        dailyStreak: dailyUpdate
          ? {
              dailyPuzzleStreak: dailyUpdate.nextStreak,
              bestDailyPuzzleStreak: dailyUpdate.nextBestStreak,
              lastDailyPuzzleDate: dailyUpdate.lastSolvedUtcDate,
            }
          : undefined,
      })
        .then(() => refreshProfile())
        .catch(() => {});
    }
  }

  function handleMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (status === 'solved' || awaitingReply || replyTimerRef.current !== null) return;
    const expectedUci = activePuzzle.solution[stepIndex];
    const playedUci = from + to + (promotion ?? '');

    if (playedUci !== expectedUci) {
      setStatus('wrong');
      setReelMoveBadge({ square: to, badge: '??', key: `wrong-${Date.now()}` });
      setReelTextPop({ text: 'Oops! ??', key: Date.now() });
      scheduleReelFeedbackClear();
      chessSound.playCapture();
      if (!missedCurrentStepRef.current) {
        missedCurrentStepRef.current = true;
        recordResult(false);
      }
      notify('Not the strongest continuation. Try again or use a hint.', 'error');
      return;
    }

    const next = new Chess(chess.fen());
    const mv = next.move({ from, to, promotion });
    if (!mv) return;

    missedCurrentStepRef.current = false;
    setLastMove({ from, to });
    setHintMove(null);
    setActiveHintText(null);
    setStatus('solving');

    const isSacText = mv.piece === 'n' && Boolean(mv.captured) && mv.captured !== 'p';
    const nextStep = stepIndex + 1;
    if (nextStep >= activePuzzle.solution.length) {
      setChess(next);
      setStepIndex(nextStep);
      setStatus('solved');
      setReelMoveBadge({ square: to, badge: '!!', key: `solve-${Date.now()}` });
      setReelTextPop({
        text: next.isCheckmate() ? 'CHECKMATE #' : isSacText ? 'Knight Sac!' : 'BRILLIANT!!',
        key: Date.now(),
      });
      scheduleReelFeedbackClear();
      chessSound.playCheckmate(true);
      recordResult(true);
      if (activePuzzle.id !== dailyPuzzle.id || dailyPuzzleStatus.completedToday) {
        notify(`Solved "${activePuzzle.title}"!`, 'success');
      }
      return;
    }

    setChess(next);
    setStepIndex(nextStep);
    setReelMoveBadge({ square: to, badge: '!!', key: `good-${Date.now()}` });
    setReelTextPop({
      text: isSacText ? 'Knight Sac!' : mv.captured === 'q' ? 'Free Queen!' : 'Clean!',
      key: Date.now(),
    });
    scheduleReelFeedbackClear();
    if (mv.captured) chessSound.playCapture();
    else chessSound.playMove();

    const replyUci = activePuzzle.solution[nextStep];
    if (!replyUci) return;
    clearPendingReply();
    setAwaitingReply(true);
    replyTimerRef.current = window.setTimeout(() => {
      replyTimerRef.current = null;
      setAwaitingReply(false);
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
    if (status === 'solved' || awaitingReply) return;
    if (activeHintText) {
      notify(`Hint already unlocked for piece on ${activeHintText.fromSquare}.`, 'info');
      return;
    }
    const expected = activePuzzle.solution[stepIndex];
    if (!expected) return;
    const hintRes = requestPaidHint();
    if (!hintRes.ok) return;

    const fromSquare = expected.slice(0, 2);
    setHintsUsed((h) => h + 1);
    setHintMove({ from: fromSquare, to: fromSquare });
    setActiveHintText({ text: activePuzzle.hint, fromSquare: fromSquare.toUpperCase() });
    const leftCount = hintRes.hintsRemainingAfter ?? dailyHintsStatus.hintsRemainingToday;
    notify(`Hint unlocked · ${leftCount} left today`, 'info');
  }

  function goToNextPuzzle() {
    if (categoryFilter === 'Daily') {
      setCategoryFilter('All');
      setDifficultyFilter('All');
      const nextUnsolved = sortedPuzzles.find(
        (p) => p.id !== activePuzzle.id && !puzzleProgress.solvedIds.includes(p.id),
      );
      const fallbackIdx = sortedPuzzles.findIndex((p) => p.id === activePuzzle.id);
      const next = nextUnsolved ?? sortedPuzzles[(fallbackIdx + 1) % sortedPuzzles.length];
      loadPuzzle(next);
      return;
    }
    const list = filteredPuzzles.length > 0 ? filteredPuzzles : sortedPuzzles;
    const idx = list.findIndex((p) => p.id === activePuzzle.id);
    const next = list[(idx + 1) % list.length];
    loadPuzzle(next);
  }

  const displayRating = profile ? profile.puzzleRating : puzzleProgress.rating;
  const displayStreak = profile ? profile.puzzleStreak : puzzleProgress.streak;
  const isViewingDaily = activePuzzle.id === dailyPuzzle.id;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E5E5E2] dark:border-[#1E2128] pb-3.5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#141518] dark:text-[#F4F5F7]">
            Tactical Puzzles
          </h1>
          <p className="text-xs sm:text-sm text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
            Sorted easiest to hardest so beginners build pattern recognition step by step.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs">
          <div>
            <span className="text-[#52555E] dark:text-[#8E93A0] block">Rating</span>
            <span className="font-mono-num text-lg font-bold">{displayRating}</span>
          </div>
          <div>
            <span className="text-[#52555E] dark:text-[#8E93A0] block">Solve Streak</span>
            <span className="font-mono-num text-lg font-bold inline-flex items-center gap-1">
              <Flame size={15} className="text-amber-500" /> {displayStreak}
            </span>
          </div>
          <div>
            <span className="text-[#52555E] dark:text-[#8E93A0] block">Daily Streak</span>
            <span
              data-testid="daily-puzzle-streak"
              className="font-mono-num text-lg font-bold inline-flex items-center gap-1 text-[#B58900] dark:text-[#E8B400]"
            >
              <CalendarCheck2 size={15} /> {dailyPuzzleStatus.effectiveStreak}d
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

      {/* Daily Puzzle Streak & Escalating Reward Bonus Banner */}
      <section
        data-testid="daily-puzzle-streak-card"
        className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles size={16} className="text-[#E8B400] shrink-0" />
            <h2 className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">
              Daily Puzzle Streak · {dailyPuzzleStatus.nextBonus.tierLabel}
            </h2>
            <span className="text-xs font-mono-num text-[#52555E] dark:text-[#8E93A0]">
              Best {dailyPuzzleStatus.bestStreak}d
            </span>
          </div>
          <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
            {dailyPuzzleStatus.completedToday
              ? `Today's Daily Puzzle (${dailyPuzzle.title}) is complete. Come back tomorrow UTC to extend your streak.`
              : dailyPuzzleStatus.atRisk
                ? `Streak at risk! Solve today's ${dailyPuzzle.difficulty} Daily Puzzle (${dailyPuzzle.rating}) before UTC midnight to reach ${dailyPuzzleStatus.nextStreakIfSolvedToday} days.`
                : `Solve today's ${dailyPuzzle.difficulty} Daily Puzzle (${dailyPuzzle.rating}) to earn a streak bonus and build daily momentum.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="md:text-right">
            <div className="text-[11px] font-medium text-[#52555E] dark:text-[#8E93A0]">
              {dailyPuzzleStatus.completedToday ? 'Earned Today' : `Day ${dailyPuzzleStatus.nextStreakIfSolvedToday} Bonus`}
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs font-bold mt-0.5">
              <span className="inline-flex items-center gap-1 text-[#B58900] dark:text-[#E8B400]">
                <CoinIcon size={13} /> +{dailyPuzzleStatus.nextBonus.coins}
              </span>
              <span className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#38BDF8]">
                <GemIcon size={13} /> +{dailyPuzzleStatus.nextBonus.gems}
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <ExpIcon size={13} /> +{dailyPuzzleStatus.nextBonus.exp}
              </span>
            </div>
          </div>

          {dailyPuzzleStatus.completedToday ? (
            <span
              data-testid="daily-puzzle-completed-badge"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-bold whitespace-nowrap"
            >
              <CheckCircle2 size={14} />
              Solved Today
            </span>
          ) : isViewingDaily ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#E8B400]/15 text-[#B58900] dark:text-[#E8B400] text-xs font-bold whitespace-nowrap">
              Active on Board
            </span>
          ) : (
            <button
              type="button"
              data-testid="load-daily-puzzle-btn"
              onClick={() => {
                chessSound.playUiClick();
                loadPuzzle(dailyPuzzle);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00] whitespace-nowrap"
            >
              <Sparkles size={13} />
              Play Daily Puzzle
            </button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Puzzle Board */}
        <div className="lg:col-span-7 max-w-[480px] xl:max-w-[500px] w-full mx-auto lg:mx-0 space-y-2.5">
          {/* Spotlight banner when viewing today's challenge */}
          {isViewingDaily && (
            <div
              data-testid="puzzle-daily-spotlight-bar"
              className="rounded-xl border border-[#E8B400]/40 bg-gradient-to-r from-[#E8B400]/15 via-[#E8B400]/8 to-transparent px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-sm"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles size={16} className="text-[#E8B400] shrink-0" />
                <span className="text-xs font-bold text-[#141518] dark:text-[#F4F5F7] truncate">
                  Today's Daily Challenge · {todayDateLabel}
                </span>
              </div>
              <span className="shrink-0 text-[10px] font-mono-num font-bold px-2 py-0.5 rounded bg-[#E8B400]/25 text-[#B58900] dark:text-[#E8B400]">
                {dailyPuzzleStatus.completedToday ? 'Solved ✓' : `Streak Day ${dailyPuzzleStatus.nextStreakIfSolvedToday}`}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-xs text-[#52555E] dark:text-[#9CA3AF] px-0.5">
            <span className="font-semibold text-[#141518] dark:text-[#F4F5F7] truncate flex items-center gap-1.5">
              {isViewingDaily && (
                <span className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded bg-[#E8B400]/20 text-[#B58900] dark:text-[#E8B400]">
                  DAILY
                </span>
              )}
              {status === 'solved' ? activePuzzle.title : isViewingDaily ? "Today's Challenge" : 'Find the Best Move'}
            </span>
            <span className="font-mono-num shrink-0">
              {status === 'solved'
                ? `${activePuzzle.difficulty} · ${activePuzzle.category} · ${activePuzzle.rating}`
                : `${activePuzzle.difficulty} · ${activePuzzle.rating}`}
            </span>
          </div>

          <ChessBoard
            fen={chess.fen()}
            orientation={activePuzzle.fen.split(' ')[1] === 'b' ? 'black' : 'white'}
            boardTheme={prefs.boardTheme}
            pieceStyle={prefs.pieceStyle}
            animationStyle={prefs.pieceAnimation}
            animationPack={prefs.animationPack}
            reelContext="puzzles"
            reelMode={prefs.reelMode}
            reelSpeed={prefs.reelSpeed}
            reelMoveBadge={reelMoveBadge}
            reelTextPop={reelTextPop}
            expectedMoveUci={status !== 'solved' && hintMove ? activePuzzle.solution[stepIndex] : null}
            showHintArrows={prefs.showHintArrows && Boolean(hintMove)}
            showCoordinates={prefs.showCoordinates}
            interactive={status !== 'solved' && !awaitingReply}
            allowedColor={chess.turn()}
            lastMove={lastMove}
            hintMove={hintMove}
            onMove={handleMove}
          />

          {/* Clean Feedback & Action Bar */}
          <div
            className={`rounded-xl border p-4 transition-all ${
              status === 'solved'
                ? 'border-emerald-500/40 bg-gradient-to-b from-emerald-500/10 to-transparent dark:border-emerald-500/30'
                : status === 'wrong'
                  ? 'border-rose-500/40 bg-rose-500/5 dark:border-rose-500/30'
                  : 'border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                {status === 'solved' && <CheckCircle2 size={20} className="text-emerald-500 shrink-0 mt-0.5 sm:mt-0" />}
                {status === 'wrong' && <XCircle size={20} className="text-rose-500 shrink-0 mt-0.5 sm:mt-0" />}
                <div className="text-sm min-w-0">
                  {status === 'solved' ? (
                    <div>
                      <div className="font-bold text-emerald-600 dark:text-emerald-400">
                        Puzzle Solved!
                      </div>
                      <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
                        {activePuzzle.explanation}
                      </p>
                    </div>
                  ) : status === 'wrong' ? (
                    <span className="text-rose-600 dark:text-rose-400 font-medium">
                      Incorrect move. Look for a forcing check, capture, or threat.
                    </span>
                  ) : (
                    <span className="font-medium text-[#141518] dark:text-[#D1D5DB]">
                      {chess.turn() === 'w' ? 'White' : 'Black'} to move — find the best continuation.
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {status !== 'solved' && (
                  <button
                    type="button"
                    data-testid="puzzle-hint-btn"
                    onClick={handleShowHint}
                    disabled={Boolean(activeHintText)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#EAEAE6] dark:bg-[#22252E] hover:bg-[#DFDFD9] dark:hover:bg-[#2B2F3B] text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    <Lightbulb size={14} />
                    {activeHintText ? 'Hint shown' : `Hint (${HINT_COST_GEMS}g)`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadPuzzle(activePuzzle)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#EAEAE6] dark:bg-[#22252E] hover:bg-[#DFDFD9] dark:hover:bg-[#2B2F3B] text-xs font-semibold whitespace-nowrap"
                >
                  <RotateCcw size={14} />
                  Retry
                </button>
                <button
                  type="button"
                  onClick={goToNextPuzzle}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00] active:translate-y-[1px] whitespace-nowrap"
                >
                  Next puzzle
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>

            {status !== 'solved' && activeHintText && (
              <div
                data-testid="puzzle-inline-hint"
                className="mt-3 rounded-lg border border-[#E8B400]/45 bg-[#E8B400]/10 px-3.5 py-2.5 flex items-start gap-2 text-xs"
              >
                <Lightbulb size={15} className="text-[#B58900] dark:text-[#E8B400] shrink-0 mt-0.5" />
                <div className="min-w-0 text-[#141518] dark:text-[#F4F5F7]">
                  <span className="font-bold text-[#B58900] dark:text-[#E8B400] mr-1.5">
                    Hint (Piece on {activeHintText.fromSquare}):
                  </span>
                  <span>{activeHintText.text}</span>
                </div>
              </div>
            )}

            {/* Solved Rewards Breakdown */}
            {status === 'solved' && lastEarnedReward && (
              <div className="mt-3 pt-3 border-t border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Sparkles size={14} className="text-[#E8B400]" />
                  <span className="font-semibold text-[#141518] dark:text-[#F4F5F7]">
                    {lastEarnedReward.isDailyBonus
                      ? `Daily Streak Milestone (${lastEarnedReward.streak}d)`
                      : 'Reward Earned'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 font-mono-num font-bold">
                  <span className="inline-flex items-center gap-1 text-[#B58900] dark:text-[#E8B400]">
                    <CoinIcon size={13} /> +{lastEarnedReward.coins}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#38BDF8]">
                    <GemIcon size={13} /> +{lastEarnedReward.gems}
                  </span>
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <ExpIcon size={13} /> +{lastEarnedReward.exp} EXP
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Clean Unboxed Catalog & Recent Attempts */}
        <aside className="lg:col-span-5 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#141518] dark:text-[#F4F5F7]">
                Catalog ({filteredPuzzles.length} puzzles)
              </span>
              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setCategoryFilter('Daily');
                  setDifficultyFilter('All');
                  loadPuzzle(dailyPuzzle);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B58900] dark:text-[#E8B400] hover:underline"
              >
                <Sparkles size={13} />
                Today's Daily
              </button>
            </div>

            {/* Quick Category Filter Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((c) => {
                const active = categoryFilter === c;
                const count = categoryCounts[c] ?? 0;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      chessSound.playUiClick();
                      setCategoryFilter(c);
                      if (c === 'Daily') {
                        setDifficultyFilter('All');
                        loadPuzzle(dailyPuzzle);
                      }
                    }}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#E8B400] text-[#0F0F0F] font-bold shadow-sm'
                        : 'bg-[#F0F0EC] dark:bg-[#1A1A1A] text-[#52555E] dark:text-[#9CA3AF] hover:text-[#141518] dark:hover:text-white'
                    }`}
                  >
                    {c === 'Daily' && (
                      <Sparkles size={11} className={active ? 'text-[#0F0F0F]' : 'text-[#E8B400]'} />
                    )}
                    <span>{c}</span>
                    <span
                      className={`text-[10px] font-mono-num px-1 py-0.5 rounded ${
                        active ? 'bg-black/15 text-black' : 'bg-black/5 dark:bg-white/10 text-[#8E93A0]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="puz-diff" className="block text-[11px] font-medium text-[#52555E] dark:text-[#8E93A0] mb-1">
                  Level
                </label>
                <select
                  id="puz-diff"
                  value={difficultyFilter}
                  disabled={categoryFilter === 'Daily'}
                  onChange={(e) => setDifficultyFilter(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5E5E2] dark:border-[#242731] bg-white dark:bg-[#17191F] text-xs disabled:opacity-50"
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
                  onChange={(e) => {
                    const val = e.target.value;
                    setCategoryFilter(val);
                    if (val === 'Daily') {
                      setDifficultyFilter('All');
                      loadPuzzle(dailyPuzzle);
                    }
                  }}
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
                const isDaily = p.id === dailyPuzzle.id;
                const isSolved =
                  puzzleProgress.solvedIds.includes(p.id) ||
                  (isDaily && dailyPuzzleStatus.completedToday);
                const isCurrent = p.id === activePuzzle.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => loadPuzzle(p)}
                    className={`w-full py-2.5 px-2.5 text-left flex items-center justify-between gap-2 rounded-lg transition-colors ${
                      isCurrent
                        ? 'bg-[#EAEAE6]/80 dark:bg-[#1C1F27] text-[#141518] dark:text-white ring-1 ring-[#E8B400]/40'
                        : 'hover:bg-[#F0F0EC] dark:hover:bg-[#16181E]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                        <span className="font-mono-num text-[#8E93A0]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="truncate">
                          {isDaily && !isSolved ? "Today's Daily Challenge" : p.title}
                        </span>
                        {isDaily && (
                          <span className="shrink-0 text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded bg-[#E8B400]/20 text-[#B58900] dark:text-[#E8B400]">
                            ★ DAILY
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#52555E] dark:text-[#8E93A0] font-mono-num">
                        {isDaily && !isSolved
                          ? `${p.difficulty} · ${p.rating}`
                          : `${p.difficulty} · ${p.category} · ${p.rating}`}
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
