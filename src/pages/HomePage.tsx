import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  CalendarCheck2,
  Check,
  ChevronRight,
  Cpu,
  Gift,
  Puzzle,
  Settings2,
  ShoppingBag,
  Swords,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from '../components/BrandLogo';
import { CoinIcon, ExpIcon, GemIcon } from '../components/CurrencyIcons';
import { applyEventMultipliers } from '../chess/shop';
import { chessSound } from '../chess/sound';
import { getDailyPuzzle } from '../chess/puzzles';
import { loadCachedLessons, loadCachedPuzzles } from '../lib/localStore';
import { fetchLivePublicGames } from '../lib/multiplayerService';
import { DAILY_QUEST_DEFINITIONS, type DailyQuestId } from '../chess/quests';
import {
  WEEKLY_CHALLENGE_DEFINITIONS,
  type WeeklyChallengeId,
} from '../chess/weeklyChallenges';
import type { ChessGameDoc, GameMode } from '../chess/types';

interface HomePageProps {
  onQuickStart: (opts: {
    mode: GameMode;
    timeControl?: string;
    openCustom?: boolean;
    spectateGameId?: string;
  }) => void;
}

const HOME_CLOCKS = [
  { id: '∞', label: '∞' },
  { id: '15+10', label: '15+10' },
  { id: '10+0', label: '10+0' },
  { id: '5+0', label: '5+0' },
  { id: '3+0', label: '3+0' },
  { id: '1+0', label: '1+0' },
];

