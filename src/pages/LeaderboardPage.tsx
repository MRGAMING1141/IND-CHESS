import { useCallback, useEffect, useState } from 'react';
import { Globe, Loader2, Swords, Trophy, UserRound } from 'lucide-react';
import {
  cancelFriendRequest,
  fetchFriendsAndRequests,
  fetchLeaderboard,
  removeFriendship,
  respondFriendRequest,
  sendFriendRequest,
  sendMatchInviteNotification,
} from '../lib/socialService';
import { createOnlineRoom } from '../lib/multiplayerService';
import { calculateWinRate } from '../chess/elo';
import { COUNTRIES, type FriendRequestDoc, type FriendshipDoc, type UserPublicProfile } from '../chess/types';
import { useApp } from '../context/AppContext';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { PlayerProfileModal } from '../components/PlayerProfileModal';
import { AvatarDisplay } from '../components/AvatarDisplay';

export function LeaderboardPage() {
  const { profile, setPage, setActiveOnlineGameId, notify } = useApp();
  const [scope, setScope] = useState<'global' | 'weekly' | 'monthly' | 'country'>('global');
  const [country, setCountry] = useState('IN');
  const [players, setPlayers] = useState<UserPublicProfile[]>([]);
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

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchLeaderboard(scope === 'country' ? country : 'ALL').then((list) => {
      if (!active) return;
      const now = Date.now();
      const filtered = list.filter((p) => {
        if (scope === 'weekly' || scope === 'monthly') {
          const ts = (p.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          const windowMs = (scope === 'weekly' ? 7 : 30) * 86400000;
          return ts === 0 || now - ts <= windowMs;
        }
        return true;
      });
      setPlayers(filtered);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [scope, country]);

  async function handleChallenge(
    target: UserPublicProfile,
    options: { timeControl: string; rated: boolean },
  ) {
    if (!profile) {
      notify('Sign in with Google to challenge players.', 'info');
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#141D18] dark:text-[#F2F4EE]">
            ELO Leaderboard
          </h1>
          <p className="text-sm text-[#55635B] dark:text-[#9AA89F] mt-1">
            Rankings reflect verified completed rated games on IND Chess. Click any player to view profile, add friend, or challenge.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex p-1 rounded-lg bg-[#EAEFE8] dark:bg-[#151D19] border border-[#DCE3DA] dark:border-[#28352E]">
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
                    ? 'bg-white dark:bg-[#223026] text-[#141D18] dark:text-[#B8E08A]'
                    : 'text-[#55635B] dark:text-[#9AA89F]'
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
              className="px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-white dark:bg-[#151D19] text-xs font-semibold"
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

      <div className="rounded-2xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-sm text-[#55635B] dark:text-[#9AA89F]">
            <Loader2 size={22} className="animate-spin" />
            <span>Loading rankings...</span>
          </div>
        ) : players.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-3">
            <Trophy size={32} className="mx-auto text-[#1F5E3B] dark:text-[#B8E08A]" />
            <h2 className="text-lg font-semibold">No ranked players in this view yet</h2>
            <p className="text-xs text-[#55635B] dark:text-[#9AA89F] max-w-sm mx-auto">
              Sign in with Google and complete rated online matches to appear on the IND Chess leaderboard.
            </p>
            <button
              type="button"
              onClick={() => setPage('Play')}
              className="px-4 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold"
            >
              Play an online match
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7ECE5] dark:border-[#24312A] text-[11px] font-semibold text-[#55635B] dark:text-[#9AA89F]">
                  <th className="py-3 px-4">Rank</th>
                  <th className="py-3 px-4">Player</th>
                  <th className="py-3 px-4">Country</th>
                  <th className="py-3 px-4 text-right">Rating</th>
                  <th className="py-3 px-4 text-right">Peak</th>
                  <th className="py-3 px-4 text-right">Games</th>
                  <th className="py-3 px-4 text-right">Win Rate</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EC] dark:divide-[#202B25] text-sm">
                {players.map((p, i) => {
                  const isMe = profile?.uid === p.uid;
                  return (
                    <tr
                      key={p.uid}
                      className={isMe ? 'bg-[#EFF5EE]/70 dark:bg-[#1E2E23]/70' : 'hover:bg-[#F7F8F5] dark:hover:bg-[#1A241F]'}
                    >
                      <td className="py-3 px-4 font-mono-num font-semibold text-[#55635B] dark:text-[#9AA89F]">
                        #{i + 1}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setSelectedPlayer(p)}
                          className="flex items-center gap-2.5 text-left group"
                        >
                          <AvatarDisplay
                            avatar={p.avatar}
                            alt={p.displayName}
                            sizeClass="w-8 h-8"
                            textClass="text-sm"
                            roundedClass="rounded-lg"
                          />
                          <div>
                            <div className="font-semibold text-[#141D18] dark:text-[#F2F4EE] flex items-center gap-1.5 group-hover:text-[#1F5E3B] dark:group-hover:text-[#B8E08A]">
                              <span>@{p.username}</span>
                              {p.verified && <VerifiedBadge size={15} />}
                              {isMe && <span className="text-xs text-[#1F5E3B] dark:text-[#B8E08A]">(You)</span>}
                            </div>
                            <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">{p.displayName}</div>
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs text-[#55635B] dark:text-[#9AA89F]">
                        <span className="inline-flex items-center gap-1">
                          <Globe size={12} /> {p.country}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">{p.rating}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#55635B] dark:text-[#9AA89F]">
                        {p.highestRating}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">{p.gamesPlayed}</td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {calculateWinRate(p.wins, p.losses, p.draws)}%
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedPlayer(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold hover:border-[#1F5E3B] dark:hover:border-[#B8E08A]"
                          >
                            <UserRound size={12} /> Profile
                          </button>
                          {!isMe && profile && (
                            <button
                              type="button"
                              onClick={() => void handleChallenge(p, { timeControl: '5+0', rated: true })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold"
                            >
                              <Swords size={12} /> Play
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
        )}
      </div>

      {selectedPlayer && (
        <PlayerProfileModal
          player={selectedPlayer}
          currentUid={profile?.uid}
          friendship={friends.find((f) => f.uidA === selectedPlayer.uid || f.uidB === selectedPlayer.uid)}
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
