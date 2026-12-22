import { Check, Gift, Target, Trophy } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CoinIcon, GemIcon } from '../components/CurrencyIcons';
import { applyEventMultipliers } from '../chess/shop';
import { chessSound } from '../chess/sound';
import { DAILY_QUEST_DEFINITIONS, type DailyQuestId } from '../chess/quests';
import {
  WEEKLY_CHALLENGE_DEFINITIONS,
  type WeeklyChallengeId,
} from '../chess/weeklyChallenges';
import type { GameMode } from '../chess/types';

interface MissionsPageProps {
  onQuickStart: (opts: {
    mode: GameMode;
    timeControl?: string;
    openCustom?: boolean;
    spectateGameId?: string;
  }) => void;
}

export function MissionsPage({ onQuickStart }: MissionsPageProps) {
  const {
    levelInfo,
    dailyClaimAvailable,
    claimDailyReward,
    activeEvents,
    setPage,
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

  const dailyPreview = applyEventMultipliers({ coins: 40, gems: 6, exp: 35 }, activeEvents);

  const readyDailyCount =
    DAILY_QUEST_DEFINITIONS.filter(
      (q) => dailyQuests.progress[q.id] >= q.target && !dailyQuests.claimed[q.id],
    ).length + (questStreakSummary.allClearBonusReady ? 1 : 0);

  const readyWeeklyCount =
    WEEKLY_CHALLENGE_DEFINITIONS.filter(
      (c) => weeklyChallenges.progress[c.id] >= c.target && !weeklyChallenges.claimed[c.id],
    ).length + (weeklySummary.bonusReady ? 1 : 0);

  const totalReady = readyDailyCount + readyWeeklyCount + (dailyClaimAvailable ? 1 : 0);
  const totalCompleted = questStreakSummary.completedCount + weeklySummary.completedCount;
  const totalMissions = DAILY_QUEST_DEFINITIONS.length + WEEKLY_CHALLENGE_DEFINITIONS.length;

  function handleDailyGo(id: DailyQuestId) {
    chessSound.playUiClick();
    if (id === 'play_match') {
      onQuickStart({ mode: 'ai' });
    } else if (id === 'solve_puzzle') {
      openDailyPuzzle();
    } else {
      setPage('Learn');
    }
  }

  function handleWeeklyGo(id: WeeklyChallengeId) {
    chessSound.playUiClick();
    if (id === 'weekly_matches') {
      onQuickStart({ mode: 'ai' });
    } else if (id === 'weekly_puzzles') {
      setPage('Puzzles');
    } else {
      setPage('Learn');
    }
  }

  return (
    <div data-testid="missions-page" className="space-y-6 ind-stagger">
      {/* Frosted Heritage Header & Summary Strip */}
      <section className="rounded-2xl border border-[#DFDDD5] dark:border-[#242930] bg-white dark:bg-[#0D1C16]/90 ind-glass-card ind-spotlight p-5 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
        <div className="min-w-0 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-[#9B7210] dark:text-[#F2CF6C]">
            <Target size={14} />
            <span>Missions &amp; Rewards</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#16181C] dark:text-[#FAF5E8]">
            Quests &amp; Challenges
          </h1>
          <div className="ind-brass-rule w-24" aria-hidden="true" />
          <p className="text-sm text-[#60656E] dark:text-[#B6C2BA]">
            Complete daily quests &amp; weekly challenges to earn coins, gems, and EXP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 shrink-0 font-mono-num">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#A9B5AE]">
              Completed
            </div>
            <div className="text-xl font-bold text-[#16181C] dark:text-[#FAF5E8]">
              {totalCompleted}/{totalMissions}
            </div>
          </div>
          <div className="h-8 w-px bg-[#B79033]/28" aria-hidden="true" />
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#A9B5AE]">
              Quest Streak
            </div>
            <div className="text-xl font-bold text-[#9B7210] dark:text-[#F2CF6C]">
              {questStreakSummary.effectiveStreak}d
            </div>
          </div>
          <div className="h-8 w-px bg-[#B79033]/28" aria-hidden="true" />
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#A9B5AE]">
              Ready
            </div>
            <div
              className={`text-xl font-bold ${
                totalReady > 0
                  ? 'text-[#176849] dark:text-[#4EC290]'
                  : 'text-[#60656E] dark:text-[#A9B5AE]'
              }`}
            >
              {totalReady}
            </div>
          </div>
        </div>
      </section>

      {/* Daily Login Reward Strip */}
      <section className="rounded-2xl border border-[#DFDDD5] dark:border-[#242930] bg-white dark:bg-[#0D1C16]/90 ind-glass-card ind-spotlight p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl border border-[#E4B43B]/35 bg-[#E4B43B]/12 text-[#9B7210] dark:text-[#F2CF6C] flex items-center justify-center shrink-0">
            <Gift size={20} />
          </div>
          <div className="min-w-0">
            <div className="font-display text-base font-semibold text-[#16181C] dark:text-[#FAF5E8]">
              Daily Check-In Bonus · Level {levelInfo.level}
            </div>
            <div className="text-xs text-[#60656E] dark:text-[#B6C2BA] font-mono-num mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <span>{levelInfo.expIntoLevel} / {levelInfo.expForNextLevel} EXP</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-[#9B7210] dark:text-[#F2CF6C] font-semibold">
                <CoinIcon size={12} />+{dailyPreview.coins}
              </span>
              <span className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#38BDF8] font-semibold">
                <GemIcon size={12} />+{dailyPreview.gems}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={!dailyClaimAvailable}
          onClick={() => claimDailyReward()}
          className={`min-h-[42px] px-5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
            dailyClaimAvailable
              ? 'ind-cta-brass cursor-pointer'
              : 'ind-btn-glass opacity-65 cursor-not-allowed'
          }`}
        >
          {dailyClaimAvailable ? 'Claim Daily Reward' : 'Claimed Today'}
        </button>
      </section>

      {/* DAILY QUESTS & STREAK REWARDS */}
      <section
        data-testid="daily-quests-section"
        className="rounded-2xl border border-[#DFDDD5] dark:border-[#242930] bg-white dark:bg-[#0D1C16]/90 ind-glass-card ind-spotlight p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-[#16181C] dark:text-[#FAF5E8]">
              Daily Quests
            </h2>
            <p className="text-xs text-[#60656E] dark:text-[#B6C2BA] mt-0.5">
              Finish all 3 for a streak bonus · {questStreakSummary.effectiveStreak}d active.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="font-mono-num text-xs font-bold text-[#9B7210] dark:text-[#F2CF6C]">
              {questStreakSummary.completedCount}/{DAILY_QUEST_DEFINITIONS.length} done
            </span>
            {questStreakSummary.allClearBonusReady ? (
              <button
                type="button"
                data-testid="claim-all-quests-bonus-btn"
                onClick={() => claimDailyQuestBonus()}
                className="ind-cta-brass min-h-[38px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Gift size={14} />
                <span>Claim Bonus (+{questStreakSummary.bonusReward.coins}c)</span>
              </button>
            ) : questStreakSummary.allClearBonusClaimedToday ? (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#176849]/15 text-[#176849] dark:text-[#4EC290] text-xs font-bold whitespace-nowrap">
                <Check size={13} /> Streak Secured
              </span>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#8E7742]/18 border-t border-[#8E7742]/18 -mx-5 sm:-mx-6 px-0">
          {DAILY_QUEST_DEFINITIONS.map((q) => {
            const count = dailyQuests.progress[q.id];
            const done = count >= q.target;
            const claimed = dailyQuests.claimed[q.id];
            const pct = Math.min(100, Math.round((count / q.target) * 100));
            return (
              <div
                key={q.id}
                data-testid={`quest-card-${q.id}`}
                className="px-5 sm:px-6 py-4 last:pb-0 md:pt-4 md:pb-0 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#FAF5E8]">
                      {q.title}
                    </div>
                    <span className="font-mono-num text-[11px] font-bold text-[#60656E] dark:text-[#A9B5AE] shrink-0">
                      {Math.min(count, q.target)}/{q.target}
                    </span>
                  </div>
                  <p className="text-xs text-[#60656E] dark:text-[#B6C2BA] leading-snug">
                    {q.description}
                  </p>
                  <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden mt-2">
                    <div
                      className="h-full rounded-full ind-progress-bar transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2 font-mono-num text-[11px] font-bold">
                    <span className="inline-flex items-center gap-0.5 text-[#9B7210] dark:text-[#F2CF6C]">
                      <CoinIcon size={12} />+{q.coins}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[#0284C7] dark:text-[#38BDF8]">
                      <GemIcon size={12} />+{q.gems}
                    </span>
                  </div>
                  {claimed ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#176849]/15 text-[#176849] dark:text-[#4EC290] text-[11px] font-bold">
                      <Check size={12} /> Claimed
                    </span>
                  ) : done ? (
                    <button
                      type="button"
                      data-testid={`claim-quest-${q.id}`}
                      onClick={() => claimDailyQuest(q.id)}
                      className="ind-cta-brass min-h-[34px] px-3.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      Claim
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDailyGo(q.id)}
                      className="ind-btn-glass min-h-[34px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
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
        className="rounded-2xl border border-[#DFDDD5] dark:border-[#242930] bg-white dark:bg-[#0D1C16]/90 ind-glass-card ind-spotlight p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-[#16181C] dark:text-[#FAF5E8]">
              Weekly Challenges
            </h2>
            <p className="text-xs text-[#60656E] dark:text-[#B6C2BA] mt-0.5">
              Week {weeklySummary.weekUtc} · Clear all 3 for chest bonus.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="font-mono-num text-xs font-bold text-[#9B7210] dark:text-[#F2CF6C]">
              {weeklySummary.completedCount}/{WEEKLY_CHALLENGE_DEFINITIONS.length} done
            </span>
            {weeklySummary.bonusReady ? (
              <button
                type="button"
                data-testid="claim-weekly-bonus-btn"
                onClick={() => claimWeeklyBonus()}
                className="ind-cta-brass min-h-[38px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Trophy size={14} />
                <span>Claim Chest (+{weeklySummary.bonusReward.coins}c)</span>
              </button>
            ) : weeklySummary.bonusClaimed ? (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#176849]/15 text-[#176849] dark:text-[#4EC290] text-xs font-bold whitespace-nowrap">
                <Check size={13} /> Chest Claimed
              </span>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#8E7742]/18 border-t border-[#8E7742]/18 -mx-5 sm:-mx-6 px-0">
          {WEEKLY_CHALLENGE_DEFINITIONS.map((c) => {
            const count = weeklyChallenges.progress[c.id];
            const done = count >= c.target;
            const claimed = weeklyChallenges.claimed[c.id];
            const pct = Math.min(100, Math.round((count / c.target) * 100));
            return (
              <div
                key={c.id}
                data-testid={`weekly-card-${c.id}`}
                className="px-5 sm:px-6 py-4 last:pb-0 md:pt-4 md:pb-0 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-bold text-[#16181C] dark:text-[#FAF5E8]">
                      {c.title}
                    </div>
                    <span className="font-mono-num text-[11px] font-bold text-[#60656E] dark:text-[#A9B5AE] shrink-0">
                      {Math.min(count, c.target)}/{c.target}
                    </span>
                  </div>
                  <p className="text-xs text-[#60656E] dark:text-[#B6C2BA] leading-snug">
                    {c.description}
                  </p>
                  <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden mt-2">
                    <div
                      className="h-full rounded-full ind-progress-bar transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2 font-mono-num text-[11px] font-bold">
                    <span className="inline-flex items-center gap-0.5 text-[#9B7210] dark:text-[#F2CF6C]">
                      <CoinIcon size={12} />+{c.coins}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[#0284C7] dark:text-[#38BDF8]">
                      <GemIcon size={12} />+{c.gems}
                    </span>
                  </div>
                  {claimed ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#176849]/15 text-[#176849] dark:text-[#4EC290] text-[11px] font-bold">
                      <Check size={12} /> Claimed
                    </span>
                  ) : done ? (
                    <button
                      type="button"
                      data-testid={`claim-weekly-${c.id}`}
                      onClick={() => claimWeeklyChallengeItem(c.id)}
                      className="ind-cta-brass min-h-[34px] px-3.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      Claim
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleWeeklyGo(c.id)}
                      className="ind-btn-glass min-h-[34px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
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
    </div>
  );
}