export function HomePage({ onQuickStart }: HomePageProps) {
  const {
    profile,
    localGames,
    puzzleProgress,
    completedLessons,
    botStats,
    adaptiveBot,
    levelInfo,
    dailyClaimAvailable,
    claimDailyReward,
    dailyPuzzleStatus,
    activeEvents,
    ownedShopItems,
    setPage,
    openGameInAnalysis,
    openDailyPuzzle,
    dailyQuests,
    questStreakSummary,
    claimDailyQuest,
    claimDailyQuestBonus,
    weeklyChallenges,
    weeklySummary,
    claimWeeklyChallengeItem,
    claimWeeklyBonus,
  } = useApp();

  const todayPuzzle = useMemo(() => getDailyPuzzle(), []);

  const dailyPreview = applyEventMultipliers({ coins: 60, gems: 12, exp: 40 }, activeEvents);
  const activeEventLabels = [
    activeEvents.doubleCoins ? '2x Coins' : '',
    activeEvents.doubleExp ? '2x EXP' : '',
    activeEvents.doubleGems ? '2x Gems' : '',
  ].filter(Boolean);

  const [selectedClock, setSelectedClock] = useState('10+0');
  const [liveGames, setLiveGames] = useState<ChessGameDoc[]>([]);

  const puzzles = useMemo(() => loadCachedPuzzles(), []);
  const lessons = useMemo(() => loadCachedLessons(), []);

  const nextPuzzle = useMemo(() => {
    const sorted = [...puzzles].sort((a, b) => a.rating - b.rating);
    return sorted.find((p) => !puzzleProgress.solvedIds.includes(p.id)) ?? sorted[0];
  }, [puzzles, puzzleProgress.solvedIds]);

  const nextLesson = useMemo(
    () => lessons.find((l) => !completedLessons.includes(l.id)) ?? lessons[0],
    [lessons, completedLessons],
  );

  useEffect(() => {
    let active = true;
    fetchLivePublicGames()
      .then((g) => {
        if (active) setLiveGames(g);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const roadmap = [
    {
      num: '01',
      title: `Lesson ${nextLesson.number}: ${nextLesson.title}`,
      meta: `${completedLessons.length}/${lessons.length} lessons completed`,
      done: completedLessons.length >= lessons.length,
      cta: completedLessons.length > 0 ? 'Continue' : 'Start',
      onClick: () => {
        chessSound.playUiClick();
        setPage('Learn');
      },
    },
    {
      num: '02',
      title: `Play ${adaptiveBot.tierLabel} Computer`,
      meta:
        botStats.winStreak >= 1
          ? `${botStats.winStreak}-win streak · Harder bot active`
          : botStats.lossStreak >= 1
            ? `${botStats.lossStreak}-loss streak · Gentle pacing active`
            : 'Adaptive pacing matched to your skill',
      done: botStats.wins + botStats.losses + botStats.draws > 0,
      cta: 'Play Bot',
      onClick: () => onQuickStart({ mode: 'ai', timeControl: selectedClock }),
    },
    {
      num: '03',
      title: `Puzzle: ${nextPuzzle.title}`,
      meta: `${nextPuzzle.difficulty} · ${nextPuzzle.category}`,
      done: puzzleProgress.solvedIds.length > 0,
      cta: 'Solve',
      onClick: () => {
        chessSound.playUiClick();
        setPage('Puzzles');
      },
    },
    {
      num: '04',
      title: 'Play a live 1v1 match or invite a friend',
      meta: 'Real-time clocks & private room codes',
      done: Boolean(profile && profile.gamesPlayed > 0),
      cta: 'Play Online',
      onClick: () => onQuickStart({ mode: 'online', timeControl: selectedClock }),
    },
  ];

  return (
    <div data-testid="home-page" className="space-y-8">
      {activeEventLabels.length > 0 && (
        <div
          data-testid="home-event-banner"
          className="rounded-xl border border-[#E8B400]/50 bg-[#E8B400]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CalendarCheck2 size={16} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
            <div className="text-xs sm:text-sm font-bold text-[#141518] dark:text-[#F4F5F7] truncate">
              {activeEvents.eventTitle || 'Live Bonus Event Active'}
            </div>
          </div>
          <span className="font-mono-num text-xs font-bold text-[#8F6A00] dark:text-[#E8B400]">
            {activeEventLabels.join(' · ')}
          </span>
        </div>
      )}

      {/* HERO HEADER & PRIMARY PLAY HUB */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Primary Arena Controls (7 cols) */}
        <div className="lg:col-span-7 rounded-xl border border-[#DFDDD5] dark:border-[#252A32] bg-white dark:bg-[#16191D] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3.5">
            <BrandLogo size="lg" />
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight text-[#141518] dark:text-[#F4F5F7]">
                IND CHESS
              </h1>
              <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
                Choose a time control and start your next match.
              </p>
            </div>
          </div>

          {/* Time Control Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#52555E] dark:text-[#9CA3AF]">
              <span className="font-semibold">Time control</span>
              <span>Relaxed → Fast</span>
            </div>
            <div
              className="grid grid-cols-6 gap-1.5 p-1.5 rounded-xl bg-[#F0F0EC] dark:bg-[#101010]"
              role="radiogroup"
              aria-label="Quick time control"
            >
              {HOME_CLOCKS.map((tc) => {
                const active = selectedClock === tc.id;
                return (
                  <button
                    key={tc.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      chessSound.playUiClick();
                      setSelectedClock(tc.id);
                    }}
                    className={`min-h-[42px] rounded-lg font-mono-num text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#E8B400] text-[#0F0F0F]'
                        : 'text-[#52555E] dark:text-[#9CA3AF] hover:text-[#141518] dark:hover:text-white'
                    }`}
                  >
                    {tc.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dominant Play Computer CTA */}
          <button
            type="button"
            data-start="true"
            onClick={() => onQuickStart({ mode: 'ai', timeControl: selectedClock })}
            className="w-full min-h-[62px] flex items-center justify-between gap-4 px-5 py-3.5 rounded-lg bg-[#E5B200] hover:bg-[#D4A400] text-[#111315] shadow-[0_3px_0_#9E7800] active:translate-y-[2px] active:shadow-[0_1px_0_#9E7800] transition-colors text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#0F0F0F]/10 flex items-center justify-center shrink-0">
                <Bot size={22} />
              </div>
              <div className="min-w-0">
                <div className="font-display text-lg font-extrabold leading-tight">
                  Play Computer
                </div>
                <div className="text-xs text-[#0F0F0F]/80 mt-0.5 font-semibold truncate">
                  {adaptiveBot.tierLabel} · {selectedClock === '∞' ? 'Unlimited time' : `${selectedClock} clock`}
                </div>
              </div>
            </div>
            <ArrowRight size={20} className="shrink-0" />
          </button>

          {/* Large Easy-to-Tap Game Mode Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onQuickStart({ mode: 'online', timeControl: selectedClock })}
              className="min-h-[58px] flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-[#F5F5F3] dark:bg-[#1B1B1B] hover:bg-[#EAEAE6] dark:hover:bg-[#232323] border border-[#E5E5E2] dark:border-[#2A2A2A] transition-colors text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Swords size={20} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">
                    Play Online
                  </div>
                  <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] truncate">
                    Live 1v1 matchmaking
                  </div>
                </div>
              </div>
              <ChevronRight size={16} className="text-[#8E93A0] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onQuickStart({ mode: 'friend', timeControl: selectedClock })}
              className="min-h-[58px] flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-[#F5F5F3] dark:bg-[#1B1B1B] hover:bg-[#EAEAE6] dark:hover:bg-[#232323] border border-[#E5E5E2] dark:border-[#2A2A2A] transition-colors text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <UserPlus size={20} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">
                    Play a Friend
                  </div>
                  <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] truncate">
                    Private room or code
                  </div>
                </div>
              </div>
              <ChevronRight size={16} className="text-[#8E93A0] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onQuickStart({ mode: 'custom', timeControl: selectedClock, openCustom: true })}
              className="min-h-[58px] flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-[#F5F5F3] dark:bg-[#1B1B1B] hover:bg-[#EAEAE6] dark:hover:bg-[#232323] border border-[#E5E5E2] dark:border-[#2A2A2A] transition-colors text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Settings2 size={20} className="text-[#52555E] dark:text-[#9CA3AF] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">
                    Custom Game
                  </div>
                  <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] truncate">
                    Custom armies &amp; ∞ timer
                  </div>
                </div>
              </div>
              <ChevronRight size={16} className="text-[#8E93A0] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onQuickStart({ mode: 'local', timeControl: selectedClock })}
              className="min-h-[58px] flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-[#F5F5F3] dark:bg-[#1B1B1B] hover:bg-[#EAEAE6] dark:hover:bg-[#232323] border border-[#E5E5E2] dark:border-[#2A2A2A] transition-colors text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Users size={20} className="text-[#52555E] dark:text-[#9CA3AF] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">
                    Pass &amp; Play
                  </div>
                  <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] truncate">
                    2 players on one device
                  </div>
                </div>
              </div>
              <ChevronRight size={16} className="text-[#8E93A0] shrink-0" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onQuickStart({ mode: 'ai_vs_ai', timeControl: selectedClock })}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#F0F0EC] dark:bg-[#121212] hover:bg-[#E5E5DF] dark:hover:bg-[#1E1E1E] border border-[#E5E5E2] dark:border-[#242424] text-sm font-semibold text-[#141518] dark:text-[#D1D5DB] transition-colors"
          >
            <Cpu size={16} className="text-[#52555E] dark:text-[#9CA3AF]" />
            <span>Watch AI vs AI Exhibition</span>
          </button>
        </div>

        {/* Right: Training, Daily Rewards & Level Progress (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Player Level Progress + Daily Reward */}
          <div className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">
                  Season Progress
                </div>
                <div className="font-display text-xl font-bold text-[#141518] dark:text-[#F4F5F7] mt-0.5">
                  Level {levelInfo.level}
                </div>
              </div>
              <span className="font-mono-num text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">
                {levelInfo.expIntoLevel} / {levelInfo.expForNextLevel} EXP
              </span>
            </div>

            <div className="w-full h-2.5 rounded-full bg-[#EAEAE6] dark:bg-[#222222] overflow-hidden">
              <div
                className="h-full bg-[#E8B400] transition-all duration-300"
                style={{ width: `${levelInfo.progressPct}%` }}
              />
            </div>

            <button
              type="button"
              disabled={!dailyClaimAvailable}
              onClick={() => claimDailyReward()}
              className={`w-full min-h-[50px] flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm font-bold transition-colors ${
                dailyClaimAvailable
                  ? 'bg-[#779952] hover:bg-[#6A8A47] text-white'
                  : 'bg-[#F0F0EC] dark:bg-[#1C1C1C] text-[#52555E] dark:text-[#8E93A0] cursor-default'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Gift size={18} />
                {dailyClaimAvailable ? 'Claim Daily Reward' : 'Daily Reward Claimed'}
              </span>
              <span className="font-mono-num text-xs font-semibold inline-flex items-center gap-1.5">
                {dailyClaimAvailable ? (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <CoinIcon size={13} /> +{dailyPreview.coins}
                    </span>
                    <span className="opacity-70">·</span>
                    <span className="inline-flex items-center gap-1">
                      <GemIcon size={13} /> +{dailyPreview.gems}
                    </span>
                  </>
                ) : (
                  'Come back tomorrow'
                )}
              </span>
            </button>
          </div>

          {/* Clean Hairline-Divided Standings, Training & Shop List (No Cards-in-Cards) */}
          <div className="rounded-xl border border-[#DFDDD5] dark:border-[#252A32] bg-white dark:bg-[#16191D] overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2.5 border-b border-[#EAE8E1] dark:border-[#21262D]">
              <h2 className="font-display text-base font-bold text-[#16181C] dark:text-[#F0F1F3]">
                Standings, Training &amp; Shop
              </h2>
              <span className="text-[11px] font-semibold text-[#686D76] dark:text-[#8B929E]">
                Quick links
              </span>
            </div>

            <div className="divide-y divide-[#EAE8E1] dark:divide-[#21262D]">
              <button
                type="button"
                data-testid="home-leaderboard-card"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('Leaderboard');
                }}
                className="w-full min-h-[58px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#F7F6F2] dark:hover:bg-[#1C2026] transition-colors text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Trophy size={18} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#F0F1F3]">
                      Leaderboard &amp; Rankings
                    </div>
                    <div className="text-xs text-[#60656E] dark:text-[#969DA9] truncate">
                      Global, weekly, monthly &amp; country standings
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-[#8A8F99] shrink-0" />
              </button>

              <button
                type="button"
                data-testid="home-daily-puzzle-card"
                onClick={() => {
                  chessSound.playUiClick();
                  openDailyPuzzle();
                }}
                className="w-full min-h-[58px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#F7F6F2] dark:hover:bg-[#1C2026] transition-colors text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <CalendarCheck2 size={18} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#F0F1F3] flex items-center gap-1.5">
                      <span>Daily Puzzle</span>
                      <span aria-hidden="true" className="text-[#8A8F99] font-normal">·</span>
                      <span className="text-xs font-semibold text-[#8F6A00] dark:text-[#E5B200]">
                        {dailyPuzzleStatus.completedToday ? 'Solved' : 'Active'}
                      </span>
                    </div>
                    <div className="text-xs text-[#60656E] dark:text-[#969DA9] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {dailyPuzzleStatus.completedToday ? (
                        <span className="truncate">
                          Streak maintained ({dailyPuzzleStatus.effectiveStreak}d) · Next bonus tomorrow
                        </span>
                      ) : (
                        <>
                          <span>{todayPuzzle.difficulty} · {todayPuzzle.rating}</span>
                          <span className="inline-flex items-center gap-1 shrink-0 font-mono-num font-semibold text-[#8F6A00] dark:text-[#E5B200]">
                            <CoinIcon size={12} />+{dailyPuzzleStatus.nextBonus.coins}
                          </span>
                          <span className="inline-flex items-center gap-1 shrink-0 font-mono-num font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                            <GemIcon size={12} />+{dailyPuzzleStatus.nextBonus.gems}
                          </span>
                          <span className="inline-flex items-center gap-1 shrink-0 font-mono-num font-semibold text-[#3D6B48] dark:text-[#6EA86B]">
                            <ExpIcon size={12} />+{dailyPuzzleStatus.nextBonus.exp}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-[#8A8F99] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('Puzzles');
                }}
                className="w-full min-h-[56px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#F7F6F2] dark:hover:bg-[#1C2026] transition-colors text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Puzzle size={18} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#F0F1F3]">
                      Tactical Puzzles
                    </div>
                    <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
                      {puzzleProgress.solvedIds.length}/{puzzles.length} solved
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-[#8A8F99] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('Learn');
                }}
                className="w-full min-h-[56px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#F7F6F2] dark:hover:bg-[#1C2026] transition-colors text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <BookOpen size={18} className="text-[#4E7A45] dark:text-[#78A66C] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#F0F1F3]">
                      Chess Academy
                    </div>
                    <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
                      {completedLessons.length}/{lessons.length} lessons completed
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-[#8A8F99] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('Shop');
                }}
                className="w-full min-h-[56px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#F7F6F2] dark:hover:bg-[#1C2026] transition-colors text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <ShoppingBag size={18} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#F0F1F3]">
                      Cosmetic Shop
                    </div>
                    <div className="text-xs text-[#60656E] dark:text-[#969DA9] truncate">
                      Boards, pieces, sounds &amp; VFX · {ownedShopItems.length} owned
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-[#8A8F99] shrink-0" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* DAILY QUESTS & STREAK REWARDS */}
      <section
        data-testid="daily-quests-section"
        className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[#141518] dark:text-[#F4F5F7]">
              Daily Quests
            </h2>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
              Complete all 3 UTC quests to grow your streak ({questStreakSummary.effectiveStreak}d active · Best {questStreakSummary.bestStreak}d).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono-num text-xs font-bold text-[#8F6A00] dark:text-[#E8B400]">
              {questStreakSummary.completedCount}/{DAILY_QUEST_DEFINITIONS.length} done
            </span>
            {questStreakSummary.allClearBonusReady ? (
              <button
                type="button"
                data-testid="claim-all-quests-bonus-btn"
                onClick={() => claimDailyQuestBonus()}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Gift size={14} />
                <span>Claim Bonus (+{questStreakSummary.bonusReward.coins}c)</span>
              </button>
            ) : questStreakSummary.allClearBonusClaimedToday ? (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#779952]/15 text-[#779952] text-xs font-bold whitespace-nowrap">
                <Check size={13} /> Streak Secured
              </span>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAE8E1] dark:divide-[#21262D] border-t border-[#EAE8E1] dark:border-[#21262D] -mx-5 sm:-mx-6 px-0">
          {DAILY_QUEST_DEFINITIONS.map((q) => {
            const count = dailyQuests.progress[q.id];
            const done = count >= q.target;
            const claimed = dailyQuests.claimed[q.id];
            const pct = Math.min(100, Math.round((count / q.target) * 100));
            const goTarget = (id: DailyQuestId) => {
              chessSound.playUiClick();
              if (id === 'play_match') {
                onQuickStart({ mode: 'ai', timeControl: selectedClock });
              } else if (id === 'solve_puzzle') {
                openDailyPuzzle();
              } else {
                setPage('Learn');
              }
            };
            return (
              <div
                key={q.id}
                data-testid={`quest-card-${q.id}`}
                className="px-5 sm:px-6 pt-4 pb-1 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">
                      {q.title}
                    </div>
                    <span className="font-mono-num text-[11px] font-bold text-[#52555E] dark:text-[#9CA3AF] shrink-0">
                      {Math.min(count, q.target)}/{q.target}
                    </span>
                  </div>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] leading-snug">
                    {q.description}
                  </p>
                  <div className="w-full h-1.5 rounded-full bg-[#E5E5E2] dark:bg-[#222222] overflow-hidden mt-2">
                    <div
                      className={`h-full transition-all duration-300 ${done ? 'bg-[#779952]' : 'bg-[#E8B400]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2 font-mono-num text-[11px] font-bold">
                    <span className="inline-flex items-center gap-0.5 text-[#8F6A00] dark:text-[#E8B400]">
                      <CoinIcon size={12} />+{q.coins}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[#0284C7] dark:text-[#38BDF8]">
                      <GemIcon size={12} />+{q.gems}
                    </span>
                  </div>
                  {claimed ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#779952]/15 text-[#779952] text-[11px] font-bold">
                      <Check size={12} /> Claimed
                    </span>
                  ) : done ? (
                    <button
                      type="button"
                      data-testid={`claim-quest-${q.id}`}
                      onClick={() => claimDailyQuest(q.id)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#779952] hover:bg-[#6A8A47] text-white text-xs font-bold whitespace-nowrap"
                    >
                      Claim
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => goTarget(q.id)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#EAEAE6] dark:bg-[#222222] hover:bg-[#DEDED8] dark:hover:bg-[#2C2C2C] text-xs font-semibold text-[#141518] dark:text-[#F4F5F7] whitespace-nowrap"
                    >
                      Go
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* WEEKLY MINI-CHALLENGES */}
      <section
        data-testid="weekly-challenges-section"
        className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[#141518] dark:text-[#F4F5F7]">
              Weekly Challenges
            </h2>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
              UTC week {weeklySummary.weekUtc} · Finish all 3 for the Weekly Chest ({weeklySummary.weeksCompleted} weeks cleared).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono-num text-xs font-bold text-[#8F6A00] dark:text-[#E8B400]">
              {weeklySummary.completedCount}/{WEEKLY_CHALLENGE_DEFINITIONS.length} done
            </span>
            {weeklySummary.bonusReady ? (
              <button
                type="button"
                data-testid="claim-weekly-bonus-btn"
                onClick={() => claimWeeklyBonus()}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trophy size={14} />
                <span>Claim Chest (+{weeklySummary.bonusReward.coins}c)</span>
              </button>
            ) : weeklySummary.bonusClaimed ? (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#779952]/15 text-[#779952] text-xs font-bold whitespace-nowrap">
                <Check size={13} /> Chest Claimed
              </span>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAE8E1] dark:divide-[#21262D] border-t border-[#EAE8E1] dark:border-[#21262D] -mx-5 sm:-mx-6 px-0">
          {WEEKLY_CHALLENGE_DEFINITIONS.map((c) => {
            const count = weeklyChallenges.progress[c.id];
            const done = count >= c.target;
            const claimed = weeklyChallenges.claimed[c.id];
            const pct = Math.min(100, Math.round((count / c.target) * 100));
            const goTarget = (id: WeeklyChallengeId) => {
              chessSound.playUiClick();
              if (id === 'weekly_matches') {
                onQuickStart({ mode: 'ai', timeControl: selectedClock });
              } else if (id === 'weekly_puzzles') {
                setPage('Puzzles');
              } else {
                setPage('Learn');
              }
            };
            return (
              <div
                key={c.id}
                data-testid={`weekly-card-${c.id}`}
                className="px-5 sm:px-6 pt-4 pb-1 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">
                      {c.title}
                    </div>
                    <span className="font-mono-num text-[11px] font-bold text-[#52555E] dark:text-[#9CA3AF] shrink-0">
                      {Math.min(count, c.target)}/{c.target}
                    </span>
                  </div>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] leading-snug">
                    {c.description}
                  </p>
                  <div className="w-full h-1.5 rounded-full bg-[#E5E5E2] dark:bg-[#222222] overflow-hidden mt-2">
                    <div
                      className={`h-full transition-all duration-300 ${done ? 'bg-[#779952]' : 'bg-[#E8B400]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2 font-mono-num text-[11px] font-bold">
                    <span className="inline-flex items-center gap-0.5 text-[#8F6A00] dark:text-[#E8B400]">
                      <CoinIcon size={12} />+{c.coins}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[#0284C7] dark:text-[#38BDF8]">
                      <GemIcon size={12} />+{c.gems}
                    </span>
                  </div>
                  {claimed ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#779952]/15 text-[#779952] text-[11px] font-bold">
                      <Check size={12} /> Claimed
                    </span>
                  ) : done ? (
                    <button
                      type="button"
                      data-testid={`claim-weekly-${c.id}`}
                      onClick={() => claimWeeklyChallengeItem(c.id)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#779952] hover:bg-[#6A8A47] text-white text-xs font-bold whitespace-nowrap"
                    >
                      Claim
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => goTarget(c.id)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#EAEAE6] dark:bg-[#222222] hover:bg-[#DEDED8] dark:hover:bg-[#2C2C2C] text-xs font-semibold text-[#141518] dark:text-[#F4F5F7] whitespace-nowrap"
                    >
                      Go
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* BELOW THE FOLD: Beginner Roadmap + Recent Games */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Step-by-Step Beginner Track */}
        <div className="lg:col-span-7 rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 sm:p-6 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#141518] dark:text-[#F4F5F7]">
              Beginner Roadmap
            </h2>
            <span className="font-mono-num text-xs text-[#52555E] dark:text-[#9CA3AF]">
              {roadmap.filter((r) => r.done).length}/{roadmap.length} done
            </span>
          </div>

          <ol className="divide-y divide-[#ECECE8] dark:divide-[#242424]">
            {roadmap.map((step) => (
              <li key={step.num} className="py-3.5 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <span
                    className={`mt-0.5 w-6 h-6 rounded-md font-mono-num text-xs font-semibold flex items-center justify-center shrink-0 ${
                      step.done
                        ? 'bg-[#779952]/20 text-[#779952]'
                        : 'bg-[#F0F0EC] dark:bg-[#222222] text-[#52555E] dark:text-[#9CA3AF]'
                    }`}
                  >
                    {step.done ? <Check size={13} /> : step.num}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
                      {step.title}
                    </div>
                    <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
                      {step.meta}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={step.onClick}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#F0F0EC] dark:bg-[#222222] hover:bg-[#E5E5DE] dark:hover:bg-[#2C2C2C] text-xs font-bold text-[#141518] dark:text-[#F4F5F7] transition-colors whitespace-nowrap shrink-0"
                >
                  {step.cta}
                </button>
              </li>
            ))}
          </ol>
        </div>

        {/* Right: Recent Games + Live Boards */}
        <div className="lg:col-span-5 rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 sm:p-6 space-y-6">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#141518] dark:text-[#F4F5F7]">
                Recent Games
              </h2>
              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('History');
                }}
                className="text-xs font-semibold text-[#8F6A00] dark:text-[#E8B400] hover:underline"
              >
                View all
              </button>
            </div>

            {localGames.length === 0 ? (
              <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] pt-1">
                No games recorded yet. Tap Play Computer or Play Online to start your first match.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECECE8] dark:divide-[#242424]">
                {localGames.slice(0, 4).map((g) => (
                  <li key={g.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate text-[#141518] dark:text-[#F4F5F7]">
                        {g.whiteName} vs {g.blackName}
                      </div>
                      <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] font-mono-num">
                        {g.result} · {g.timeControl} · {g.moveCount} moves
                      </div>
                    </div>
                    {g.pgn && (
                      <button
                        type="button"
                        onClick={() => {
                          chessSound.playUiClick();
                          openGameInAnalysis(g.pgn);
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-[#F0F0EC] dark:bg-[#222222] text-xs font-semibold text-[#141518] dark:text-[#F4F5F7] shrink-0"
                      >
                        Analyze
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {liveGames.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-[#ECECE8] dark:border-[#242424]">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#141518] dark:text-[#F4F5F7]">
                  Live Boards
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    chessSound.playUiClick();
                    setPage('Leaderboard');
                  }}
                  className="text-xs font-semibold text-[#8F6A00] dark:text-[#E8B400] hover:underline"
                >
                  Rankings
                </button>
              </div>
              <ul className="divide-y divide-[#ECECE8] dark:divide-[#242424]">
                {liveGames.slice(0, 3).map((g) => (
                  <li key={g.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold truncate text-[#141518] dark:text-[#F4F5F7]">
                        {g.whiteName} vs {g.blackName}
                      </div>
                      <div className="font-mono-num text-[#52555E] dark:text-[#9CA3AF]">
                        {g.timeControl} · {g.moveCount} moves
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onQuickStart({ mode: 'online', spectateGameId: g.id })}
                      className="min-h-[34px] px-3 rounded-lg bg-[#F0F0EC] dark:bg-[#222222] text-xs font-semibold text-[#141518] dark:text-[#F4F5F7] shrink-0"
                    >
                      Watch
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
