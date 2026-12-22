import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentSnapshot } from 'firebase/firestore';
import {
  ChevronLeft,
  ChevronRight,
  Flame,
  Globe,
  Loader2,
  RefreshCw,
  Swords,
  Trophy,
  UserRound,
} from 'lucide-react';
import {
  cancelFriendRequest,
  fetchFriendsAndRequests,
  fetchLeaderboardPage,
  fetchWinStreakLeaderboard,
  LEADERBOARD_PAGE_SIZE,
  removeFriendship,
  respondFriendRequest,
  sendFriendRequest,
  sendMatchInviteNotification,
} from '../lib/socialService';
import { createOnlineRoom } from '../lib/multiplayerService';
import { calculateWinRate } from '../chess/elo';
import { computeLocalWinStreak, type WinStreakEntry } from '../chess/winStreak';
import {
  COUNTRIES,
  type FriendRequestDoc,
  type FriendshipDoc,
  type UserPublicProfile,
} from '../chess/types';
import { useApp } from '../context/AppContext';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { CreatorBadge } from '../components/CreatorBadge';
import { PlayerProfileModal } from '../components/PlayerProfileModal';
import { AvatarDisplay } from '../components/AvatarDisplay';
import leaderboardBanner from '../assets/images/leaderboard_banner_1797851709405.jpg';

