import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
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

function updateSpotlightCoords(e: PointerEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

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

  const showcaseRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const handleShowcaseMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    const el = showcaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / Math.max(rect.width, 1);
    const y = (e.clientY - rect.top) / Math.max(rect.height, 1);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const rx = (0.5 - y) * 4.5;
      const ry = (x - 0.5) * 4.5;
      el.style.transform = `perspective(1100px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    });
  }, []);

  const handleShowcaseLeave = useCallback(() => {
    const el = showcaseRef.current;
    if (!el) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    el.style.transform = 'perspective(1100px) rotateX(0deg) rotateY(0deg)';
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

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

  const selectedClockIdx = Math.max(
    0,
    HOME_CLOCKS.findIndex((c) => c.id === selectedClock),
  );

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

  const bentoLinks = [
    {
      id: 'leaderboard',
      testId: 'home-leaderboard-card',
      title: 'Rankings',
      meta: 'Global & streak',
      accent: 'text-[#9A7110] dark:text-[#ECC65E]',
      icon: Trophy,
      onClick: () => {
        chessSound.playUiClick();
        setPage('Leaderboard');
      },
    },
    {
      id: 'puzzles',
      testId: 'home-puzzles-card',
      title: 'Puzzles',
      meta: `${puzzleProgress.solvedIds.length}/${puzzles.length} solved`,
      accent: 'text-[#9A7110] dark:text-[#ECC65E]',
      icon: Puzzle,
      onClick: () => {
        chessSound.playUiClick();
        setPage('Puzzles');
      },
    },
    {
      id: 'learn',
      testId: 'home-learn-card',
      title: 'Academy',
      meta: `${completedLessons.length}/${lessons.length} lessons`,
      accent: 'text-[#1A6246] dark:text-[#57C091]',
      icon: BookOpen,
      onClick: () => {
        chessSound.playUiClick();
        setPage('Learn');
      },
    },
    {
      id: 'missions',
      testId: 'home-missions-link',
      title: 'Missions',
      meta:
        claimableMissionsCount > 0
          ? `${claimableMissionsCount} ready to claim`
          : `${completedMissionsCount}/${totalMissionsCount} done`,
      accent:
        claimableMissionsCount > 0
          ? 'text-[#1A6246] dark:text-[#57C091]'
          : 'text-[#9A7110] dark:text-[#ECC65E]',
      icon: Target,
      onClick: () => {
        chessSound.playUiClick();
        setPage('Missions');
      },
    },
    {
      id: 'shop',
      testId: 'home-shop-card',
      title: 'Shop',
      meta: `${ownedShopItems.length} owned`,
      accent: 'text-[#9A7110] dark:text-[#ECC65E]',
      icon: ShoppingBag,
      onClick: () => {
        chessSound.playUiClick();
        setPage('Shop');
      },
    },
  ];

  return (
    <div data-testid="home-page" className="ind-stagger space-y-6 lg:space-y-8">
      {activeEventLabels.length > 0 && (
        <div
          data-testid="home-event-banner"
          className="ind-glass-card rounded-2xl border border-[#C9971F]/45 px-5 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CalendarCheck2 size={16} className="text-[#8F6A00] dark:text-[#F0CB65] shrink-0" />
            <div className="text-xs sm:text-sm font-bold text-[#141A17] dark:text-[#F7F1E2] truncate">
              {activeEvents.eventTitle || 'Live Bonus Event Active'}
            </div>
          </div>
          <span className="font-mono-num text-xs font-bold text-[#8F6A00] dark:text-[#F0CB65]">
            {activeEventLabels.join(' · ')}
          </span>
        </div>
      )}

      {/* ACT 1: FLAGSHIP SPLIT GLASS STAGE (Editorial Command Deck + Unobstructed Museum Showcase) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Editorial Command Deck (6 cols) */}
        <div
          onPointerMove={updateSpotlightCoords}
          className="ind-glass-card ind-spotlight lg:col-span-6 rounded-3xl border p-6 sm:p-8 flex flex-col justify-between gap-6"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-7 h-px bg-[#B88718] dark:bg-[#E8BA46]" aria-hidden="true" />
              <span className="text-xs font-semibold tracking-[0.14em] uppercase text-[#8A6612] dark:text-[#E8C05A]">
                Classic Chess Club
              </span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight leading-[1.04] text-[#121A16] dark:text-[#F8F3E6]">
              IND <span className="italic font-semibold text-[#A07410] dark:text-[#ECC65E]">Chess</span>
            </h1>

            <p className="text-sm sm:text-[15px] text-[#425049] dark:text-[#B4C6BC] max-w-md leading-relaxed">
              Hand-crafted boards, adaptive computer play, daily tactics, and real-time 1v1 matches.
            </p>
          </div>

          <div className="space-y-4">
            {/* Time Control Segmented Track with Sliding Brass Thumb */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#4C5A53] dark:text-[#A6B9AF]">
                <span className="font-semibold">Time control</span>
                <span>Relaxed → Fast</span>
              </div>
              <div
                className="relative grid grid-cols-6 p-1 rounded-xl bg-[#E8DFCC]/80 dark:bg-[#07130E]/72 backdrop-blur-md border border-[#8C6C2A]/18 dark:border-[#E4B43B]/20"
                role="radiogroup"
                aria-label="Quick time control"
              >
                <span
                  aria-hidden="true"
                  className="ind-sliding-thumb absolute top-1 bottom-1 left-1 rounded-lg pointer-events-none"
                  style={{
                    width: `calc((100% - 0.5rem) / ${HOME_CLOCKS.length})`,
                    transform: `translateX(${selectedClockIdx * 100}%)`,
                  }}
                />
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
                      className={`relative z-10 min-h-[42px] rounded-lg font-mono-num text-xs sm:text-sm font-bold transition-colors duration-200 whitespace-nowrap ${
                        active
                          ? 'text-[#11160F]'
                          : 'text-[#424E48] dark:text-[#A7BBB1] hover:text-[#121915] dark:hover:text-[#FAF5E8]'
                      }`}
                    >
                      {tc.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dominant Antique Brass CTA */}
            <button
              type="button"
              data-start="true"
              onClick={() => onQuickStart({ mode: 'ai', timeControl: selectedClock })}
              className="ind-cta-brass group w-full min-h-[64px] flex items-center justify-between gap-4 px-5 py-3.5 rounded-2xl text-left"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#0F140E]/12 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                  <Bot size={22} />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-xl font-bold leading-tight tracking-tight">
                    Play Computer
                  </div>
                  <div className="text-xs text-[#101610]/80 mt-0.5 font-semibold truncate">
                    {adaptiveBot.tierLabel} · {selectedClock === '∞' ? 'Unlimited time' : `${selectedClock} clock`}
                  </div>
                </div>
              </div>
              <ArrowRight size={20} className="shrink-0 transition-transform duration-200 group-hover:translate-x-1.5" />
            </button>

            {/* Secondary Mode Controls (2×2 Glass Grid) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                {
                  label: 'Play Online',
                  sub: 'Live 1v1 matchmaking',
                  icon: Swords,
                  tint: 'text-[#9A7110] dark:text-[#ECC65E]',
                  onClick: () => onQuickStart({ mode: 'online', timeControl: selectedClock }),
                },
                {
                  label: 'Play a Friend',
                  sub: 'Private room or code',
                  icon: UserPlus,
                  tint: 'text-[#186044] dark:text-[#55BE8E]',
                  onClick: () => onQuickStart({ mode: 'friend', timeControl: selectedClock }),
                },
                {
                  label: 'Custom Game',
                  sub: 'Custom setups',
                  icon: Settings2,
                  tint: 'text-[#44524B] dark:text-[#B4C6BC]',
                  onClick: () => onQuickStart({ mode: 'custom', timeControl: selectedClock, openCustom: true }),
                },
                {
                  label: 'Pass & Play',
                  sub: '2 players on one device',
                  icon: Users,
                  tint: 'text-[#44524B] dark:text-[#B4C6BC]',
                  onClick: () => onQuickStart({ mode: 'local', timeControl: selectedClock }),
                },
              ].map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.label}
                    type="button"
                    onPointerMove={updateSpotlightCoords}
                    onClick={m.onClick}
                    className="ind-glass-interactive ind-spotlight group min-h-[56px] flex items-center justify-between gap-2.5 px-3.5 py-3 rounded-xl bg-white/65 dark:bg-[#0B1914]/65 backdrop-blur-md border border-[#8C6C2A]/18 dark:border-[#E4B43B]/20 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon size={18} className={`${m.tint} shrink-0 transition-transform duration-200 group-hover:scale-110`} />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#141A17] dark:text-[#F6F1E6] leading-tight">
                          {m.label}
                        </div>
                        <div className="text-xs text-[#4C5852] dark:text-[#A4B8AD] truncate mt-0.5">
                          {m.sub}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-[#7E8882] dark:text-[#92A69B] shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onQuickStart({ mode: 'ai_vs_ai', timeControl: selectedClock })}
              className="w-full min-h-[42px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-transparent hover:bg-[#17573F]/[0.06] dark:hover:bg-white/[0.05] text-xs font-semibold text-[#3B4842] dark:text-[#B4C6BC] transition-colors"
            >
              <Cpu size={15} />
              <span>Watch AI vs AI Exhibition</span>
            </button>
          </div>
        </div>

        {/* Right: Unobstructed Museum-Framed Staunton Showcase with 3D Parallax + Glass Club Dock (6 cols) */}
        <div
          ref={showcaseRef}
          onPointerMove={handleShowcaseMove}
          onPointerLeave={handleShowcaseLeave}
          className="ind-spotlight lg:col-span-6 relative min-h-[380px] lg:min-h-full rounded-3xl overflow-hidden border border-[#8C6C2A]/28 dark:border-[#E6BA48]/28 shadow-[0_28px_64px_-22px_rgba(0,0,0,0.68)] bg-[#0A1813] transition-transform duration-200 ease-out"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {!heroImgFailed && (
            <img
              src={classicChessHero}
              alt="Hand-carved Staunton ebony and boxwood chess pieces on a walnut board over deep emerald felt"
              fetchPriority="high"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="ind-hero-photo absolute inset-0 w-full h-full object-cover object-[78%_52%]"
            />
          )}

          {/* Subtle vignette for luxury gallery lighting + guaranteed text legibility in lower dock */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#06100C]/92 via-[#081510]/26 to-[#081510]/18"
          />

          {/* Top Quiet Glass Club Label */}
          <div className="absolute top-5 left-5 right-5 z-10 flex items-center justify-between gap-3 pointer-events-none">
            <span className="text-xs font-medium tracking-[0.1em] text-[#F4E7C1]/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]">
              Season {Math.max(1, Math.floor(levelInfo.level / 10) + 1)} · Heritage Board
            </span>
            <span className="font-mono-num text-xs font-semibold text-[#F0CB65] drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]">
              {levelInfo.expIntoLevel}/{levelInfo.expForNextLevel} EXP
            </span>
          </div>

          {/* Bottom Floating Frosted Glass Club Dock */}
          <div className="absolute inset-x-4 bottom-4 sm:inset-x-5 sm:bottom-5 z-10 rounded-2xl border border-[#F0CB65]/28 bg-[#0B1C16]/76 backdrop-blur-xl p-4 sm:p-5 space-y-3.5 shadow-[inset_0_1px_0_rgba(255,248,220,0.18),0_14px_34px_-12px_rgba(0,0,0,0.65)]">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5">
              <div>
                <div className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[#E8C568]/90">
                  Club Progression
                </div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-[#FAF5E8] leading-tight">
                  Level {levelInfo.level}
                </div>
              </div>
              <button
                type="button"
                data-testid="home-daily-puzzle-card"
                onClick={() => {
                  chessSound.playUiClick();
                  openDailyPuzzle();
                }}
                className="group flex flex-col items-start sm:items-end gap-0.5 text-left sm:text-right shrink-0"
              >
                <span className="text-[11px] font-semibold text-[#F0CB65] inline-flex items-center gap-1 group-hover:underline">
                  <CalendarCheck2 size={12} />
                  <span>{dailyPuzzleStatus.completedToday ? 'Daily Solved' : 'Daily Puzzle'}</span>
                </span>
                <span className="font-mono-num text-xs font-semibold text-[#EAF2EC]/90 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  {dailyPuzzleStatus.completedToday ? (
                    <span>{dailyPuzzleStatus.effectiveStreak}d streak</span>
                  ) : (
                    <>
                      <span>{todayPuzzle.rating}</span>
                      <span className="inline-flex items-center gap-0.5 text-[#F2CF6C]">
                        <CoinIcon size={11} />+{dailyPuzzleStatus.nextBonus.coins}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[#7DD3FC]">
                        <GemIcon size={11} />+{dailyPuzzleStatus.nextBonus.gems}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[#6EE7B7]">
                        <ExpIcon size={11} />+{dailyPuzzleStatus.nextBonus.exp}
                      </span>
                    </>
                  )}
                </span>
              </button>
            </div>

            {/* Shimmering Emerald-to-Brass Progress Track */}
            <div className="w-full h-2 rounded-full bg-white/12 overflow-hidden">
              <div
                className="ind-progress-bar h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.max(levelInfo.progressPct, 5)}%` }}
              />
            </div>

            {/* Daily Reward Action Bar */}
            <button
              type="button"
              disabled={!dailyClaimAvailable}
              onClick={() => claimDailyReward()}
              className={`w-full min-h-[46px] flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all duration-200 ${
                dailyClaimAvailable
                  ? 'border border-[#F0CB65]/55 bg-[#E4B43B]/20 hover:bg-[#E4B43B]/32 text-[#FDF8EA] shadow-[inset_0_1px_0_rgba(255,248,218,0.22)] active:scale-[0.99]'
                  : 'bg-white/[0.06] text-[#B8C7BE] cursor-default'
              }`}
            >
              <span className="flex items-center gap-2">
                <Gift size={16} className={dailyClaimAvailable ? 'text-[#F2CF6C]' : 'text-[#9BB0A5]'} />
                <span>{dailyClaimAvailable ? 'Claim Daily Reward' : 'Daily Reward Claimed'}</span>
              </span>
              <span className="font-mono-num text-xs font-semibold inline-flex items-center gap-1.5">
                {dailyClaimAvailable ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-[#F4D378]">
                      <CoinIcon size={13} /> +{dailyPreview.coins}
                    </span>
                    <span className="opacity-50">·</span>
                    <span className="inline-flex items-center gap-1 text-[#7DD3FC]">
                      <GemIcon size={13} /> +{dailyPreview.gems}
                    </span>
                  </>
                ) : (
                  'Come back tomorrow'
                )}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* ACT 2: AIRY 5-TILE FROSTED GLASS BENTO STRIP */}
      <section aria-label="Quick Access" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {bentoLinks.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={item.testId}
              onPointerMove={updateSpotlightCoords}
              onClick={item.onClick}
              className="ind-glass-card ind-glass-interactive ind-spotlight group rounded-2xl border p-4 sm:p-5 text-left flex flex-col justify-between gap-4 min-h-[112px]"
            >
              <div className="flex items-center justify-between gap-2">
                <Icon size={20} className={`${item.accent} shrink-0 transition-transform duration-200 group-hover:scale-110`} />
                <ChevronRight size={15} className="text-[#7B8680] dark:text-[#91A59A] transition-transform duration-200 group-hover:translate-x-1" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-base sm:text-lg font-bold text-[#141C18] dark:text-[#F6F1E4] leading-tight">
                  {item.title}
                </div>
                <div className="font-mono-num text-xs text-[#4C5852] dark:text-[#A4B8AD] mt-1 truncate">
                  {item.meta}
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* ACT 3: SPLIT GLASS PANEL — BEGINNER ROADMAP & RECENT GAMES */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Step-by-Step Beginner Track */}
        <div
          onPointerMove={updateSpotlightCoords}
          className="ind-glass-card ind-spotlight lg:col-span-7 rounded-3xl border p-6 sm:p-7 space-y-4"
        >
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-2xl font-bold text-[#141A17] dark:text-[#F8F3E6]">
                Beginner Roadmap
              </h2>
              <span className="font-mono-num text-xs font-semibold text-[#8A6612] dark:text-[#ECC65E]">
                {roadmap.filter((r) => r.done).length}/{roadmap.length} done
              </span>
            </div>
            <div className="ind-brass-rule" aria-hidden="true" />
          </div>

          <ol className="divide-y divide-[#8C6C2A]/14 dark:divide-[#E4B43B]/12">
            {roadmap.map((step) => (
              <li
                key={step.num}
                className="ind-row-glide py-3.5 flex items-center justify-between gap-4 rounded-lg px-1"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <span
                    className={`mt-0.5 w-7 h-7 rounded-full font-mono-num text-xs font-bold flex items-center justify-center shrink-0 border ${
                      step.done
                        ? 'bg-[#268961]/18 border-[#268961]/45 text-[#1B6A49] dark:text-[#65CA9B]'
                        : 'bg-[#E4B43B]/12 border-[#C9971F]/35 text-[#8A6612] dark:text-[#ECC65E]'
                    }`}
                  >
                    {step.done ? <Check size={13} /> : step.num}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#141A17] dark:text-[#F6F1E4]">
                      {step.title}
                    </div>
                    <div className="text-xs text-[#4C5852] dark:text-[#A4B8AD] mt-0.5">
                      {step.meta}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={step.onClick}
                  className="min-h-[38px] px-4 py-2 rounded-xl bg-[#EAE2D1]/85 dark:bg-white/[0.08] hover:bg-[#E4B43B] hover:text-[#11150F] border border-[#8C6C2A]/18 dark:border-[#E4B43B]/20 text-xs font-bold text-[#151D19] dark:text-[#F4EFE0] transition-all duration-200 whitespace-nowrap shrink-0"
                >
                  {step.cta}
                </button>
              </li>
            ))}
          </ol>
        </div>

        {/* Right: Recent Games + Live Boards */}
        <div
          onPointerMove={updateSpotlightCoords}
          className="ind-glass-card ind-spotlight lg:col-span-5 rounded-3xl border p-6 sm:p-7 space-y-5"
        >
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-2xl font-bold text-[#141A17] dark:text-[#F8F3E6]">
                Recent Games
              </h2>
              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setPage('History');
                }}
                className="text-xs font-semibold text-[#8A6612] dark:text-[#ECC65E] hover:underline"
              >
                View all
              </button>
            </div>
            <div className="ind-brass-rule" aria-hidden="true" />
          </div>

          {localGames.length === 0 ? (
            <p className="text-sm text-[#4C5852] dark:text-[#A4B8AD] leading-relaxed py-2">
              No games yet. Start a match above to build your club record and replay your best tactics.
            </p>
          ) : (
            <ul className="divide-y divide-[#8C6C2A]/14 dark:divide-[#E4B43B]/12">
              {localGames.slice(0, 4).map((g) => (
                <li key={g.id} className="ind-row-glide py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate text-[#141A17] dark:text-[#F6F1E4]">
                      {g.whiteName} vs {g.blackName}
                    </div>
                    <div className="text-xs text-[#4C5852] dark:text-[#A4B8AD] font-mono-num">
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
                      className="min-h-[34px] px-3 rounded-lg bg-[#EAE2D1]/85 dark:bg-white/[0.08] hover:bg-[#E4B43B] hover:text-[#11150F] text-xs font-semibold text-[#151D19] dark:text-[#F4EFE0] transition-colors shrink-0"
                    >
                      Analyze
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {liveGames.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-[#8C6C2A]/16 dark:border-[#E4B43B]/14">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-[#141A17] dark:text-[#F8F3E6]">
                  Live Boards
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    chessSound.playUiClick();
                    setPage('Leaderboard');
                  }}
                  className="text-xs font-semibold text-[#8A6612] dark:text-[#ECC65E] hover:underline"
                >
                  Rankings
                </button>
              </div>
              <ul className="divide-y divide-[#8C6C2A]/14 dark:divide-[#E4B43B]/12">
                {liveGames.slice(0, 3).map((g) => (
                  <li key={g.id} className="ind-row-glide py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold truncate text-[#141A17] dark:text-[#F6F1E4]">
                        {g.whiteName} vs {g.blackName}
                      </div>
                      <div className="font-mono-num text-[#4C5852] dark:text-[#A4B8AD]">
                        {g.timeControl} · {g.moveCount} moves
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onQuickStart({ mode: 'online', spectateGameId: g.id })}
                      className="min-h-[32px] px-3 rounded-lg bg-[#EAE2D1]/85 dark:bg-white/[0.08] hover:bg-[#E4B43B] hover:text-[#11150F] text-xs font-semibold text-[#151D19] dark:text-[#F4EFE0] transition-colors shrink-0"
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
