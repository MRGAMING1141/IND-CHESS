import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  Flame,
  History,
  Megaphone,
  Puzzle,
  Settings2,
  Swords,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getDailyPuzzle } from '../chess/puzzles';
import { fetchLivePublicGames } from '../lib/multiplayerService';
import { fetchPublishedAnnouncements } from '../lib/socialService';
import { calculateWinRate } from '../chess/elo';
import { DEFAULT_STARTING_ELO } from '../chess/validation';
import { VerifiedBadge } from '../components/VerifiedBadge';
import type { AnnouncementDoc, ChessGameDoc, GameMode } from '../chess/types';

interface HomePageProps {
  onQuickStart: (opts: {
    mode: GameMode;
    timeControl?: string;
    openCustom?: boolean;
    spectateGameId?: string;
  }) => void;
}

const DEFAULT_ANNOUNCEMENTS: AnnouncementDoc[] = [
  {
    id: 'welcome-v2',
    title: 'IND Chess Live Arena',
    body: 'Sign in with Google for rated online matches, friends, challenges, and ELO leaderboards.',
    category: 'Release',
    published: true,
    authorUid: 'system',
    createdAt: null,
    updatedAt: null,
  },
];

export function HomePage({ onQuickStart }: HomePageProps) {
  const {
    profile,
    localGames,
    puzzleProgress,
    completedLessons,
    setPage,
    handleGoogleLogin,
    openGameInAnalysis,
  } = useApp();

  const [liveGames, setLiveGames] = useState<ChessGameDoc[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>(DEFAULT_ANNOUNCEMENTS);

  const dailyPuzzle = getDailyPuzzle();
  const dailySolved = puzzleProgress.solvedIds.includes(dailyPuzzle.id);

  useEffect(() => {
    let active = true;
    void fetchLivePublicGames().then((games) => {
      if (active) setLiveGames(games);
    });
    void fetchPublishedAnnouncements().then((items) => {
      if (active && items.length > 0) setAnnouncements(items);
    });
    return () => {
      active = false;
    };
  }, []);

  const rating = profile ? profile.rating : DEFAULT_STARTING_ELO;
  const gamesPlayed = profile ? profile.gamesPlayed : localGames.length;
  const winRate = profile
    ? calculateWinRate(profile.wins, profile.losses, profile.draws)
    : calculateWinRate(
        localGames.filter((g) => g.result === '1-0').length,
        localGames.filter((g) => g.result === '0-1').length,
        localGames.filter((g) => g.result === '1/2-1/2').length,
      );
  const puzzleRating = profile ? profile.puzzleRating : puzzleProgress.rating;
  const puzzleStreak = profile ? profile.puzzleStreak : puzzleProgress.streak;

  const challenges = [
    {
      id: 'ch-daily-puzzle',
      label: 'Solve daily puzzle',
      done: dailySolved,
      actionLabel: 'Solve',
      onClick: () => setPage('Puzzles'),
    },
    {
      id: 'ch-play-match',
      label: 'Play a match',
      done: gamesPlayed > 0,
      actionLabel: 'Play',
      onClick: () => onQuickStart({ mode: 'ai', timeControl: '10+0' }),
    },
    {
      id: 'ch-lesson',
      label: 'Complete a lesson',
      done: completedLessons.length > 0,
      actionLabel: 'Learn',
      onClick: () => setPage('Learn'),
    },
  ];

  const completedChallengeCount = challenges.filter((c) => c.done).length;

  return (
    <div className="space-y-6">
      {/* Action-First Play Hub */}
      <section className="rounded-2xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Instant Play Mode Buttons */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#1F5E3B] dark:text-[#B8E08A]">
                  {profile ? (
                    <>
                      <span>{profile.displayName}</span>
                      {profile.verified && <VerifiedBadge size={14} />}
                      <span className="font-mono-num text-[#55635B] dark:text-[#9AA89F]">
                        · @{profile.username}
                      </span>
                    </>
                  ) : (
                    <span>Free Online Chess</span>
                  )}
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#141D18] dark:text-[#F2F4EE] mt-0.5">
                  Play Chess Now
                </h1>
              </div>

              {!profile && (
                <button
                  type="button"
                  onClick={() => void handleGoogleLogin()}
                  className="px-3.5 py-2 rounded-lg border border-[#1F5E3B] dark:border-[#B8E08A] text-[#1F5E3B] dark:text-[#B8E08A] text-xs font-semibold hover:bg-[#EFF4EE] dark:hover:bg-[#1E2B23] whitespace-nowrap shrink-0"
                >
                  Continue with Google
                </button>
              )}
            </div>

            {/* Simple, Fast, Functional Play Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={() => onQuickStart({ mode: 'ai', timeControl: '10+0' })}
                className="flex flex-col items-start gap-2 p-3.5 rounded-xl bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] hover:opacity-90 transition-opacity text-left"
              >
                <Bot size={19} />
                <div>
                  <div className="text-sm font-semibold leading-tight">Play Computer</div>
                  <div className="text-[11px] opacity-80 mt-0.5">6 engine levels</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onQuickStart({ mode: 'online', timeControl: '5+0' })}
                className="flex flex-col items-start gap-2 p-3.5 rounded-xl border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A] transition-colors text-left"
              >
                <Swords size={19} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
                <div>
                  <div className="text-sm font-semibold leading-tight">Play Online</div>
                  <div className="text-[11px] text-[#55635B] dark:text-[#9AA89F] mt-0.5">Live 1v1 match</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onQuickStart({ mode: 'friend', timeControl: '10+0' })}
                className="flex flex-col items-start gap-2 p-3.5 rounded-xl border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A] transition-colors text-left"
              >
                <UserPlus size={19} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
                <div>
                  <div className="text-sm font-semibold leading-tight">Play Friend</div>
                  <div className="text-[11px] text-[#55635B] dark:text-[#9AA89F] mt-0.5">Room code</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onQuickStart({ mode: 'local', timeControl: '10+0' })}
                className="flex flex-col items-start gap-2 p-3.5 rounded-xl border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A] transition-colors text-left"
              >
                <Users size={19} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
                <div>
                  <div className="text-sm font-semibold leading-tight">2 Players</div>
                  <div className="text-[11px] text-[#55635B] dark:text-[#9AA89F] mt-0.5">Same device</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onQuickStart({ mode: 'custom', openCustom: true })}
                className="flex flex-col items-start gap-2 p-3.5 rounded-xl border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A] transition-colors text-left"
              >
                <Settings2 size={19} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
                <div>
                  <div className="text-sm font-semibold leading-tight">Custom Game</div>
                  <div className="text-[11px] text-[#55635B] dark:text-[#9AA89F] mt-0.5">Pieces & clock</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onQuickStart({ mode: 'ai_vs_ai', timeControl: '5+0' })}
                className="flex flex-col items-start gap-2 p-3.5 rounded-xl border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A] transition-colors text-left"
              >
                <Cpu size={19} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
                <div>
                  <div className="text-sm font-semibold leading-tight">AI vs AI</div>
                  <div className="text-[11px] text-[#55635B] dark:text-[#9AA89F] mt-0.5">Watch engines</div>
                </div>
              </button>
            </div>
          </div>

          {/* Right: 1-Click Quick Time Controls */}
          <div className="lg:col-span-5">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-[#55635B] dark:text-[#9AA89F]">
                Quick Pairing
              </span>
              <button
                type="button"
                onClick={() => setPage('Play')}
                className="text-xs font-semibold text-[#1F5E3B] dark:text-[#B8E08A] hover:underline"
              >
                All options
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { tc: '1+0', name: 'Bullet', mode: 'online' as GameMode },
                { tc: '3+0', name: 'Blitz', mode: 'online' as GameMode },
                { tc: '5+0', name: 'Blitz', mode: 'online' as GameMode },
                { tc: '10+0', name: 'Rapid', mode: 'online' as GameMode },
                { tc: '15+10', name: 'Rapid', mode: 'ai' as GameMode },
                { tc: '∞', name: 'Infinity', mode: 'ai' as GameMode },
              ].map((preset) => (
                <button
                  key={preset.tc}
                  type="button"
                  onClick={() => onQuickStart({ mode: preset.mode, timeControl: preset.tc })}
                  className="flex flex-col items-start justify-between p-3 rounded-xl border border-[#DCE3DA] dark:border-[#2A3730] bg-[#F7F8F5] dark:bg-[#1B2520] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A] transition-colors text-left"
                >
                  <span className="font-mono-num text-base font-semibold text-[#141D18] dark:text-[#F2F4EE]">
                    {preset.tc}
                  </span>
                  <span className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-0.5">
                    {preset.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Player Stats Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5" aria-label="Player statistics">
        <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4">
          <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">Rating</div>
          <div className="font-mono-num text-2xl font-semibold mt-0.5 text-[#141D18] dark:text-[#F2F4EE]">
            {rating}
          </div>
          <div className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-0.5">
            {profile ? `Peak ${profile.highestRating}` : 'Guest ELO'}
          </div>
        </div>
        <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4">
          <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">Games</div>
          <div className="font-mono-num text-2xl font-semibold mt-0.5 text-[#141D18] dark:text-[#F2F4EE]">
            {gamesPlayed}
          </div>
          <div className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-0.5">
            {winRate}% score
          </div>
        </div>
        <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4">
          <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">Puzzles</div>
          <div className="font-mono-num text-2xl font-semibold mt-0.5 text-[#141D18] dark:text-[#F2F4EE]">
            {puzzleRating}
          </div>
          <div className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-0.5">
            Streak {puzzleStreak} · {puzzleProgress.solvedIds.length} solved
          </div>
        </div>
        <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4">
          <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">Live Boards</div>
          <div className="font-mono-num text-2xl font-semibold mt-0.5 text-[#141D18] dark:text-[#F2F4EE]">
            {liveGames.length}
          </div>
          <div className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-0.5">
            {completedLessons.length}/9 lessons
          </div>
        </div>
      </section>

      {/* Secondary Action Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 space-y-5">
          {/* Daily Puzzle Card */}
          <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-xs text-[#55635B] dark:text-[#9AA89F]">
                <Puzzle size={15} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
                <span>Daily Puzzle</span>
                <span aria-hidden="true">·</span>
                <span>{dailyPuzzle.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{dailyPuzzle.rating}</span>
              </div>
              {dailySolved && (
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  Solved
                </span>
              )}
            </div>
            <h2 className="text-base font-semibold text-[#141D18] dark:text-[#F2F4EE] mb-3.5">
              {dailyPuzzle.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setPage('Puzzles')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold hover:opacity-90"
              >
                {dailySolved ? 'Review puzzle' : 'Solve puzzle'}
                <ArrowRight size={14} />
              </button>
              <button
                type="button"
                onClick={() => setPage('Learn')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold hover:bg-[#F6F7F4] dark:hover:bg-[#1C2620]"
              >
                <BookOpen size={14} />
                Lessons
              </button>
              <button
                type="button"
                onClick={() => setPage('Friends')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold hover:bg-[#F6F7F4] dark:hover:bg-[#1C2620]"
              >
                <Users size={14} />
                Find Friends
              </button>
            </div>
          </div>

          {/* Daily Goals */}
          <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Flame size={16} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
                <h2 className="text-base font-semibold text-[#141D18] dark:text-[#F2F4EE]">
                  Daily goals
                </h2>
              </div>
              <span className="font-mono-num text-xs text-[#55635B] dark:text-[#9AA89F]">
                {completedChallengeCount}/{challenges.length}
              </span>
            </div>
            <ul className="divide-y divide-[#E7ECE5] dark:divide-[#24312A]">
              {challenges.map((ch) => (
                <li key={ch.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      size={16}
                      className={
                        ch.done
                          ? 'text-emerald-600 dark:text-emerald-400 shrink-0'
                          : 'text-[#B5C0B5] dark:text-[#3A4A41] shrink-0'
                      }
                    />
                    <span
                      className={`text-sm truncate ${
                        ch.done
                          ? 'line-through text-[#6D7B72] dark:text-[#78887D]'
                          : 'text-[#141D18] dark:text-[#F2F4EE]'
                      }`}
                    >
                      {ch.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={ch.onClick}
                    className="text-xs font-semibold text-[#1F5E3B] dark:text-[#B8E08A] hover:underline whitespace-nowrap shrink-0"
                  >
                    {ch.actionLabel}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-5">
          {/* Recent Games */}
          <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <History size={16} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
                <h2 className="text-base font-semibold text-[#141D18] dark:text-[#F2F4EE]">
                  Recent games
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPage('History')}
                className="text-xs font-semibold text-[#1F5E3B] dark:text-[#B8E08A] hover:underline"
              >
                All history
              </button>
            </div>
            {localGames.length === 0 ? (
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-xs text-[#55635B] dark:text-[#9AA89F]">No games played yet.</span>
                <button
                  type="button"
                  onClick={() => onQuickStart({ mode: 'ai', timeControl: '5+0' })}
                  className="text-xs font-semibold text-[#1F5E3B] dark:text-[#B8E08A] hover:underline"
                >
                  Start first game
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-[#E7ECE5] dark:divide-[#24312A]">
                {localGames.slice(0, 4).map((g) => (
                  <li key={g.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#141D18] dark:text-[#F2F4EE] truncate">
                        {g.whiteName} vs {g.blackName}
                      </div>
                      <div className="text-xs text-[#55635B] dark:text-[#9AA89F] font-mono-num">
                        {g.result} · {g.timeControl} · {g.moveCount} plies
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openGameInAnalysis(g.pgn)}
                      className="text-xs font-semibold text-[#1F5E3B] dark:text-[#B8E08A] hover:underline whitespace-nowrap shrink-0"
                    >
                      Analyze
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Live Public Games + News */}
          <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Eye size={16} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
                <h2 className="text-base font-semibold text-[#141D18] dark:text-[#F2F4EE]">
                  Live boards
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPage('Leaderboard')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F5E3B] dark:text-[#B8E08A] hover:underline"
              >
                <Trophy size={13} />
                Rankings
              </button>
            </div>
            {liveGames.length === 0 ? (
              <p className="text-xs text-[#55635B] dark:text-[#9AA89F] py-1">
                No public boards live right now.
              </p>
            ) : (
              <ul className="divide-y divide-[#E7ECE5] dark:divide-[#24312A]">
                {liveGames.slice(0, 3).map((g) => (
                  <li key={g.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">
                        {g.whiteName} ({g.whiteRating}) vs {g.blackName} ({g.blackRating})
                      </div>
                      <div className="text-xs text-[#55635B] dark:text-[#9AA89F] flex items-center gap-1.5">
                        <Clock size={12} /> {g.timeControl} · Move {Math.ceil(g.moveCount / 2)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onQuickStart({ mode: 'online', spectateGameId: g.id })}
                      className="px-3 py-1 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold hover:border-[#1F5E3B] dark:hover:border-[#B8E08A]"
                    >
                      Watch
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 pt-3.5 border-t border-[#E7ECE5] dark:border-[#24312A]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#55635B] dark:text-[#9AA89F] mb-1.5">
                <Megaphone size={13} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
                <span>Updates</span>
              </div>
              {announcements.slice(0, 2).map((ann) => (
                <div key={ann.id} className="py-1">
                  <div className="text-xs font-semibold text-[#141D18] dark:text-[#F2F4EE]">
                    {ann.title} <span className="font-normal text-[#55635B] dark:text-[#9AA89F]">· {ann.category}</span>
                  </div>
                  <p className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-0.5">
                    {ann.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
