import { useCallback, useEffect, useState } from 'react';
import type { DocumentSnapshot } from 'firebase/firestore';
import { ChevronLeft, ChevronRight, Globe, Loader2, Swords, Trophy, UserRound } from 'lucide-react';
import {
  cancelFriendRequest,
  fetchFriendsAndRequests,
  fetchLeaderboardPage,
  LEADERBOARD_PAGE_SIZE,
  removeFriendship,
  respondFriendRequest,
  sendFriendRequest,
  sendMatchInviteNotification,
} from '../lib/socialService';
import { createOnlineRoom } from '../lib/multiplayerService';
import { calculateWinRate } from '../chess/elo';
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

export function LeaderboardPage() {
  const { profile, setPage, setActiveOnlineGameId, notify } = useApp();
  const [scope, setScope] = useState<'global' | 'weekly' | 'monthly' | 'country'>('global');
  const [country, setCountry] = useState('IN');
  const [players, setPlayers] = useState<UserPublicProfile[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [cursorStack, setCursorStack] = useState<(DocumentSnapshot | null)[]>([null]);
  const [nextCursor, setNextCursor] = useState<DocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedPlayer, setSelectedPlayer] = useState<UserPublicProfile | null>(null);

  const [friends, setFriends] = useState<FriendshipDoc[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestDoc[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestDoc[]>([]);

  const loadSocial = useCallback(async () => {
    if (!profile) return;
    try {
      const data = await fetchFriendsAndRequests(profile.uid);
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
      targetScope: 'global' | 'weekly' | 'monthly' | 'country',
      targetCountry: string,
      cursor: DocumentSnapshot | null,
    ) => {
      setLoading(true);
      const res = await fetchLeaderboardPage({
        scope: targetScope,
        country: targetScope === 'country' ? targetCountry : 'ALL',
        cursor,
      });
      setPlayers(res.players);
      setNextCursor(res.lastCursor);
      setHasMore(res.hasMore);
      setLoading(false);
    },
    [],
  );

  // Reset pagination whenever scope or country changes
  useEffect(() => {
    setPageIndex(0);
    setCursorStack([null]);
    void loadPage(scope, country, null);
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

  const rankOffset = pageIndex * LEADERBOARD_PAGE_SIZE;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#141518] dark:text-[#F4F5F7]">
            ELO Leaderboard
          </h1>
          <p className="text-xs sm:text-sm text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
            Verified completed rated matches. Weekly &amp; Monthly reset automatically by UTC timestamp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex p-1 rounded-lg bg-[#EAEAE6] dark:bg-[#171717] border border-[#E5E5E2] dark:border-[#242424]">
            {(
              [
                { id: 'global', label: 'Global' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
                { id: 'country', label: 'Country' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  scope === tab.id
                    ? 'bg-white dark:bg-[#242424] text-[#141518] dark:text-white'
                    : 'text-[#52555E] dark:text-[#9CA3AF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {scope === 'country' && (
            <select
              aria-label="Filter by country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-white dark:bg-[#171717] text-xs font-semibold"
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] overflow-hidden">
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-sm text-[#52555E] dark:text-[#9CA3AF]">
            <Loader2 size={22} className="animate-spin" />
            <span>Loading rankings...</span>
          </div>
        ) : players.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-3">
            <Trophy size={30} className="mx-auto text-[#E8B400]" />
            <h2 className="text-lg font-semibold">No ranked players in this view yet</h2>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] max-w-sm mx-auto">
              Complete rated online matches to appear on the IND Chess leaderboard.
            </p>
            <button
              type="button"
              onClick={() => setPage('Play')}
              className="px-4 py-2 rounded-lg bg-[#E8B400] text-[#0F0F0F] text-xs font-bold hover:opacity-90"
            >
              Play an online match
            </button>
          </div>
        ) : (
          <>
            <div className="max-h-[calc(100vh-270px)] overflow-y-auto overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-white dark:bg-[#161616] z-10">
                  <tr className="border-b border-[#E5E5E2] dark:border-[#242424] text-[11px] font-semibold text-[#52555E] dark:text-[#9CA3AF]">
                    <th className="py-2.5 px-3">Rank</th>
                    <th className="py-2.5 px-3">Player</th>
                    <th className="hidden sm:table-cell py-2.5 px-3">Country</th>
                    <th className="py-2.5 px-3 text-right">Rating</th>
                    <th className="hidden md:table-cell py-2.5 px-3 text-right">Peak</th>
                    <th className="hidden md:table-cell py-2.5 px-3 text-right">Games</th>
                    <th className="hidden sm:table-cell py-2.5 px-3 text-right">Win %</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECE8] dark:divide-[#202020] text-xs sm:text-sm">
                  {players.map((p, i) => {
                    const isMe = profile?.uid === p.uid;
                    return (
                      <tr
                        key={p.uid}
                        className={
                          isMe
                            ? 'bg-[#F5F5F0] dark:bg-[#1E1D16]'
                            : 'hover:bg-[#F8F8F6] dark:hover:bg-[#1B1B1B]'
                        }
                      >
                        <td className="py-2 px-3 font-mono-num font-semibold text-[#52555E] dark:text-[#9CA3AF]">
                          #{rankOffset + i + 1}
                        </td>
                        <td className="py-2 px-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedPlayer(p)}
                            className="flex items-center gap-2 text-left group min-w-0"
                          >
                            <AvatarDisplay
                              avatar={p.avatar}
                              alt={p.displayName}
                              sizeClass="w-7 h-7"
                              textClass="text-xs"
                              roundedClass="rounded-lg"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-[#141518] dark:text-[#F4F5F7] flex items-center gap-1 group-hover:underline truncate">
                                <span className="truncate">@{p.username}</span>
                                {p.verified && <VerifiedBadge size={14} />}
                                {p.creatorTick && <CreatorBadge size={14} />}
                                {isMe && <span className="text-[11px] text-[#8F6A00] dark:text-[#E8B400]">(You)</span>}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="hidden sm:table-cell py-2 px-3 font-mono-num text-xs text-[#52555E] dark:text-[#9CA3AF]">
                          <span className="inline-flex items-center gap-1">
                            <Globe size={11} /> {p.country}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num font-bold text-[#8F6A00] dark:text-[#E8B400]">
                          {p.rating}
                        </td>
                        <td className="hidden md:table-cell py-2 px-3 text-right font-mono-num text-[#52555E] dark:text-[#9CA3AF]">
                          {p.highestRating}
                        </td>
                        <td className="hidden md:table-cell py-2 px-3 text-right font-mono-num">{p.gamesPlayed}</td>
                        <td className="hidden sm:table-cell py-2 px-3 text-right font-mono-num">
                          {calculateWinRate(p.wins, p.losses, p.draws)}%
                        </td>
                        <td className="py-2 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedPlayer(p)}
                              aria-label={`View ${p.username} profile`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-[11px] font-semibold hover:border-[#9CA3AF]"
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
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E8B400] text-[#0F0F0F] text-[11px] font-bold disabled:opacity-40"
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
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-[#E5E5E2] dark:border-[#242424] text-xs">
              <span className="font-mono-num text-[#52555E] dark:text-[#9CA3AF]">
                Page {pageIndex + 1} · {players.length} {players.length === 1 ? 'player' : 'players'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pageIndex === 0 || loading}
                  onClick={handlePrevPage}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] font-semibold disabled:opacity-40"
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <button
                  type="button"
                  disabled={!hasMore || loading}
                  onClick={handleNextPage}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] font-semibold disabled:opacity-40"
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
