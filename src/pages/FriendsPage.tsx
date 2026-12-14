import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Loader2,
  Search,
  Swords,
  UserMinus,
  UserPlus,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  cancelFriendRequest,
  fetchActivePlayers,
  fetchFriendsAndRequests,
  removeFriendship,
  respondFriendRequest,
  searchPlayerByUsername,
  sendFriendRequest,
  sendMatchInviteNotification,
} from '../lib/socialService';
import { fetchUserProfile } from '../lib/authService';
import { createOnlineRoom } from '../lib/multiplayerService';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { PlayerProfileModal } from '../components/PlayerProfileModal';
import { AvatarDisplay } from '../components/AvatarDisplay';
import type { FriendRequestDoc, FriendshipDoc, UserPublicProfile } from '../chess/types';

const QUICK_CHALLENGE_CONTROLS = ['1+0', '3+0', '5+0', '10+0', '15+10'] as const;

export function FriendsPage() {
  const { profile, handleGoogleLogin, notify, setActiveOnlineGameId, setPage } = useApp();
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<UserPublicProfile[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);

  const [discoverPlayers, setDiscoverPlayers] = useState<UserPublicProfile[]>([]);
  const [friends, setFriends] = useState<(FriendshipDoc & { peerProfile?: UserPublicProfile })[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestDoc[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [defaultChallengeTc, setDefaultChallengeTc] = useState<string>('5+0');
  const [selectedPlayer, setSelectedPlayer] = useState<UserPublicProfile | null>(null);

  const loadSocial = useCallback(async () => {
    setLoading(true);
    try {
      const [activePlayers, social] = await Promise.all([
        fetchActivePlayers(profile?.uid),
        profile
          ? fetchFriendsAndRequests(profile.uid)
          : Promise.resolve({ friends: [], incoming: [], outgoing: [] }),
      ]);
      setDiscoverPlayers(activePlayers);
      setFriends(social.friends);
      setIncoming(social.incoming);
      setOutgoing(social.outgoing);
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void loadSocial();
  }, [loadSocial]);

  function getRelationship(targetUid: string) {
    const friendship = friends.find((f) => f.uidA === targetUid || f.uidB === targetUid);
    const incomingReq = incoming.find((r) => r.fromUid === targetUid);
    const outgoingReq = outgoing.find((r) => r.toUid === targetUid);
    return { friendship, incomingReq, outgoingReq };
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (searchTerm.trim().length < 2) {
      notify('Enter at least 2 characters to search players.', 'info');
      return;
    }
    setSearching(true);
    setHasSearched(true);
    try {
      const found = await searchPlayerByUsername(searchTerm);
      setResults(found.filter((p) => p.uid !== profile?.uid));
    } finally {
      setSearching(false);
    }
  }

  async function handleAddFriend(target: UserPublicProfile) {
    if (!profile) {
      notify('Sign in with Google to send friend requests.', 'info');
      return;
    }
    try {
      await sendFriendRequest(profile, target);
      notify(`Friend request sent to @${target.username}.`, 'success');
      await loadSocial();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not send request.', 'error');
    }
  }

  async function handleRespond(req: FriendRequestDoc, accept: boolean) {
    try {
      await respondFriendRequest(req, accept);
      notify(accept ? `You are now friends with @${req.fromUsername}.` : 'Request declined.', 'success');
      await loadSocial();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update request.', 'error');
    }
  }

  async function handleCancelOutgoing(req: FriendRequestDoc) {
    try {
      await cancelFriendRequest(req.id);
      notify(`Cancelled friend request to @${req.toUsername}.`, 'info');
      await loadSocial();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not cancel request.', 'error');
    }
  }

  async function handleRemoveFriend(friendship: FriendshipDoc) {
    const peerName = friendship.uidA === profile?.uid ? friendship.usernameB : friendship.usernameA;
    try {
      await removeFriendship(friendship.id);
      notify(`Removed @${peerName} from friends.`, 'info');
      await loadSocial();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove friend.', 'error');
    }
  }

  async function handleChallengePlayer(
    target: { uid: string; username: string; allowChallenges?: boolean },
    options?: { timeControl?: string; rated?: boolean },
  ) {
    if (!profile) {
      notify('Sign in with Google to challenge players.', 'info');
      return;
    }
    if (target.allowChallenges === false) {
      notify(`@${target.username} has disabled direct match challenges.`, 'info');
      return;
    }
    const tc = options?.timeControl || defaultChallengeTc;
    const isRated = options?.rated ?? true;
    try {
      const { gameId, roomCode } = await createOnlineRoom(profile, {
        mode: 'friend',
        colorChoice: 'random',
        timeControl: tc,
        rated: isRated,
        visibility: 'private',
      });
      await sendMatchInviteNotification(profile, target.uid, gameId, roomCode, tc);
      setActiveOnlineGameId(gameId);
      setPage('Play');
      notify(`Challenge sent to @${target.username} (${tc} · Room ${roomCode}).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not send challenge.', 'error');
    }
  }

  async function openProfileByUid(uid: string, fallback?: UserPublicProfile) {
    if (fallback) {
      setSelectedPlayer(fallback);
      return;
    }
    try {
      const loaded = await fetchUserProfile(uid);
      if (loaded) setSelectedPlayer(loaded);
      else notify('Player profile not available.', 'info');
    } catch {
      notify('Unable to load player profile.', 'error');
    }
  }

  function renderPlayerRow(u: UserPublicProfile) {
    const { friendship, incomingReq, outgoingReq } = getRelationship(u.uid);
    return (
      <li
        key={u.uid}
        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <button
          type="button"
          onClick={() => setSelectedPlayer(u)}
          className="flex items-center gap-3 text-left min-w-0 group"
        >
          <AvatarDisplay
            avatar={u.avatar}
            alt={u.displayName}
            sizeClass="w-10 h-10"
            textClass="text-lg"
            roundedClass="rounded-xl"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-[#141D18] dark:text-[#F2F4EE] group-hover:text-[#1F5E3B] dark:group-hover:text-[#B8E08A]">
              <span className="truncate">{u.displayName}</span>
              {u.verified && <VerifiedBadge size={15} />}
              <span className="font-mono-num text-xs font-normal text-[#55635B] dark:text-[#9AA89F]">
                @{u.username}
              </span>
            </div>
            <div className="text-xs text-[#55635B] dark:text-[#9AA89F] font-mono-num">
              {u.rating} ELO · {u.country} · {u.isOnline ? 'Online' : 'Offline'}
            </div>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedPlayer(u)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold hover:border-[#1F5E3B] dark:hover:border-[#B8E08A]"
          >
            <UserRound size={13} /> Profile
          </button>

          {profile && (
            <>
              {friendship ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <Check size={13} /> Friends
                </span>
              ) : incomingReq ? (
                <button
                  type="button"
                  onClick={() => void handleRespond(incomingReq, true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold"
                >
                  <Check size={13} /> Accept
                </button>
              ) : outgoingReq ? (
                <button
                  type="button"
                  onClick={() => void handleCancelOutgoing(outgoingReq)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold text-[#55635B] dark:text-[#9AA89F]"
                >
                  Sent · Cancel
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleAddFriend(u)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1F5E3B] dark:border-[#B8E08A] text-[#1F5E3B] dark:text-[#B8E08A] text-xs font-semibold hover:bg-[#EFF4EE] dark:hover:bg-[#1E2B23]"
                >
                  <UserPlus size={13} /> Add friend
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleChallengePlayer(u)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold hover:opacity-90"
              >
                <Swords size={13} /> Challenge
              </button>
            </>
          )}
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#141D18] dark:text-[#F2F4EE]">
            Friends &amp; Challenges
          </h1>
          <p className="text-sm text-[#55635B] dark:text-[#9AA89F] mt-1">
            Search any IND Chess player, inspect their profile, connect as friends, and send instant match challenges.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          <span className="text-xs text-[#55635B] dark:text-[#9AA89F] whitespace-nowrap">
            Quick challenge:
          </span>
          <select
            aria-label="Default challenge time control"
            value={defaultChallengeTc}
            onChange={(e) => setDefaultChallengeTc(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-[#CFD8CB] dark:border-[#314138] bg-white dark:bg-[#151D19] font-mono-num text-xs font-semibold"
          >
            {QUICK_CHALLENGE_CONTROLS.map((tc) => (
              <option key={tc} value={tc}>
                {tc}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Player Search Bar (works for guests too so anyone can search & view profiles) */}
      <form
        onSubmit={handleSearch}
        className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4 flex gap-2"
      >
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#55635B] dark:text-[#9AA89F]" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by username or name (e.g. IND_CHESS)..."
            aria-label="Search player username or name"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] text-base sm:text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={searching}
          className="px-4 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold whitespace-nowrap shrink-0"
        >
          {searching ? 'Searching...' : 'Search'}
        </button>
      </form>

      {/* Search Results */}
      {hasSearched && (
        <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#55635B] dark:text-[#9AA89F]">
              Search results ({results.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setHasSearched(false);
                setResults([]);
                setSearchTerm('');
              }}
              className="text-xs text-[#55635B] dark:text-[#9AA89F] hover:underline"
            >
              Clear
            </button>
          </div>
          {results.length === 0 ? (
            <p className="text-xs text-[#55635B] dark:text-[#9AA89F] py-3">
              No active players matched “{searchTerm}”.
            </p>
          ) : (
            <ul className="divide-y divide-[#EFF2EC] dark:divide-[#222E27]">
              {results.map((u) => renderPlayerRow(u))}
            </ul>
          )}
        </div>
      )}

      {!profile && (
        <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Users size={24} className="text-[#1F5E3B] dark:text-[#B8E08A] shrink-0" />
            <div>
              <h2 className="text-base font-semibold">Sign in to add friends and send challenges</h2>
              <p className="text-xs text-[#55635B] dark:text-[#9AA89F]">
                You can browse profiles below, or sign in with Google to send friend requests and live match invites.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleGoogleLogin()}
            className="px-4 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Continue with Google
          </button>
        </div>
      )}

      {profile && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Friends List */}
          <section className="lg:col-span-7 rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold">Your Friends ({friends.length})</h2>
              {loading && <Loader2 size={16} className="animate-spin text-[#55635B]" />}
            </div>
            {friends.length === 0 ? (
              <p className="text-xs text-[#55635B] dark:text-[#9AA89F] py-6">
                No friends connected yet. Search by username above or pick a player from Discover Players below.
              </p>
            ) : (
              <ul className="divide-y divide-[#EFF2EC] dark:divide-[#222E27]">
                {friends.map((f) => {
                  const peerUid = f.uidA === profile.uid ? f.uidB : f.uidA;
                  const peerName = f.uidA === profile.uid ? f.usernameB : f.usernameA;
                  const peer = f.peerProfile;
                  return (
                    <li key={f.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => void openProfileByUid(peerUid, peer)}
                        className="flex items-center gap-3 min-w-0 text-left group"
                      >
                        <AvatarDisplay
                          avatar={peer?.avatar}
                          alt={peer?.displayName || peerName}
                          sizeClass="w-10 h-10"
                          textClass="text-lg"
                          roundedClass="rounded-xl"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold flex items-center gap-1.5">
                            <span className="truncate group-hover:text-[#1F5E3B] dark:group-hover:text-[#B8E08A]">
                              {peer?.displayName || peerName}
                            </span>
                            {peer?.verified && <VerifiedBadge size={15} />}
                            <span className="font-mono-num text-xs font-normal text-[#55635B] dark:text-[#9AA89F]">
                              @{peerName}
                            </span>
                          </div>
                          <div className="text-xs text-[#55635B] dark:text-[#9AA89F] font-mono-num">
                            {peer ? `${peer.rating} ELO · ${peer.country} · ${peer.isOnline ? 'Online' : 'Offline'}` : 'IND Chess player'}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void openProfileByUid(peerUid, peer)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold"
                        >
                          <UserRound size={13} /> Profile
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleChallengePlayer({
                              uid: peerUid,
                              username: peerName,
                              allowChallenges: peer?.allowChallenges,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold"
                        >
                          <Swords size={13} />
                          Challenge
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${peerName}`}
                          onClick={() => void handleRemoveFriend(f)}
                          className="p-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-[#55635B] hover:text-red-500"
                        >
                          <UserMinus size={14} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Pending Requests */}
          <section className="lg:col-span-5 rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold mb-2">Incoming Requests ({incoming.length})</h2>
              {incoming.length === 0 ? (
                <p className="text-xs text-[#55635B] dark:text-[#9AA89F]">No pending incoming requests.</p>
              ) : (
                <ul className="divide-y divide-[#EFF2EC] dark:divide-[#222E27]">
                  {incoming.map((req) => (
                    <li key={req.id} className="py-2.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void openProfileByUid(req.fromUid)}
                        className="text-sm font-medium hover:underline text-left"
                      >
                        @{req.fromUsername}
                      </button>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRespond(req, true)}
                          aria-label={`Accept ${req.fromUsername}`}
                          className="px-2.5 py-1.5 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Check size={13} /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRespond(req, false)}
                          aria-label={`Reject ${req.fromUsername}`}
                          className="p-1.5 rounded-lg border border-[#CFD8CB] dark:border-[#314138]"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-3 border-t border-[#E7ECE5] dark:border-[#24312A]">
              <h3 className="text-sm font-semibold mb-2">Outgoing ({outgoing.length})</h3>
              {outgoing.length === 0 ? (
                <p className="text-xs text-[#55635B] dark:text-[#9AA89F]">No outgoing friend requests.</p>
              ) : (
                <ul className="divide-y divide-[#EFF2EC] dark:divide-[#222E27]">
                  {outgoing.map((req) => (
                    <li key={req.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => void openProfileByUid(req.toUid)}
                        className="text-[#55635B] dark:text-[#9AA89F] hover:underline"
                      >
                        Waiting for @{req.toUsername}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCancelOutgoing(req)}
                        className="text-rose-600 dark:text-rose-400 font-semibold hover:underline"
                      >
                        Cancel
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Discover Players */}
      <section className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-base font-semibold">Discover IND Chess Players</h2>
            <p className="text-xs text-[#55635B] dark:text-[#9AA89F]">
              Click any player to inspect their profile, add them as a friend, or challenge them to a match.
            </p>
          </div>
          {loading && <Loader2 size={16} className="animate-spin text-[#55635B]" />}
        </div>
        {discoverPlayers.length === 0 ? (
          <p className="text-xs text-[#55635B] dark:text-[#9AA89F] py-4">
            No other active accounts found yet. Share IND Chess with friends to start connecting.
          </p>
        ) : (
          <ul className="divide-y divide-[#EFF2EC] dark:divide-[#222E27]">
            {discoverPlayers.slice(0, 12).map((u) => renderPlayerRow(u))}
          </ul>
        )}
      </section>

      {/* Public Player Profile Modal */}
      {selectedPlayer && (
        <PlayerProfileModal
          player={selectedPlayer}
          currentUid={profile?.uid}
          {...getRelationship(selectedPlayer.uid)}
          onClose={() => setSelectedPlayer(null)}
          onAddFriend={handleAddFriend}
          onAcceptRequest={(req) => handleRespond(req, true)}
          onRejectRequest={(req) => handleRespond(req, false)}
          onCancelRequest={handleCancelOutgoing}
          onRemoveFriend={handleRemoveFriend}
          onChallenge={(player, opts) => handleChallengePlayer(player, opts)}
        />
      )}
    </div>
  );
}
