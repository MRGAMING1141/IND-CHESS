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
  Target,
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
import { DAILY_QUEST_DEFINITIONS } from '../chess/quests';
import { WEEKLY_CHALLENGE_DEFINITIONS } from '../chess/weeklyChallenges';
import classicChessHero from '../assets/images/classic_chess_hero_1797848389308.jpg';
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
    weeklyChallenges,
    weeklySummary,
  } = useApp();

  const claimableMissionsCount =
    DAILY_QUEST_DEFINITIONS.filter(
      (q) => dailyQuests.progress[q.id] >= q.target && !dailyQuests.claimed[q.id],
    ).length +
    (questStreakSummary.allClearBonusReady ? 1 : 0) +
    WEEKLY_CHALLENGE_DEFINITIONS.filter(
      (c) => weeklyChallenges.progress[c.id] >= c.target && !weeklyChallenges.claimed[c.id],
    ).length +
    (weeklySummary.bonusReady ? 1 : 0);
  const completedMissionsCount =
    questStreakSummary.completedCount + weeklySummary.completedCount;
  const totalMissionsCount =
    DAILY_QUEST_DEFINITIONS.length + WEEKLY_CHALLENGE_DEFINITIONS.length;

  const todayPuzzle = useMemo(() => getDailyPuzzle(), []);

  const dailyPreview = applyEventMultipliers({ coins: 40, gems: 6, exp: 35 }, activeEvents);
  const activeEventLabels = [
    activeEvents.doubleCoins ? '2x Coins' : '',
    activeEvents.doubleExp ? '2x EXP' : '',
    activeEvents.doubleGems ? '2x Gems' : '',
  ].filter(Boolean);

  const [selectedClock, setSelectedClock] = useState('10+0');
  const [liveGames, setLiveGames] = useState<ChessGameDoc[]>([]);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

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
      meta:
        completedLessons.length === 0
          ? 'Start with board basics & center control'
          : `${completedLessons.length}/${lessons.length} lessons completed`,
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
    <div data-testid="home-page" className="ind-stagger space-y-8">
      {activeEventLabels.length > 0 && (
        <div
          data-testid="home-event-banner"
          className="rounded-xl border border-[#C9971F]/45 bg-[#E4B43B]/12 backdrop-blur-md px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CalendarCheck2 size={16} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
            <div className="text-xs sm:text-sm font-bold text-[#141518] dark:text-[#F4F5F7] truncate">
              {activeEvents.eventTitle || 'Live Bonus Event Active'}
            </div>
          </div>
          <span className="font-mono-num text-xs font-bold text-[#8F6A00] dark:text-[#E5B200]">
            {activeEventLabels.join(' · ')}
          </span>
        </div>
      )}

      {/* HERO HEADER & PRIMARY PLAY HUB */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Primary Arena Controls with Classic Staunton Glass Backdrop (7 cols) */}
        <div className="relative overflow-hidden lg:col-span-7 rounded-2xl border border-[#8C6C2A]/22 dark:border-[#DAB24C]/22 bg-white dark:bg-[#16191D] p-5 sm:p-6">
          {/* Atmospheric Heritage Chessboard Backdrop (graceful fallback if load fails) */}
          {!heroImgFailed && (
            <img
              src={classicChessHero}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="ind-hero-photo absolute inset-0 w-full h-full object-cover object-right opacity-28 dark:opacity-45 pointer-events-none select-none"
            />
          )}
          {/* Measured Contrast Scrim — Keeps every button & label ultra-legible in Light & Dark */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none bg-gradient-to-r from-[#F9F5EC]/95 via-[#F5EFE2]/86 to-[#EFE7D6]/58 dark:from-[#0B1712]/94 dark:via-[#0D1B15]/80 dark:to-[#0B1511]/40"
          />

          <div className="relative z-10 space-y-5">
            <div className="flex items-center gap-3.5">
              <BrandLogo size="lg" />
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight text-[#141A17] dark:text-[#F8F3E6]">
                  IND CHESS
                </h1>
                <p className="text-sm text-[#424E48] dark:text-[#B6C5BD] mt-0.5">
                  Classic club chess, reimagined. Pick a clock and play.
                </p>
              </div>
            </div>

          {/* Time Control Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#49534E] dark:text-[#A9BCB2]">
              <span className="font-semibold">Time control</span>
              <span>Relaxed → Fast</span>
            </div>
            <div
              className="grid grid-cols-6 gap-1.5 p-1.5 rounded-xl bg-[#EAE2D1]/78 dark:bg-[#08100D]/72 backdrop-blur-md border border-[#8C6C2A]/16 dark:border-[#DAB24C]/16"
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
                    className={`min-h-[42px] rounded-lg font-mono-num text-xs sm:text-sm font-bold transition-all duration-200 whitespace-nowrap active:scale-95 ${
                      active
                        ? 'bg-gradient-to-b from-[#ECC860] to-[#D29E26] text-[#11150F] shadow-[0_2px_10px_-2px_rgba(228,180,59,0.5)]'
                        : 'text-[#444F49] dark:text-[#A6B8AF] hover:text-[#121915] dark:hover:text-[#F8F3E6] hover:bg-white/40 dark:hover:bg-white/[0.06]'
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
            className="ind-cta-brass group w-full min-h-[62px] flex items-center justify-between gap-4 px-5 py-3.5 rounded-xl text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#0F140E]/12 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                <Bot size={22} />
              </div>
              <div className="min-w-0">
                <div className="font-display text-lg font-extrabold leading-tight">
                  Play Computer
                </div>
                <div className="text-xs text-[#12150F]/80 mt-0.5 font-semibold truncate">
                  {adaptiveBot.tierLabel} · {selectedClock === '∞' ? 'Unlimited time' : `${selectedClock} clock`}
                </div>
              </div>
            </div>
            <ArrowRight size={20} className="shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
          </button>

          {/* Large Easy-to-Tap Frosted Glass Game Mode Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onQuickStart({ mode: 'online', timeControl: selectedClock })}
              className="ind-glass-interactive group min-h-[58px] flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-white/70 dark:bg-[#0D1A15]/68 backdrop-blur-md border border-[#8C6C2A]/18 dark:border-[#DAB24C]/18 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Swords size={20} className="text-[#8F6A00] dark:text-[#E5BE4D] shrink-0 transition-transform duration-200 group-hover:scale-110" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#141A17] dark:text-[#F6F1E6]">
                    Play Online
                  </div>
                  <div className="text-xs text-[#4C5651] dark:text-[#A4B5AC] truncate">
                    Live 1v1 matchmaking
                  </div>
                </div>
              </div>
              <ChevronRight size={16} className="text-[#7E8882] dark:text-[#90A198] shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>

            <button
              type="button"
              onClick={() => onQuickStart({ mode: 'friend', timeControl: selectedClock })}
              className="ind-glass-interactive group min-h-[58px] flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-white/70 dark:bg-[#0D1A15]/68 backdrop-blur-md border border-[#8C6C2A]/18 dark:border-[#DAB24C]/18 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <UserPlus size={20} className="text-[#1C5E44] dark:text-[#55B388] shrink-0 transition-transform duration-200 group-hover:scale-110" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#141A17] dark:text-[#F6F1E6]">
                    Play a Friend
                  </div>
                  <div className="text-xs text-[#4C5651] dark:text-[#A4B5AC] truncate">
                    Private room or code
                  </div>
                </div>
              </div>
              <ChevronRight size={16} className="text-[#7E8882] dark:text-[#90A198] shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>

            <button
              type="button"
              onClick={() => onQuickStart({ mode: 'custom', timeControl: selectedClock, openCustom: true })}
              className="ind-glass-interactive group min-h-[58px] flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-white/70 dark:bg-[#0D1A15]/68 backdrop-blur-md border border-[#8C6C2A]/18 dark:border-[#DAB24C]/18 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Settings2 size={20} className="text-[#49554F] dark:text-[#B2C2B9] shrink-0 transition-transform duration-200 group-hover:scale-110" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#141A17] dark:text-[#F6F1E6]">
                    Custom Game
                  </div>
                  <div className="text-xs text-[#4C5651] dark:text-[#A4B5AC] truncate">
                    Custom armies &amp; ∞ timer
                  </div>
                </div>
              </div>
              <ChevronRight size={16} className="text-[#7E8882] dark:text-[#90A198] shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>

            <button
              type="button"
              onClick={() => onQuickStart({ mode: 'local', timeControl: selectedClock })}
              className="ind-glass-interactive group min-h-[58px] flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-white/70 dark:bg-[#0D1A15]/68 backdrop-blur-md border border-[#8C6C2A]/18 dark:border-[#DAB24C]/18 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Users size={20} className="text-[#49554F] dark:text-[#B2C2B9] shrink-0 transition-transform duration-200 group-hover:scale-110" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#141A17] dark:text-[#F6F1E6]">
                    Pass &amp; Play
                  </div>
                  <div className="text-xs text-[#4C5651] dark:text-[#A4B5AC] truncate">
                    2 players on one device
                  </div>
                </div>
              </div>
              <ChevronRight size={16} className="text-[#7E8882] dark:text-[#90A198] shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onQuickStart({ mode: 'ai_vs_ai', timeControl: selectedClock })}
            className="ind-glass-interactive w-full min-h-[48px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#EAE2D1]/70 dark:bg-[#08100D]/62 backdrop-blur-md border border-[#8C6C2A]/16 dark:border-[#DAB24C]/16 text-sm font-semibold text-[#18201C] dark:text-[#DDE4DE]"
          >
            <Cpu size={16} className="text-[#4B5851] dark:text-[#9DB0A6]" />
            <span>Watch AI vs AI Exhibition</span>
          </button>
          </div>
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

            <div className="w-full h-2.5 rounded-full bg-[#E3DBC8] dark:bg-[#0D1A15] overflow-hidden border border-[#8C6C2A]/12 dark:border-white/[0.06]">
              <div
                className="ind-progress-bar h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.max(levelInfo.progressPct, 4)}%` }}
              />
            </div>

            <button
              type="button"
              disabled={!dailyClaimAvailable}
              onClick={() => claimDailyReward()}
              className={`w-full min-h-[50px] flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm font-bold transition-all duration-200 ${
                dailyClaimAvailable
                  ? 'ind-glass-interactive border border-[#C9971F]/55 bg-[#E4B43B]/14 hover:bg-[#E4B43B]/22 text-[#151D19] dark:text-[#F8F3E6]'
                  : 'bg-[#EDE6D6]/70 dark:bg-[#101C17]/70 text-[#59645E] dark:text-[#8E9F96] cursor-default'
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
                Quick Access
              </h2>
            </div>

            <div className="divide-y divide-[#EAE8E1] dark:divide-[#21262D]">
              <button
                type="button"
                data-testid="home-leaderboard-card"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('Leaderboard');
                }}
                className="ind-row-glide w-full min-h-[58px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#1C5E44]/[0.05] dark:hover:bg-white/[0.04] text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Trophy size={18} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#F0F1F3]">
                      Leaderboard &amp; Rankings
                    </div>
                    <div className="text-xs text-[#60656E] dark:text-[#969DA9] truncate">
                      Global &amp; win-streak rankings
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="ind-row-arrow text-[#7E8882] dark:text-[#90A198] shrink-0" />
              </button>

              <button
                type="button"
                data-testid="home-daily-puzzle-card"
                onClick={() => {
                  chessSound.playUiClick();
                  openDailyPuzzle();
                }}
                className="ind-row-glide w-full min-h-[58px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#1C5E44]/[0.05] dark:hover:bg-white/[0.04] text-left"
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
                <ChevronRight size={16} className="ind-row-arrow text-[#7E8882] dark:text-[#90A198] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('Puzzles');
                }}
                className="ind-row-glide w-full min-h-[56px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#1C5E44]/[0.05] dark:hover:bg-white/[0.04] text-left"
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
                <ChevronRight size={16} className="ind-row-arrow text-[#7E8882] dark:text-[#90A198] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('Learn');
                }}
                className="ind-row-glide w-full min-h-[56px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#1C5E44]/[0.05] dark:hover:bg-white/[0.04] text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <BookOpen size={18} className="text-[#4E7A45] dark:text-[#78A66C] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#F0F1F3]">
                      Chess Academy
                    </div>
                    <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
                      {completedLessons.length}/{lessons.length} lessons
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="ind-row-arrow text-[#7E8882] dark:text-[#90A198] shrink-0" />
              </button>

              <button
                type="button"
                data-testid="home-missions-link"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('Missions');
                }}
                className="ind-row-glide w-full min-h-[56px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#1C5E44]/[0.05] dark:hover:bg-white/[0.04] text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Target size={18} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#F0F1F3] flex items-center gap-1.5">
                      <span>Missions &amp; Rewards</span>
                      {claimableMissionsCount > 0 && (
                        <>
                          <span aria-hidden="true" className="text-[#8A8F99]">·</span>
                          <span className="text-xs font-semibold text-[#4E7A45] dark:text-[#78A66C]">
                            {claimableMissionsCount} ready
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
                      {completedMissionsCount}/{totalMissionsCount} done · {questStreakSummary.effectiveStreak}d streak
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="ind-row-arrow text-[#7E8882] dark:text-[#90A198] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('Shop');
                }}
                className="ind-row-glide w-full min-h-[56px] flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#1C5E44]/[0.05] dark:hover:bg-white/[0.04] text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <ShoppingBag size={18} className="text-[#8F6A00] dark:text-[#E5B200] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#F0F1F3]">
                      Cosmetic Shop
                    </div>
                    <div className="text-xs text-[#60656E] dark:text-[#969DA9] truncate">
                      Boards, pieces &amp; VFX · {ownedShopItems.length} owned
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="ind-row-arrow text-[#7E8882] dark:text-[#90A198] shrink-0" />
              </button>
            </div>
          </div>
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
                No games yet. Start a match to track history.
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