type LeaderboardScope = 'global' | 'weekly' | 'monthly' | 'country' | 'streak';

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1 || rank === 2 || rank === 3) {
    const cls = rank === 1 ? 'ind-medal-1' : rank === 2 ? 'ind-medal-2' : 'ind-medal-3';
    return (
      <span
        className={`inline-flex items-center justify-center w-6 h-6 rounded-full font-mono-num text-[11px] font-bold ${cls}`}
      >
        {rank}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center min-w-[24px] font-mono-num text-xs font-semibold text-[#606863] dark:text-[#9AA8A0]">
      #{rank}
    </span>
  );
}

const LEADERBOARD_REFRESH_MS = 30_000;

export function LeaderboardPage() {
  const { profile, localGames, setPage, setActiveOnlineGameId, notify } = useApp();
  const [scope, setScope] = useState<LeaderboardScope>('global');
  const [country, setCountry] = useState('IN');
  const [players, setPlayers] = useState<UserPublicProfile[]>([]);
  const [streakEntries, setStreakEntries] = useState<WinStreakEntry[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [cursorStack, setCursorStack] = useState<(DocumentSnapshot | null)[]>([null]);
  const [nextCursor, setNextCursor] = useState<DocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<UserPublicProfile | null>(null);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);

  const [friends, setFriends] = useState<FriendshipDoc[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestDoc[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestDoc[]>([]);

  const mountedRef = useRef(true);
  const currentCursorRef = useRef<DocumentSnapshot | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const localStreak = useMemo(
    () => computeLocalWinStreak(localGames, profile?.displayName),
    [localGames, profile?.displayName],
  );

  const streakByUid = useMemo(() => {
    const map = new Map<string, WinStreakEntry>();
    for (const entry of streakEntries) {
      map.set(entry.uid, entry);
    }
    return map;
  }, [streakEntries]);

  const loadSocial = useCallback(async () => {
    if (!profile) return;
    try {
      const data = await fetchFriendsAndRequests(profile.uid);
      if (!mountedRef.current) return;
      setFriends(data.friends);
      setIncoming(data.incoming);
      setOutgoing(data.outgoing);
    } catch {
      // Non-fatal
    }
  }, [profile]);

  useEffect(() => {
    void loadSocial();
  }, [loadSocial]);

  const loadPage = useCallback(
    async (
      targetScope: LeaderboardScope,
      targetCountry: string,
      cursor: DocumentSnapshot | null,
      options?: { silent?: boolean },
    ) => {
      const silent = Boolean(options?.silent);
      const reqId = ++requestIdRef.current;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setError(null);
      }
      currentCursorRef.current = cursor;

      try {
        if (targetScope === 'streak') {
          const rows = await fetchWinStreakLeaderboard();
          if (!mountedRef.current || reqId !== requestIdRef.current) return;
          setStreakEntries(rows);
          setHasMore(false);
          setNextCursor(null);
          setError(null);
          setLastUpdatedAt(new Date());
        } else {
          const [res, streaks] = await Promise.all([
            fetchLeaderboardPage({
              scope: targetScope,
              country: targetScope === 'country' ? targetCountry : 'ALL',
              cursor,
            }),
            // Keep streak lookup fresh for player profile modals when clicked from ELO tabs
            silent ? fetchWinStreakLeaderboard().catch(() => null) : Promise.resolve(null),
          ]);
          if (!mountedRef.current || reqId !== requestIdRef.current) return;
          setPlayers(res.players);
          setNextCursor(res.lastCursor);
          setHasMore(res.hasMore);
          if (streaks) setStreakEntries(streaks);
          setError(null);
          setLastUpdatedAt(new Date());
        }
      } catch (err) {
        if (!mountedRef.current || reqId !== requestIdRef.current) return;
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Unable to load leaderboard right now.');
        }
      } finally {
        if (mountedRef.current && reqId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  // Initial load and reset pagination whenever scope or country changes
  useEffect(() => {
    setPageIndex(0);
    setCursorStack([null]);
    void loadPage(scope, country, null);
  }, [scope, country, loadPage]);

  // Also preload streak data once in background so profile modal shows win streaks immediately
  useEffect(() => {
    void fetchWinStreakLeaderboard()
      .then((rows) => {
        if (mountedRef.current) setStreakEntries(rows);
      })
      .catch(() => {});
  }, []);

  // Auto-refresh active leaderboard view every 30s while tab is visible
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadPage(scope, country, currentCursorRef.current, { silent: true });
      }
    }, LEADERBOARD_REFRESH_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadPage(scope, country, currentCursorRef.current, { silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [scope, country, loadPage]);

  function handleNextPage() {
    if (!hasMore || !nextCursor) return;
    const nextIdx = pageIndex + 1;
    setCursorStack((prev) => [...prev.slice(0, nextIdx), nextCursor]);
    setPageIndex(nextIdx);
    void loadPage(scope, country, nextCursor);
  }

  function handlePrevPage() {
    if (pageIndex <= 0) return;
    const prevIdx = pageIndex - 1;
    const prevCursor = cursorStack[prevIdx] ?? null;
    setPageIndex(prevIdx);
    void loadPage(scope, country, prevCursor);
  }

  async function handleChallenge(
    target: UserPublicProfile,
    options: { timeControl: string; rated: boolean },
  ) {
    if (!profile) {
      notify('Sign in with Google to challenge players.', 'info');
      return;
    }
    if (target.allowChallenges === false) {
      notify(`@${target.username} has disabled direct match challenges.`, 'info');
      return;
    }
    try {
      const { gameId, roomCode } = await createOnlineRoom(profile, {
        mode: 'friend',
        colorChoice: 'random',
        timeControl: options.timeControl,
        rated: options.rated,
        visibility: 'private',
      });
      await sendMatchInviteNotification(profile, target.uid, gameId, roomCode, options.timeControl);
      setActiveOnlineGameId(gameId);
      setPage('Play');
      notify(`Challenge sent to @${target.username} (${options.timeControl}).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to send challenge.', 'error');
    }
  }

  function handleOpenStreakProfile(entry: WinStreakEntry) {
    if (entry.profile) {
      setSelectedPlayer(entry.profile);
      return;
    }
    setSelectedPlayer({
      uid: entry.uid,
      username: entry.username,
      usernameLower: entry.username.toLowerCase(),
      displayName: entry.displayName,
      avatar: 'preset:knight',
      country: 'IN',
      bio: '',
      rating: entry.rating,
      highestRating: entry.rating,
      gamesPlayed: entry.games,
      wins: entry.wins,
      losses: Math.max(0, entry.games - entry.wins),
      draws: 0,
      puzzleRating: 400,
      puzzleStreak: 0,
      puzzlesSolved: 0,
      showFriendsPublicly: true,
      allowChallenges: true,
      status: 'active',
      isOnline: false,
      lastSeenAt: null,
      usernameChangedAt: null,
      createdAt: null,
      updatedAt: null,
    });
  }

  const rankOffset = pageIndex * LEADERBOARD_PAGE_SIZE;
  const updatedTimeText = lastUpdatedAt
    ? lastUpdatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
  const isStreakTab = scope === 'streak';

  return (
    <div data-testid="leaderboard-page" className="space-y-5 ind-stagger">
      {/* Framed Heritage Club Standings Hero Banner */}
      <section className="ind-photo-banner rounded-2xl p-6 sm:p-7">
        {!bannerImgFailed && (
          <img
            src={leaderboardBanner}
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setBannerImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-[78%_48%] ind-hero-photo pointer-events-none select-none"
          />
        )}
        <div className="absolute inset-0 ind-photo-banner-scrim pointer-events-none" />

        <div className="relative z-10 flex flex-col gap-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.18em] uppercase text-[#F2CF6C]">
                <Trophy size={14} />
                <span>Club Standings</span>
              </div>
              <h1 className="font-display text-2xl sm:text-4xl font-semibold text-[#FAF5E8] leading-tight">
                {isStreakTab ? 'Winning Streak Leaderboard' : 'ELO Leaderboard'}
              </h1>
              <div className="ind-brass-rule w-28" aria-hidden="true" />
              <p className="text-xs sm:text-sm text-[#DFD8C1]/90">
                {isStreakTab
                  ? 'Active public match win streaks · refreshes every 30 seconds.'
                  : 'Official rated standings across IND Chess · refreshes every 30 seconds.'}
              </p>
            </div>

            <button
              type="button"
              data-testid="leaderboard-refresh-btn"
              disabled={loading || refreshing}
              onClick={() => void loadPage(scope, country, currentCursorRef.current, { silent: true })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E8C563]/35 bg-[#091913]/70 hover:bg-[#133126]/85 text-[#FAF5E8] text-xs font-semibold backdrop-blur-md disabled:opacity-50 whitespace-nowrap transition-colors cursor-pointer"
            >
              <RefreshCw size={13} className={`text-[#F2CF6C] ${refreshing ? 'animate-spin' : ''}`} />
              <span>{updatedTimeText ? `Refresh · ${updatedTimeText}` : 'Refresh'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="relative w-full sm:w-auto max-w-full min-w-0">
              <div className="w-full sm:w-auto max-w-full min-w-0 flex flex-nowrap overflow-x-auto p-1 pr-3 sm:pr-1 rounded-xl border border-[#E8C563]/28 bg-[#071610]/72 backdrop-blur-md gap-0.5 sm:gap-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(
                  [
                    { id: 'global', label: 'Global' },
                    { id: 'weekly', label: 'Weekly' },
                    { id: 'monthly', label: 'Monthly' },
                    { id: 'country', label: 'Country' },
                    { id: 'streak', label: 'Win Streak' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`leaderboard-tab-${tab.id}`}
                    onClick={() => setScope(tab.id)}
                    className={`inline-flex items-center gap-1 px-2 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      scope === tab.id
                        ? 'ind-tab-active font-bold'
                        : 'text-[#D6CEB4] hover:text-[#FAF5E8] hover:bg-white/[0.06]'
                    }`}
                  >
                    {tab.id === 'streak' && (
                      <Flame
                        size={12}
                        className={scope === tab.id ? 'text-[#101610]' : 'text-[#F2CF6C]'}
                      />
                    )}
                    {tab.label}
                  </button>
                ))}
              </div>
              <div
                aria-hidden="true"
                className="sm:hidden pointer-events-none absolute inset-y-1 right-1 w-6 rounded-r-lg bg-gradient-to-l from-[#071610]/90 to-transparent"
              />
            </div>

            {scope === 'country' && (
              <select
                aria-label="Filter by country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E8C563]/35 bg-[#071610]/80 text-[#FAF5E8] text-xs font-semibold backdrop-blur-md"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code} className="bg-[#0B1B15] text-[#FAF5E8]">
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </section>

      {/* Personal local streak strip when viewing Win Streak tab */}
      {isStreakTab && localStreak.games > 0 && (
        <div
          data-testid="leaderboard-local-streak-bar"
          className="rounded-xl border border-[#DFDDD5] dark:border-[#242930] bg-white dark:bg-[#0D1C16]/90 ind-glass-card ind-spotlight px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-xs sm:text-sm">
            <Flame size={16} className="text-[#A87B16] dark:text-[#F2CF6C] shrink-0" />
            <span className="font-semibold text-[#141518] dark:text-[#F6F1E4]">
              Your recent match streak
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-5 font-mono-num text-xs sm:text-sm">
            <span>
              <span className="text-[#52555E] dark:text-[#A9B5AE]">Current: </span>
              <strong className="text-[#9B7210] dark:text-[#F2CF6C]">{localStreak.currentStreak}</strong>
            </span>
            <span>
              <span className="text-[#52555E] dark:text-[#A9B5AE]">Best: </span>
              <strong className="text-[#176849] dark:text-[#4EC290]">{localStreak.bestStreak}</strong>
            </span>
            <span>
              <span className="text-[#52555E] dark:text-[#A9B5AE]">Wins: </span>
              <strong className="text-[#141518] dark:text-[#F6F1E4]">{localStreak.wins}/{localStreak.games}</strong>
            </span>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card overflow-hidden">
        {loading ? (
          <div className="py-14 flex flex-col items-center justify-center gap-2.5 text-sm text-[#52555E] dark:text-[#A9B5AE]">
            <Loader2 size={24} className="animate-spin text-[#A87B16] dark:text-[#F2CF6C]" />
            <span>{isStreakTab ? 'Loading winning streaks...' : 'Loading rankings...'}</span>
          </div>
        ) : error ? (
          <div className="py-14 px-6 text-center space-y-3">
            <h2 className="font-display text-xl font-semibold text-[#141518] dark:text-[#F6F1E4]">
              Unable to load leaderboard
            </h2>
            <p className="text-xs text-[#52555E] dark:text-[#A9B5AE] max-w-sm mx-auto">{error}</p>
            <button
              type="button"
              onClick={() => void loadPage(scope, country, currentCursorRef.current)}
              className="ind-cta-brass inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              <RefreshCw size={13} /> Retry
            </button>
          </div>
        ) : isStreakTab ? (
          streakEntries.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <Flame size={30} className="mx-auto text-[#A87B16] dark:text-[#F2CF6C]" />
              <h2 className="font-display text-xl font-semibold text-[#141518] dark:text-[#F6F1E4]">
                No winning streaks recorded yet
              </h2>
              <p className="text-xs text-[#52555E] dark:text-[#A9B5AE] max-w-sm mx-auto">
                Win completed public online matches to climb the Winning Streak Leaderboard.
              </p>
              <button
                type="button"
                onClick={() => setPage('Play')}
                className="ind-cta-brass px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                Play an online match
              </button>
            </div>
          ) : (
            <>
              <div className="max-h-[calc(100vh-300px)] overflow-y-auto overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 ind-table-head z-10">
                    <tr className="border-b border-[#B79033]/22 text-[11px] uppercase tracking-wider font-semibold text-[#5C665F] dark:text-[#C5B996]">
                      <th className="py-3 px-4">Rank</th>
                      <th className="py-3 px-3">Player</th>
                      <th className="py-3 px-3 text-right">Current Streak</th>
                      <th className="py-3 px-3 text-right">Best Streak</th>
                      <th className="hidden sm:table-cell py-3 px-3 text-right">Wins</th>
                      <th className="hidden md:table-cell py-3 px-3 text-right">Rating</th>
                      <th className="hidden sm:table-cell py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#8E7742]/14 text-xs sm:text-sm">
                    {streakEntries.map((entry, idx) => {
                      const isMe = profile?.uid === entry.uid;
                      return (
                        <tr
                          key={entry.uid}
                          className={`transition-colors ${
                            isMe
                              ? 'bg-[#E4B43B]/[0.12]'
                              : 'hover:bg-[#E4B43B]/[0.07]'
                          }`}
                        >
                          <td className="py-2.5 px-4">
                            <RankBadge rank={idx + 1} />
                          </td>
                          <td className="py-2 px-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => handleOpenStreakProfile(entry)}
                              className="flex items-center gap-2 text-left group min-w-0"
                            >
                              <AvatarDisplay
                                avatar={entry.profile?.avatar ?? 'preset:knight'}
                                alt={entry.displayName}
                                sizeClass="w-7 h-7"
                                textClass="text-xs"
                                roundedClass="rounded-lg"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-[#141518] dark:text-[#F4F5F7] flex items-center gap-1 group-hover:underline truncate">
                                  <span className="truncate">@{entry.username}</span>
                                  {entry.profile?.verified && <VerifiedBadge size={14} />}
                                  {entry.profile?.creatorTick && <CreatorBadge size={14} />}
                                  {isMe && (
                                    <span className="text-[11px] text-[#8F6A00] dark:text-[#DFB247]">
                                      (You)
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono-num font-bold ${
                              entry.currentStreak > 0
                                ? 'text-[#8F6A00] dark:text-[#DFB247]'
                                : 'text-[#8E93A0] dark:text-[#6B7280]'
                            }`}
                          >
                            <span className="inline-flex items-center justify-end gap-1">
                              <Flame size={13} className={entry.currentStreak > 0 ? '' : 'opacity-45'} />
                              {entry.currentStreak}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono-num font-semibold text-[#4E7A45] dark:text-[#78A66C]">
                            {entry.bestStreak}
                          </td>
                          <td className="hidden sm:table-cell py-2 px-3 text-right font-mono-num">
                            {entry.wins}
                          </td>
                          <td className="hidden md:table-cell py-2 px-3 text-right font-mono-num text-[#52555E] dark:text-[#9CA3AF]">
                            {entry.rating}
                          </td>
                          <td className="hidden sm:table-cell py-2.5 px-4 text-right">
                            <button
                              type="button"
                              aria-label={`View ${entry.username} profile`}
                              onClick={() => handleOpenStreakProfile(entry)}
                              className="ind-btn-glass inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                            >
                              <UserRound size={11} />
                              <span>Profile</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-[#B79033]/18 text-xs">
                <span className="font-mono-num text-[#5C665F] dark:text-[#A9B5AE]">
                  {streakEntries.length} {streakEntries.length === 1 ? 'player' : 'players'} · auto-refreshes every 30s
                </span>
              </div>
            </>
          )
        ) : players.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <Trophy size={30} className="mx-auto text-[#A87B16] dark:text-[#F2CF6C]" />
            <h2 className="font-display text-xl font-semibold text-[#141518] dark:text-[#F6F1E4]">
              No ranked players in this view yet
            </h2>
            <p className="text-xs text-[#52555E] dark:text-[#A9B5AE] max-w-sm mx-auto">
              Complete rated online matches to appear on the IND Chess leaderboard.
            </p>
            <button
              type="button"
              onClick={() => setPage('Play')}
              className="ind-cta-brass px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
            >
              Play an online match
            </button>
          </div>
        ) : (
          <>
            <div className="max-h-[calc(100vh-300px)] overflow-y-auto overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 ind-table-head z-10">
                  <tr className="border-b border-[#B79033]/22 text-[11px] uppercase tracking-wider font-semibold text-[#5C665F] dark:text-[#C5B996]">
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-3">Player</th>
                    <th className="hidden sm:table-cell py-3 px-3">Country</th>
                    <th className="py-3 px-4 text-right">Rating</th>
                    <th className="hidden md:table-cell py-3 px-3 text-right">Peak</th>
                    <th className="hidden md:table-cell py-3 px-3 text-right">Games</th>
                    <th className="hidden sm:table-cell py-3 px-3 text-right">Win %</th>
                    <th className="hidden sm:table-cell py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#8E7742]/14 text-xs sm:text-sm">
                  {players.map((p, i) => {
                    const isMe = profile?.uid === p.uid;
                    return (
                      <tr
                        key={p.uid}
                        onClick={() => setSelectedPlayer(p)}
                        className={`transition-colors cursor-pointer sm:cursor-default ${
                          isMe
                            ? 'bg-[#E4B43B]/[0.12]'
                            : 'hover:bg-[#E4B43B]/[0.07]'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <RankBadge rank={rankOffset + i + 1} />
                        </td>
                        <td className="py-2.5 px-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedPlayer(p)}
                            className="flex items-center gap-2.5 text-left group min-w-0 cursor-pointer"
                          >
                            <AvatarDisplay
                              avatar={p.avatar}
                              alt={p.displayName}
                              sizeClass="w-8 h-8"
                              textClass="text-xs"
                              roundedClass="rounded-lg"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-[#141518] dark:text-[#F6F1E4] flex items-center gap-1 group-hover:underline truncate">
                                <span className="truncate">@{p.username}</span>
                                {p.verified && <VerifiedBadge size={14} />}
                                {p.creatorTick && <CreatorBadge size={14} />}
                                {isMe && (
                                  <span className="text-[11px] text-[#9B7210] dark:text-[#F2CF6C]">
                                    (You)
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="hidden sm:table-cell py-2.5 px-3 font-mono-num text-xs text-[#5C665F] dark:text-[#A9B5AE]">
                          <span className="inline-flex items-center gap-1">
                            <Globe size={11} /> {p.country}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold text-[#9B7210] dark:text-[#F2CF6C]">
                          {p.rating}
                        </td>
                        <td className="hidden md:table-cell py-2.5 px-3 text-right font-mono-num text-[#5C665F] dark:text-[#A9B5AE]">
                          {p.highestRating}
                        </td>
                        <td className="hidden md:table-cell py-2.5 px-3 text-right font-mono-num">
                          {p.gamesPlayed}
                        </td>
                        <td className="hidden sm:table-cell py-2.5 px-3 text-right font-mono-num">
                          {calculateWinRate(p.wins, p.losses, p.draws)}%
                        </td>
                        <td className="hidden sm:table-cell py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedPlayer(p)}
                              aria-label={`View ${p.username} profile`}
                              className="ind-btn-glass inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                            >
                              <UserRound size={11} />
                              <span className="hidden sm:inline">Profile</span>
                            </button>
                            {!isMe && profile && (
                              <button
                                type="button"
                                disabled={p.allowChallenges === false}
                                onClick={() => setSelectedPlayer(p)}
                                title={
                                  p.allowChallenges === false
                                    ? 'Player disabled direct challenges'
                                    : `Challenge @${p.username}`
                                }
                                className="ind-cta-brass inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold disabled:opacity-40 cursor-pointer"
                              >
                                <Swords size={11} /> Play
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* 20-per-page Cursor Pagination Controls */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-[#B79033]/18 text-xs">
              <span className="font-mono-num text-[#5C665F] dark:text-[#A9B5AE]">
                Page {pageIndex + 1} · {players.length} {players.length === 1 ? 'player' : 'players'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pageIndex === 0 || loading}
                  onClick={handlePrevPage}
                  className="ind-btn-glass inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <button
                  type="button"
                  disabled={!hasMore || loading}
                  onClick={handleNextPage}
                  className="ind-btn-glass inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {selectedPlayer && (
        <PlayerProfileModal
          player={selectedPlayer}
          currentUid={profile?.uid}
          streakStats={(() => {
            const s = streakByUid.get(selectedPlayer.uid);
            return s ? { currentStreak: s.currentStreak, bestStreak: s.bestStreak } : undefined;
          })()}
          friendship={friends.find(
            (f) => f.uidA === selectedPlayer.uid || f.uidB === selectedPlayer.uid,
          )}
          incomingReq={incoming.find((r) => r.fromUid === selectedPlayer.uid)}
          outgoingReq={outgoing.find((r) => r.toUid === selectedPlayer.uid)}
          onClose={() => setSelectedPlayer(null)}
          onAddFriend={async (target) => {
            if (!profile) return;
            await sendFriendRequest(profile, target);
            notify(`Friend request sent to @${target.username}.`, 'success');
            await loadSocial();
          }}
          onAcceptRequest={async (req) => {
            await respondFriendRequest(req, true);
            notify(`Connected with @${req.fromUsername}.`, 'success');
            await loadSocial();
          }}
          onRejectRequest={async (req) => {
            await respondFriendRequest(req, false);
            notify('Request declined.', 'info');
            await loadSocial();
          }}
          onCancelRequest={async (req) => {
            await cancelFriendRequest(req.id);
            notify('Friend request cancelled.', 'info');
            await loadSocial();
          }}
          onRemoveFriend={async (f) => {
            await removeFriendship(f.id);
            notify('Removed friend.', 'info');
            await loadSocial();
          }}
          onChallenge={handleChallenge}
        />
      )}
    </div>
  );
}
