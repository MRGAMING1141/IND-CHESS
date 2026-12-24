import { useMemo } from 'react';
import { Award, Crown, Flame, TrendingUp } from 'lucide-react';
import { BOT_PERSONALITIES, type BotPersonalityId } from '../chess/bots';
import {
  buildActivityHeatmap,
  buildRatingTrendSeries,
  computeOpeningWinRates,
  computeTimeControlBreakdown,
  countMasteredBots,
  getBotMasteryLabel,
  getBotMasteryTier,
  type BotMasteryMap,
} from '../chess/playerStats';
import type { LocalGameRecord } from '../chess/types';

export const BOT_MASTERY_KEY = 'indchess_bot_mastery_v1';

export function loadBotMasteryMap(): BotMasteryMap {
  try {
    const raw = localStorage.getItem(BOT_MASTERY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as BotMasteryMap) : {};
  } catch {
    return {};
  }
}

interface PlayerStatsPanelProps {
  localGames: LocalGameRecord[];
  puzzleAttempts: { dateIso: string; solved?: boolean }[];
  currentRating: number;
  playerName?: string;
}

const HEATMAP_LEVEL_CLASSES = [
  'bg-[#E6E4DC] dark:bg-[#14271F]',
  'bg-[#176849]/35 dark:bg-[#1E6A4C]/55',
  'bg-[#176849]/65 dark:bg-[#2F9E6F]/75',
  'bg-[#C9971F]/75 dark:bg-[#DFB247]/75',
  'bg-[#E8B400] dark:bg-[#F2CF6C]',
];

const TIER_STYLES = {
  none: 'text-[#8E93A0]',
  bronze: 'text-amber-700 dark:text-amber-400',
  silver: 'text-slate-600 dark:text-slate-300',
  gold: 'text-[#9E7412] dark:text-[#F2CF6C]',
  crown: 'text-emerald-700 dark:text-emerald-400',
};

