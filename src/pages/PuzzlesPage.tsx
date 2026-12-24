import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronRight,
  Flame,
  Lightbulb,
  RotateCcw,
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
import {
  filterPuzzlesByCriteria,
  getMissedAttemptCounts,
  getMissedPuzzleIds,
  type PuzzleStatusFilter,
} from '../chess/puzzleReview';
import {
  PUZZLE_RUSH_MAX_STRIKES,
  PUZZLE_RUSH_MODES,
  createInitialRushState,
  formatRushClock,
  recordRushSolve,
  recordRushStrike,
  startPuzzleRush,
  tickPuzzleRush,
  type PuzzleRushMode,
  type PuzzleRushState,
} from '../chess/puzzleRush';
import { triggerHaptic } from '../chess/haptics';
import { Target, Timer, Zap } from 'lucide-react';
import type { ChessPuzzle } from '../chess/types';
import puzzlesBanner from '../assets/images/puzzles_banner_1797851710084.jpg';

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
  const [statusFilter, setStatusFilter] = useState<PuzzleStatusFilter>('all');
  const [rushMode, setRushMode] = useState<PuzzleRushMode>('3min');
  const [rushState, setRushState] = useState<PuzzleRushState>(() =>
    createInitialRushState(sortedPuzzles, '3min'),
  );
  const [rushBests, setRushBests] = useState<Record<PuzzleRushMode, number>>(() => {
    const read = (key: string) => {
      try {
        const v = Number(localStorage.getItem(key) || '0');
        return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
      } catch {
        return 0;
      }
    };
    return {
      '3min': read('indchess_puzzle_rush_best_v1'),
      '5min': read('indchess_puzzle_rush_best_5min_v1'),
      survival: read('indchess_puzzle_rush_best_survival_v1'),
    };
  });
  const saveRushBest = (mode: PuzzleRushMode, score: number) => {
    const key =
      mode === '3min'
        ? 'indchess_puzzle_rush_best_v1'
        : mode === '5min'
          ? 'indchess_puzzle_rush_best_5min_v1'
          : 'indchess_puzzle_rush_best_survival_v1';
    setRushBests((prev) => {
      const nextBest = Math.max(prev[mode], score);
      if (nextBest === prev[mode]) return prev;
      try {
        localStorage.setItem(key, String(nextBest));
      } catch {
        // Ignore storage quota errors
      }
      return { ...prev, [mode]: nextBest };
    });
  };
  const rushBest = rushBests[rushMode];
  const rushAdvanceTimerRef = useRef<number | null>(null);
  const motifAdvanceTimerRef = useRef<number | null>(null);
  const [selectedMotif, setSelectedMotif] = useState<string>('Mate in 2');
  const [motifDrill, setMotifDrill] = useState<{
    category: string;
    queueIds: string[];
    index: number;
    solved: number;
    attempted: number;
    currentMissed: boolean;
    finished: boolean;
  } | null>(null);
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
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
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

  const motifOptions = useMemo(
    () =>
      categories.filter((c) => c !== 'All' && c !== 'Daily' && (categoryCounts[c] ?? 0) > 0),
    [categoryCounts],
  );

  const missedIds = useMemo(
    () => getMissedPuzzleIds(puzzleProgress.attempts, puzzleProgress.solvedIds),
    [puzzleProgress.attempts, puzzleProgress.solvedIds],
  );
  const missedCounts = useMemo(
    () => getMissedAttemptCounts(puzzleProgress.attempts),
    [puzzleProgress.attempts],
  );

  const filteredPuzzles = useMemo(
    () =>
      filterPuzzlesByCriteria(sortedPuzzles, {
        category: categoryFilter,
        difficulty: difficultyFilter,
        status: statusFilter,
        dailyPuzzleId: dailyPuzzle.id,
        solvedIds: puzzleProgress.solvedIds,
        missedIds,
        dailyCompletedToday: dailyPuzzleStatus.completedToday,
      }),
    [
      sortedPuzzles,
      categoryFilter,
      difficultyFilter,
      statusFilter,
      dailyPuzzle.id,
      puzzleProgress.solvedIds,
      missedIds,
      dailyPuzzleStatus.completedToday,
    ],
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
      triggerHaptic('wrong');
      if (rushState.phase === 'active') {
        const nextRush = recordRushStrike(rushState);
        setRushState(nextRush);
        setStatus('wrong');
        setReelMoveBadge({ square: to, badge: '??', key: `wrong-${Date.now()}` });
        setReelTextPop({ text: 'Strike!', key: Date.now() });
        scheduleReelFeedbackClear();
        chessSound.playCapture();
        if (nextRush.phase === 'finished') {
          saveRushBest(nextRush.mode, nextRush.score);
          notify(`Puzzle Rush ended · Score ${nextRush.score}`, 'info');
        } else {
          const nextId = nextRush.queueIds[nextRush.queueIndex];
          const nextPuz = sortedPuzzles.find((p) => p.id === nextId);
          if (nextPuz) {
            if (rushAdvanceTimerRef.current) window.clearTimeout(rushAdvanceTimerRef.current);
            rushAdvanceTimerRef.current = window.setTimeout(() => {
              rushAdvanceTimerRef.current = null;
              loadPuzzle(nextPuz);
            }, 420);
          }
        }
        return;
      }

      setStatus('wrong');
      setReelMoveBadge({ square: to, badge: '??', key: `wrong-${Date.now()}` });
      setReelTextPop({ text: 'Oops! ??', key: Date.now() });
      scheduleReelFeedbackClear();
      chessSound.playCapture();
      if (!missedCurrentStepRef.current) {
        missedCurrentStepRef.current = true;
        recordResult(false);
        if (motifDrill && !motifDrill.finished && !motifDrill.currentMissed) {
          setMotifDrill((prev) =>
            prev && !prev.finished && !prev.currentMissed
              ? { ...prev, attempted: prev.attempted + 1, currentMissed: true }
              : prev,
          );
        }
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
      if (rushState.phase === 'active') {
        const nextRush = recordRushSolve(rushState);
        setRushState(nextRush);
        saveRushBest(nextRush.mode, nextRush.score);
        if (nextRush.phase === 'finished') {
          notify(`Rush Complete! Score ${nextRush.score}`, 'success');
        } else {
          const nextId = nextRush.queueIds[nextRush.queueIndex];
          const nextPuz = sortedPuzzles.find((p) => p.id === nextId);
          if (nextPuz) {
            if (rushAdvanceTimerRef.current) window.clearTimeout(rushAdvanceTimerRef.current);
            rushAdvanceTimerRef.current = window.setTimeout(() => {
              rushAdvanceTimerRef.current = null;
              loadPuzzle(nextPuz);
            }, 380);
          }
        }
        return;
      }
      recordResult(true);
      if (motifDrill && !motifDrill.finished) {
        const nextIndex = motifDrill.index + 1;
        const nextSolved = motifDrill.solved + (motifDrill.currentMissed ? 0 : 1);
        const nextAttempted = motifDrill.attempted + (motifDrill.currentMissed ? 0 : 1);
        if (nextIndex >= motifDrill.queueIds.length) {
          setMotifDrill({
            ...motifDrill,
            solved: nextSolved,
            attempted: nextAttempted,
            currentMissed: false,
            finished: true,
          });
          notify(
            `Motif drill complete! ${motifDrill.category}: ${nextSolved}/${nextAttempted} first-try.`,
            'success',
          );
        } else {
          setMotifDrill({
            ...motifDrill,
            index: nextIndex,
            solved: nextSolved,
            attempted: nextAttempted,
            currentMissed: false,
          });
          const nextId = motifDrill.queueIds[nextIndex];
          const nextPuz = sortedPuzzles.find((p) => p.id === nextId);
          if (nextPuz) {
            if (motifAdvanceTimerRef.current) window.clearTimeout(motifAdvanceTimerRef.current);
            motifAdvanceTimerRef.current = window.setTimeout(() => {
              motifAdvanceTimerRef.current = null;
              loadPuzzle(nextPuz);
            }, 680);
          }
        }
        return;
      }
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
    if (motifDrill && !motifDrill.finished) {
      if (motifAdvanceTimerRef.current) {
        window.clearTimeout(motifAdvanceTimerRef.current);
        motifAdvanceTimerRef.current = null;
      }
      const nextIdx = (motifDrill.index + 1) % motifDrill.queueIds.length;
      const nextPuz = sortedPuzzles.find((p) => p.id === motifDrill.queueIds[nextIdx]);
      setMotifDrill((prev) =>
        prev ? { ...prev, index: nextIdx, currentMissed: false } : prev,
      );
      if (nextPuz) loadPuzzle(nextPuz);
      return;
    }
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

  useEffect(() => {
    if (rushState.phase !== 'active' || rushState.mode === 'survival') return;
    const timer = window.setInterval(() => {
      setRushState((prev) => {
        const next = tickPuzzleRush(prev, 1);
        if (next.phase === 'finished' && prev.phase === 'active') {
          triggerHaptic('loss');
          saveRushBest(next.mode, next.score);
        }
        return next;
      });
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [rushState.phase, rushState.mode]);

  useEffect(() => {
    return () => {
      if (rushAdvanceTimerRef.current) window.clearTimeout(rushAdvanceTimerRef.current);
      if (motifAdvanceTimerRef.current) window.clearTimeout(motifAdvanceTimerRef.current);
    };
  }, []);

  function handleStartMotifDrill(cat: string = selectedMotif) {
    if (motifAdvanceTimerRef.current) {
      window.clearTimeout(motifAdvanceTimerRef.current);
      motifAdvanceTimerRef.current = null;
    }
    handleExitRush();
    const matches = sortedPuzzles.filter((p) => p.category === cat);
    if (matches.length === 0) return;
    const unsolved = matches.filter((p) => !puzzleProgress.solvedIds.includes(p.id));
    const solved = matches.filter((p) => puzzleProgress.solvedIds.includes(p.id));
    const ordered = [...unsolved, ...solved];
    setSelectedMotif(cat);
    setCategoryFilter(cat);
    setDifficultyFilter('All');
    setStatusFilter('all');
    setMotifDrill({
      category: cat,
      queueIds: ordered.map((p) => p.id),
      index: 0,
      solved: 0,
      attempted: 0,
      currentMissed: false,
      finished: false,
    });
    loadPuzzle(ordered[0]);
    chessSound.playUiClick();
    triggerHaptic('move');
  }

  function handleExitMotifDrill() {
    if (motifAdvanceTimerRef.current) {
      window.clearTimeout(motifAdvanceTimerRef.current);
      motifAdvanceTimerRef.current = null;
    }
    setMotifDrill(null);
  }

  function handleStartRush(selectedMode: PuzzleRushMode = rushMode) {
    if (rushAdvanceTimerRef.current) {
      window.clearTimeout(rushAdvanceTimerRef.current);
      rushAdvanceTimerRef.current = null;
    }
    handleExitMotifDrill();
    setRushMode(selectedMode);
    const next = startPuzzleRush(sortedPuzzles, selectedMode);
    setRushState(next);
    const first = sortedPuzzles.find((p) => p.id === next.queueIds[0]);
    if (first) loadPuzzle(first);
    chessSound.playUiClick();
    triggerHaptic('move');
  }

  function handleExitRush() {
    if (rushAdvanceTimerRef.current) {
      window.clearTimeout(rushAdvanceTimerRef.current);
      rushAdvanceTimerRef.current = null;
    }
    setRushState(createInitialRushState(sortedPuzzles, rushMode));
  }

  return (
    <div className="space-y-4 ind-stagger">
      {/* Compact Framed Heritage Puzzles Banner */}
      <section className="ind-photo-banner rounded-2xl px-5 py-4 sm:px-6 sm:py-5">
        {!bannerImgFailed && (
          <img
            src={puzzlesBanner}
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setBannerImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-[78%_48%] ind-hero-photo pointer-events-none select-none"
          />
        )}
        <div className="absolute inset-0 ind-photo-banner-scrim pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FAF5E8] leading-tight">
              Tactical Puzzles
            </h1>
            <p className="text-xs sm:text-sm text-[#DFD8C1]/90">
              Step-by-step tactics from beginner to master.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-5 rounded-xl border border-[#E8C563]/25 bg-[#081611]/70 backdrop-blur-md px-4 py-2.5 text-xs shrink-0">
            <div>
              <span className="text-[#C8BFA2] uppercase tracking-wider text-[10px] block">Rating</span>
              <span className="font-mono-num text-lg font-bold text-[#FAF5E8]">{displayRating}</span>
            </div>
            <div>
              <span className="text-[#C8BFA2] uppercase tracking-wider text-[10px] block">Solve Streak</span>
              <span className="font-mono-num text-lg font-bold text-[#FAF5E8] inline-flex items-center gap-1">
                <Flame size={14} className="text-[#F2CF6C]" /> {displayStreak}
              </span>
            </div>
            <div>
              <span className="text-[#C8BFA2] uppercase tracking-wider text-[10px] block">Daily Streak</span>
              <span
                data-testid="daily-puzzle-streak"
                className="font-mono-num text-lg font-bold inline-flex items-center gap-1 text-[#F2CF6C]"
              >
                <CalendarCheck2 size={14} /> {dailyPuzzleStatus.effectiveStreak}d
              </span>
            </div>
            <div>
              <span className="text-[#C8BFA2] uppercase tracking-wider text-[10px] block">Solved</span>
              <span className="font-mono-num text-lg font-bold text-[#FAF5E8]">
                {puzzleProgress.solvedIds.length}/{sortedPuzzles.length}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Daily Puzzle Streak & Escalating Reward Bonus Banner */}
      <section
        data-testid="daily-puzzle-streak-card"
        className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card ind-spotlight px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarCheck2 size={16} className="text-[#DFB247] shrink-0" />
            <h2 className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">
              Daily Puzzle Streak · {dailyPuzzleStatus.nextBonus.tierLabel}
            </h2>
            <span className="text-xs font-mono-num text-[#52555E] dark:text-[#8E93A0]">
              Best {dailyPuzzleStatus.bestStreak}d
            </span>
          </div>
          <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
            {dailyPuzzleStatus.completedToday
              ? `Done today (${dailyPuzzle.title}) · next bonus tomorrow UTC.`
              : dailyPuzzleStatus.atRisk
                ? `Streak at risk · solve ${dailyPuzzle.difficulty} (${dailyPuzzle.rating}) before UTC midnight.`
                : `Today: ${dailyPuzzle.difficulty} (${dailyPuzzle.rating})`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="md:text-right">
            <div className="text-[11px] font-medium text-[#52555E] dark:text-[#8E93A0]">
              {dailyPuzzleStatus.completedToday ? 'Earned Today' : `Day ${dailyPuzzleStatus.nextStreakIfSolvedToday} Bonus`}
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs font-bold mt-0.5">
              <span className="inline-flex items-center gap-1 text-[#9E7412] dark:text-[#DFB247]">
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
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#DFB247]/15 text-[#9E7412] dark:text-[#DFB247] text-xs font-bold whitespace-nowrap">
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
              className="ind-cta-brass inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <CalendarCheck2 size={13} />
              Play Daily Puzzle
            </button>
          )}
        </div>
      </section>

      {/* 3-Minute Puzzle Rush Bar */}
      <section
        data-testid="puzzle-rush-bar"
        className="rounded-xl border border-[#E5E5E2] dark:border-[#DFB247]/22 bg-white dark:bg-[#0D1C16]/88 ind-glass-card px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        {rushState.phase === 'idle' && (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#DFB247]/15 border border-[#DFB247]/35 flex items-center justify-center shrink-0">
                <Zap size={16} className="text-[#9E7412] dark:text-[#F2CF6C]" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#141518] dark:text-[#FAF5E8]">
                  Puzzle Rush · {PUZZLE_RUSH_MODES.find((m) => m.id === rushMode)?.label}
                </div>
                <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                  {PUZZLE_RUSH_MODES.find((m) => m.id === rushMode)?.description}
                  {rushBest > 0 ? ` · Best: ${rushBest}` : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#EFEBE0] dark:bg-[#091812]" role="group" aria-label="Puzzle Rush mode">
                {PUZZLE_RUSH_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`rush-mode-${m.id}`}
                    onClick={() => setRushMode(m.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      rushMode === m.id
                        ? 'bg-[#DFB247] text-[#111610]'
                        : 'text-[#52555E] dark:text-[#A9B8B0] hover:text-[#141518] dark:hover:text-[#FAF5E8]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                data-testid="start-puzzle-rush-btn"
                onClick={() => handleStartRush(rushMode)}
                className="ind-cta-brass inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
              >
                <Zap size={13} />
                Start Rush
              </button>
            </div>
          </>
        )}

        {rushState.phase === 'active' && (
          <>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span
                data-testid="puzzle-rush-clock"
                className={`inline-flex items-center gap-1.5 font-mono-num text-base font-bold px-2.5 py-1 rounded-lg ${
                  rushState.mode !== 'survival' && rushState.secondsRemaining <= 20
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-[#DFB247]/15 text-[#8A610C] dark:text-[#F2CF6C]'
                }`}
              >
                <Timer size={14} />
                {rushState.mode === 'survival'
                  ? 'Survival'
                  : formatRushClock(rushState.secondsRemaining)}
              </span>
              <span className="font-mono-num font-bold text-[#141518] dark:text-[#FAF5E8]">
                Score: <span data-testid="puzzle-rush-score">{rushState.score}</span>
              </span>
              <span className="font-mono-num text-[#52555E] dark:text-[#A9B8B0]">
                Streak: {rushState.streak}
              </span>
              <span className="inline-flex items-center gap-1" aria-label={`${rushState.strikes} of ${PUZZLE_RUSH_MAX_STRIKES} strikes`}>
                {Array.from({ length: PUZZLE_RUSH_MAX_STRIKES }).map((_, i) => (
                  <XCircle
                    key={i}
                    size={15}
                    className={
                      i < rushState.strikes
                        ? 'text-rose-500'
                        : 'text-[#C8C6BE] dark:text-[#2B4338]'
                    }
                  />
                ))}
              </span>
            </div>
            <button
              type="button"
              onClick={handleExitRush}
              className="ind-btn-glass px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              End Run
            </button>
          </>
        )}

        {rushState.phase === 'finished' && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-sm text-[#141518] dark:text-[#FAF5E8]">
                {rushState.endReason === 'completed'
                  ? 'All Puzzles Cleared!'
                  : rushState.endReason === 'strikes'
                    ? '3 Strikes — Run Over'
                    : "Time's Up!"}
              </span>
              <span className="font-mono-num font-bold text-[#9E7412] dark:text-[#F2CF6C]">
                Score {rushState.score}
              </span>
              <span className="font-mono-num text-[#52555E] dark:text-[#A9B8B0]">
                Best {Math.max(rushBests[rushState.mode], rushState.score)} · Max streak {rushState.bestStreakInRun}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleStartRush(rushState.mode)}
                className="ind-cta-brass px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={handleExitRush}
                className="ind-btn-glass px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </>
        )}
      </section>

      {/* Single-Motif Tactical Drill Bar */}
      <section
        data-testid="motif-drill-bar"
        className="rounded-xl border border-[#E5E5E2] dark:border-[#1B382C] bg-white dark:bg-[#0D1C16]/88 ind-glass-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
      >
        {!motifDrill && (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <Target size={15} className="text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#141518] dark:text-[#FAF5E8]">
                  Focused Motif Drill
                </div>
                <p className="text-[11px] text-[#52555E] dark:text-[#9CA3AF]">
                  Drill one tactical pattern straight through.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                aria-label="Choose tactical motif"
                data-testid="motif-drill-select"
                value={selectedMotif}
                onChange={(e) => setSelectedMotif(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#E5E5E2] dark:border-[#1B382C] bg-white dark:bg-[#091812] text-xs font-semibold cursor-pointer"
              >
                {motifOptions.map((m) => (
                  <option key={m} value={m}>
                    {m} ({categoryCounts[m] ?? 0})
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid="start-motif-drill-btn"
                onClick={() => handleStartMotifDrill(selectedMotif)}
                className="ind-btn-glass px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Start Drill
              </button>
            </div>
          </>
        )}

        {motifDrill && !motifDrill.finished && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
                <Target size={14} />
                {motifDrill.category}
              </span>
              <span className="font-mono-num text-[#52555E] dark:text-[#A9B8B0]">
                Puzzle {motifDrill.index + 1}/{motifDrill.queueIds.length}
              </span>
              <span className="font-mono-num font-bold text-[#141518] dark:text-[#FAF5E8]" data-testid="motif-drill-score">
                First-try {motifDrill.solved}/{motifDrill.attempted}
                {motifDrill.attempted > 0
                  ? ` (${Math.round((motifDrill.solved / motifDrill.attempted) * 100)}%)`
                  : ''}
              </span>
            </div>
            <button
              type="button"
              data-testid="exit-motif-drill-btn"
              onClick={handleExitMotifDrill}
              className="ind-btn-glass px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Exit Drill
            </button>
          </>
        )}

        {motifDrill && motifDrill.finished && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {motifDrill.category} Drill Complete!
              </span>
              <span className="font-mono-num font-bold text-[#141518] dark:text-[#FAF5E8]">
                First-try {motifDrill.solved}/{motifDrill.attempted}
                {motifDrill.attempted > 0
                  ? ` (${Math.round((motifDrill.solved / motifDrill.attempted) * 100)}%)`
                  : ''}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleStartMotifDrill(motifDrill.category)}
                className="ind-cta-brass px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
              >
                Repeat
              </button>
              <button
                type="button"
                onClick={handleExitMotifDrill}
                className="ind-btn-glass px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Puzzle Board */}
        <div className="lg:col-span-7 max-w-[580px] xl:max-w-[620px] w-full mx-auto lg:mx-0 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#52555E] dark:text-[#9CA3AF] px-0.5">
            <div className="min-w-0">
              <span className="font-semibold text-[#141518] dark:text-[#F4F5F7] truncate flex items-center gap-1.5">
                {status === 'solved'
                  ? activePuzzle.title
                  : isViewingDaily
                    ? `Today's Daily · ${todayDateLabel}`
                    : 'Find the Best Move'}
                {isViewingDaily && status === 'solved' && (
                  <span className="text-[11px] font-medium text-[#9E7412] dark:text-[#DFB247] shrink-0">
                    · Daily
                  </span>
                )}
              </span>
              <span className="font-mono-num text-[11px] shrink-0">
                {status === 'solved'
                  ? `${activePuzzle.difficulty} · ${activePuzzle.category} · ${activePuzzle.rating}`
                  : `${activePuzzle.difficulty} · ${activePuzzle.rating}`}
              </span>
            </div>
            {status !== 'solved' && (
              <button
                type="button"
                data-testid="puzzle-hint-btn"
                onClick={handleShowHint}
                disabled={Boolean(activeHintText)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#C9971F]/65 dark:border-[#DFB247]/65 bg-[#DFB247]/22 hover:bg-[#DFB247]/32 text-[#7A5608] dark:text-[#F6D67B] text-xs font-bold shadow-xs transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Lightbulb size={14} />
                {activeHintText ? 'Hint shown' : `Hint (${HINT_COST_GEMS}g)`}
              </button>
            )}
          </div>

          {status !== 'solved' && activeHintText && (
            <div
              data-testid="puzzle-inline-hint"
              className="rounded-lg border border-[#DFB247]/45 bg-[#DFB247]/12 px-3.5 py-2 flex items-start gap-2 text-xs"
            >
              <Lightbulb size={15} className="text-[#9E7412] dark:text-[#DFB247] shrink-0 mt-0.5" />
              <div className="min-w-0 text-[#141518] dark:text-[#F4F5F7]">
                <span className="font-bold text-[#9E7412] dark:text-[#DFB247] mr-1.5">
                  Hint (Piece on {activeHintText.fromSquare}):
                </span>
                <span>{activeHintText.text}</span>
              </div>
            </div>
          )}

          <div className="-mx-2 sm:mx-0">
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
              highContrast={prefs.highContrastBoard}
              interactive={status !== 'solved' && !awaitingReply}
              allowedColor={chess.turn()}
              lastMove={lastMove}
              hintMove={hintMove}
              onMove={handleMove}
            />
          </div>

          {/* Clean Feedback & Action Bar */}
          <div
            className={`rounded-xl border p-4 transition-all ${
              status === 'solved'
                ? 'border-emerald-500/40 bg-gradient-to-b from-emerald-500/10 to-transparent dark:border-emerald-500/30'
                : status === 'wrong'
                  ? 'border-rose-500/40 bg-rose-500/5 dark:border-rose-500/30'
                  : 'border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88'
            }`}
          >
            <div className="flex flex-col gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                {status === 'solved' && <CheckCircle2 size={18} className="text-emerald-500 shrink-0 mt-0.5" />}
                {status === 'wrong' && <XCircle size={18} className="text-rose-500 shrink-0 mt-0.5" />}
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
                      Incorrect — try a check, capture, or threat.
                    </span>
                  ) : (
                    <span className="font-semibold text-[#141518] dark:text-[#D1D5DB]">
                      {chess.turn() === 'w' ? 'White' : 'Black'} to move
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => loadPuzzle(activePuzzle)}
                  className="ind-btn-glass inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw size={14} />
                  Retry
                </button>
                <button
                  type="button"
                  onClick={goToNextPuzzle}
                  className="ind-cta-brass inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  Next puzzle
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>

            {/* Solved Rewards Breakdown */}
            {status === 'solved' && lastEarnedReward && (
              <div className="mt-3 pt-3 border-t border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Flame size={14} className="text-[#DFB247]" />
                  <span className="font-semibold text-[#141518] dark:text-[#F4F5F7]">
                    {lastEarnedReward.isDailyBonus
                      ? `Daily Streak Milestone (${lastEarnedReward.streak}d)`
                      : 'Reward Earned'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 font-mono-num font-bold">
                  <span className="inline-flex items-center gap-1 text-[#9E7412] dark:text-[#DFB247]">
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
                Catalog ({filteredPuzzles.length} {filteredPuzzles.length === 1 ? 'puzzle' : 'puzzles'})
              </span>
              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setCategoryFilter('Daily');
                  setDifficultyFilter('All');
                  loadPuzzle(dailyPuzzle);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#9E7412] dark:text-[#DFB247] hover:underline"
              >
                <CalendarCheck2 size={13} />
                Today's Daily
              </button>
            </div>

            {/* Quick Category Filter Chips (single clean row) */}
            <div className="flex flex-nowrap overflow-x-auto items-center gap-1.5 pb-1">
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
                    className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'ind-tab-active font-bold'
                        : 'ind-btn-glass'
                    }`}
                  >
                    {c === 'Daily' && (
                      <CalendarCheck2 size={12} className={active ? 'text-[#101610]' : 'text-[#A87B16] dark:text-[#F2CF6C]'} />
                    )}
                    <span>{c}</span>
                    <span
                      className={`text-[11px] font-mono-num ${
                        active ? 'text-[#111610]/75' : 'text-[#6E737D] dark:text-[#9CA3AF]'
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
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5E5E2] dark:border-[#1B382C] bg-white dark:bg-[#0D1C16] text-xs disabled:opacity-50"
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
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5E5E2] dark:border-[#1B382C] bg-white dark:bg-[#0D1C16] text-xs"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Puzzle status filter">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'unsolved', label: 'Unsolved' },
                  { id: 'solved', label: 'Solved' },
                  { id: 'missed', label: `Missed (${missedIds.length})` },
                ] as const
              ).map((opt) => {
                const active = statusFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`puzzle-status-${opt.id}`}
                    onClick={() => {
                      chessSound.playUiClick();
                      setStatusFilter(opt.id);
                      if (opt.id === 'missed' && categoryFilter === 'Daily') {
                        setCategoryFilter('All');
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      active
                        ? opt.id === 'missed'
                          ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 ring-1 ring-rose-500/45'
                          : 'ind-tab-active font-bold'
                        : 'ind-btn-glass'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}

              {missedIds.length > 0 && (
                <button
                  type="button"
                  data-testid="review-missed-btn"
                  onClick={() => {
                    const firstMissed = sortedPuzzles.find((p) => missedIds.includes(p.id));
                    if (firstMissed) {
                      chessSound.playUiClick();
                      setCategoryFilter('All');
                      setDifficultyFilter('All');
                      setStatusFilter('missed');
                      loadPuzzle(firstMissed);
                    }
                  }}
                  className="ml-auto text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Review missed
                </button>
              )}
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-[#E5E5E2] dark:divide-[#163026] border-t border-[#E5E5E2] dark:border-[#163026]">
              {filteredPuzzles.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#52555E] dark:text-[#9CA3AF]">
                  {statusFilter === 'missed'
                    ? 'No missed puzzles waiting for review. Clean solving!'
                    : 'No puzzles match the current filters.'}
                </p>
              ) : (
                filteredPuzzles.map((p, idx) => {
                  const isDaily = p.id === dailyPuzzle.id;
                  const isSolved =
                    puzzleProgress.solvedIds.includes(p.id) ||
                    (isDaily && dailyPuzzleStatus.completedToday);
                  const isMissed = missedIds.includes(p.id);
                  const missCount = missedCounts[p.id] ?? 0;
                  const isCurrent = p.id === activePuzzle.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => loadPuzzle(p)}
                      className={`w-full py-2.5 px-3 text-left flex items-center justify-between gap-2 rounded-lg ind-row-glide cursor-pointer ${
                        isCurrent
                          ? 'bg-[#E4B43B]/[0.14] text-[#141518] dark:text-[#FAF5E8] ring-1 ring-[#E4B43B]/45'
                          : 'hover:bg-[#E4B43B]/[0.07]'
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
                            <span className="shrink-0 text-[11px] font-medium text-[#9E7412] dark:text-[#DFB247]">
                              · Daily
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#52555E] dark:text-[#8E93A0] font-mono-num flex items-center gap-1.5">
                          <span>
                            {isDaily && !isSolved
                              ? `${p.difficulty} · ${p.rating}`
                              : `${p.difficulty} · ${p.category} · ${p.rating}`}
                          </span>
                          {isMissed && (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              · {missCount > 1 ? `${missCount}x missed` : 'Missed'}
                            </span>
                          )}
                        </div>
                      </div>
                      {isSolved ? (
                        <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
                      ) : isMissed ? (
                        <XCircle size={15} className="text-rose-500/85 shrink-0" />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {puzzleProgress.attempts.length > 0 && (
            <div className="space-y-2 border-t border-[#E5E5E2] dark:border-[#163026] pt-4">
              <h2 className="text-xs font-bold text-[#52555E] dark:text-[#8E93A0]">
                Recent Attempts
              </h2>
              <ul className="divide-y divide-[#E5E5E2] dark:divide-[#163026] text-xs">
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