export function PlayerStatsPanel({
  localGames,
  puzzleAttempts,
  currentRating,
  playerName,
}: PlayerStatsPanelProps) {
  const openings = useMemo(
    () => computeOpeningWinRates(localGames, playerName, 6),
    [localGames, playerName],
  );
  const timeControls = useMemo(
    () => computeTimeControlBreakdown(localGames, playerName),
    [localGames, playerName],
  );
  const trendPoints = useMemo(
    () => buildRatingTrendSeries(localGames, currentRating, 16),
    [localGames, currentRating],
  );
  const heatmapCells = useMemo(
    () => buildActivityHeatmap(localGames, puzzleAttempts, 84),
    [localGames, puzzleAttempts],
  );
  const botMastery = useMemo(() => loadBotMasteryMap(), []);
  const masteredCount = countMasteredBots(botMastery);

  const activeDaysCount = heatmapCells.filter((c) => c.total > 0).length;

  // Build inline SVG sparkline coordinates
  const svgChart = useMemo(() => {
    const w = 360;
    const h = 92;
    const padX = 12;
    const padY = 12;
    if (trendPoints.length === 1) {
      return {
        w,
        h,
        linePath: `M ${padX} ${h / 2} L ${w - padX} ${h / 2}`,
        areaPath: `M ${padX} ${h / 2} L ${w - padX} ${h / 2} L ${w - padX} ${h - padY} L ${padX} ${h - padY} Z`,
        minR: trendPoints[0].rating,
        maxR: trendPoints[0].rating,
        dots: [{ x: w - padX, y: h / 2, r: trendPoints[0].rating }],
      };
    }
    const vals = trendPoints.map((p) => p.rating);
    const minR = Math.min(...vals);
    const maxR = Math.max(...vals);
    const span = Math.max(10, maxR - minR);
    const dots = trendPoints.map((pt, i) => {
      const x = padX + (i / (trendPoints.length - 1)) * (w - padX * 2);
      const y = padY + (1 - (pt.rating - minR) / span) * (h - padY * 2);
      return { x, y, r: pt.rating };
    });
    const linePath = dots
      .map((d, i) => `${i === 0 ? 'M' : 'L'} ${d.x.toFixed(1)} ${d.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L ${dots[dots.length - 1].x.toFixed(1)} ${h - padY} L ${dots[0].x.toFixed(1)} ${h - padY} Z`;
    return { w, h, linePath, areaPath, minR, maxR, dots };
  }, [trendPoints]);

  return (
    <section
      data-testid="player-stats-panel"
      className="space-y-6"
    >
      {/* Row 1: Rating Trend + Opening Win Rates */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[#141518] dark:text-[#FAF5E8] inline-flex items-center gap-2">
              <TrendingUp size={17} className="text-[#9E7412] dark:text-[#F2CF6C]" />
              Rating Trend
            </h2>
            <span className="font-mono-num text-xs text-[#52555E] dark:text-[#A9B8B0]">
              {svgChart.minR} – {svgChart.maxR} ELO
            </span>
          </div>
          <svg
            viewBox={`0 0 ${svgChart.w} ${svgChart.h}`}
            className="w-full h-28 overflow-visible"
            role="img"
            aria-label={`Rating trend from ${svgChart.minR} to ${svgChart.maxR} ELO`}
          >
            <defs>
              <linearGradient id="indRatingFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#DFB247" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#DFB247" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d={svgChart.areaPath} fill="url(#indRatingFill)" />
            <path
              d={svgChart.linePath}
              fill="none"
              stroke="#DFB247"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {svgChart.dots.map((d, i) =>
              i === svgChart.dots.length - 1 ? (
                <circle
                  key={i}
                  cx={d.x}
                  cy={d.y}
                  r="4"
                  fill="#F2CF6C"
                  stroke="#0B1B15"
                  strokeWidth="1.5"
                />
              ) : null,
            )}
          </svg>
          <p className="text-xs text-[#52555E] dark:text-[#98A69E] font-mono-num">
            {trendPoints.length > 1
              ? `Tracked across last ${trendPoints.length - 1} completed games`
              : 'Finish rated or local matches to plot your rating curve.'}
          </p>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[#141518] dark:text-[#FAF5E8]">
              Opening Win Rates
            </h2>
            <span className="font-mono-num text-xs text-[#52555E] dark:text-[#A9B8B0]">
              {openings.length} tracked
            </span>
          </div>
          {openings.length === 0 ? (
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] py-6">
              Play a few matches to see your highest-scoring ECO openings.
            </p>
          ) : (
            <div className="space-y-2.5">
              {openings.map((op) => (
                <div key={`${op.eco}-${op.openingName}`} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-[#141518] dark:text-[#FAF5E8]">
                      <span className="font-mono-num text-[#9E7412] dark:text-[#F2CF6C] mr-1.5">
                        {op.eco}
                      </span>
                      {op.openingName}
                    </span>
                    <span className="font-mono-num text-[#52555E] dark:text-[#A9B8B0] shrink-0">
                      {op.winRatePct}% · {op.wins}-{op.draws}-{op.losses}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#ECECE8] dark:bg-[#14271F] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#176849] to-[#DFB247]"
                      style={{ width: `${Math.max(4, op.winRatePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 2: 84-Day Activity & Puzzle Heatmap */}
      <div className="rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame size={16} className="text-[#DFB247]" />
            <h2 className="font-display text-lg font-semibold text-[#141518] dark:text-[#FAF5E8]">
              12-Week Activity &amp; Puzzle Heatmap
            </h2>
          </div>
          <span className="font-mono-num text-xs text-[#52555E] dark:text-[#A9B8B0]">
            {activeDaysCount} active days · last 84 days
          </span>
        </div>

        <div className="overflow-x-auto pb-1">
          <div
            data-testid="activity-heatmap-grid"
            className="grid grid-flow-col grid-rows-7 gap-1 min-w-[300px] w-fit"
            aria-label="84-day chess and puzzle activity heatmap"
          >
            {heatmapCells.map((cell) => (
              <div
                key={cell.dateKey}
                title={`${cell.dateKey}: ${cell.gamesCount} games, ${cell.puzzlesCount} puzzles`}
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-[3px] ${HEATMAP_LEVEL_CLASSES[cell.level]}`}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#52555E] dark:text-[#98A69E]">
          <span>Less</span>
          {HEATMAP_LEVEL_CLASSES.map((cls, i) => (
            <span key={i} className={`w-3 h-3 rounded-[2px] ${cls}`} aria-hidden="true" />
          ))}
          <span>More</span>
        </div>
      </div>

      {/* Row 3: Time-Control Breakdown + Bot Ladder Mastery Crowns */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card p-5 space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#141518] dark:text-[#FAF5E8]">
            Time-Control Breakdown
          </h2>
          {timeControls.length === 0 ? (
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] py-4">
              Complete Bullet, Blitz, Rapid, or Bot games to break down your stats.
            </p>
          ) : (
            <div className="divide-y divide-[#ECECE8] dark:divide-[#1F3F32]">
              {timeControls.map((row) => (
                <div key={row.category} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-[#141518] dark:text-[#FAF5E8]">
                      {row.category}
                    </div>
                    <div className="font-mono-num text-[#52555E] dark:text-[#98A69E]">
                      {row.wins}W · {row.draws}D · {row.losses}L
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="font-bold text-[#176849] dark:text-[#4EC290]">
                      {row.winRatePct}%
                    </div>
                    <div className="text-[11px] text-[#52555E] dark:text-[#98A69E]">
                      {row.netRatingDelta >= 0 ? `+${row.netRatingDelta}` : row.netRatingDelta} ELO
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[#141518] dark:text-[#FAF5E8] inline-flex items-center gap-2">
              <Crown size={17} className="text-[#DFB247]" />
              Bot Ladder Mastery
            </h2>
            <span className="font-mono-num text-xs text-[#52555E] dark:text-[#A9B8B0]">
              {masteredCount}/{BOT_PERSONALITIES.length} defeated
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {BOT_PERSONALITIES.map((bot) => {
              const entry = botMastery[bot.id as BotPersonalityId];
              const tier = getBotMasteryTier(entry);
              const label = getBotMasteryLabel(tier);
              return (
                <div
                  key={bot.id}
                  data-testid={`bot-mastery-${bot.id}`}
                  className="rounded-xl border border-[#E5E5E2] dark:border-[#1F3F32] bg-[#FAF8F2] dark:bg-[#0A1712]/80 px-3 py-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[#141518] dark:text-[#FAF5E8] truncate">
                      {bot.name}
                    </span>
                    {tier === 'crown' ? (
                      <Crown size={14} className={TIER_STYLES.crown} />
                    ) : (
                      <Award size={14} className={TIER_STYLES[tier]} />
                    )}
                  </div>
                  <div className="text-[11px] font-mono-num text-[#52555E] dark:text-[#98A69E]">
                    {bot.elo} ELO · {label}
                  </div>
                  <div className="text-[10px] font-mono-num text-[#6E737D] dark:text-[#7E968A]">
                    {entry ? `${entry.wins}W-${entry.draws}D-${entry.losses}L` : '0 wins yet'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
