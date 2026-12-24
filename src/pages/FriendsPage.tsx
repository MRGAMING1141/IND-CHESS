import { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  Swords,
  Trophy,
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
import { createOnlineRoom, joinRoomByCode } from '../lib/multiplayerService';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { CreatorBadge } from '../components/CreatorBadge';
import { PlayerProfileModal } from '../components/PlayerProfileModal';
import { AvatarDisplay } from '../components/AvatarDisplay';
import { QrCodeCard } from '../components/QrCodeCard';
import { QrScannerModal, type ScannedQrResult } from '../components/QrScannerModal';
import { SwissBracketModal } from '../components/SwissBracketModal';
import { getPlayerSearchStatusLabel, isPlayerOnline } from '../chess/hardening';
import type { FriendRequestDoc, FriendshipDoc, UserPublicProfile } from '../chess/types';

const QUICK_CHALLENGE_CONTROLS = ['1+0', '3+0', '5+0', '10+0', '15+10'] as const;

export function FriendsPage() {
  const {
    profile,
    handleGoogleLogin,
    notify,
    setActiveOnlineGameId,
    setPage,
    pendingFriendUsername,
    setPendingFriendUsername,
    friendsCount,
    pendingFriendReqCount,
    refreshSocialCounts,
  } = useApp();
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<UserPublicProfile[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [discoverPlayers, setDiscoverPlayers] = useState<UserPublicProfile[]>([]);
  const [friends, setFriends] = useState<(FriendshipDoc & { peerProfile?: UserPublicProfile })[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestDoc[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [defaultChallengeTc, setDefaultChallengeTc] = useState<string>('5+0');
  const [selectedPlayer, setSelectedPlayer] = useState<UserPublicProfile | null>(null);
  const [creatingQrChallenge, setCreatingQrChallenge] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [swissOpen, setSwissOpen] = useState(false);
  const [qrChallengeRoom, setQrChallengeRoom] = useState<{
    gameId: string;
    roomCode: string;
    tc: string;
  } | null>(null);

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
      if (profile) {
        void refreshSocialCounts();
      }
    } finally {
      setLoading(false);
    }
  }, [profile, refreshSocialCounts]);

  useEffect(() => {
    void loadSocial();
  }, [loadSocial]);

  // Auto-lookup player when arriving via ?addFriend=USERNAME QR deep link
  useEffect(() => {
    if (!pendingFriendUsername) return;
    const handle = pendingFriendUsername;
    setPendingFriendUsername(null);
    setSearchTerm(handle);
    setSearching(true);
    setHasSearched(true);
    setSearchError(null);
    searchPlayerByUsername(handle)
      .then((found) => {
        setResults(found);
      })
      .catch(() => {
        setResults([]);
        setSearchError('Could not search players right now. Please try again.');
      })
      .finally(() => setSearching(false));
  }, [pendingFriendUsername, setPendingFriendUsername]);

  async function handleGenerate1v1Qr() {
    if (!profile) {
      notify('Sign in with Google to generate a 1v1 challenge QR.', 'info');
      await handleGoogleLogin();
      return;
    }
    setCreatingQrChallenge(true);
    try {
      const { gameId, roomCode } = await createOnlineRoom(profile, {
        mode: 'friend',
        colorChoice: 'random',
        timeControl: defaultChallengeTc,
        rated: false,
        visibility: 'private',
      });
      setQrChallengeRoom({ gameId, roomCode, tc: defaultChallengeTc });
      notify(`Created 1v1 QR room ${roomCode}!`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create 1v1 challenge room.', 'error');
    } finally {
      setCreatingQrChallenge(false);
    }
  }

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
    setSearchError(null);
    try {
      const found = await searchPlayerByUsername(searchTerm);
      setResults(found);
    } catch {
      setResults([]);
      setSearchError('Could not search players right now. Please try again.');
    } finally {
      setSearching(false);
    }
  }

  async function handleQrDetected(result: ScannedQrResult) {
    setScannerOpen(false);
    if (result.kind === 'friend') {
      setSearchTerm(result.username);
      setSearching(true);
      setHasSearched(true);
      setSearchError(null);
      try {
        const found = await searchPlayerByUsername(result.username);
        setResults(found);
        notify(`Scanned @${result.username}`, 'success');
      } catch {
        setResults([]);
        setSearchError('Could not search players right now. Please try again.');
      } finally {
        setSearching(false);
      }
      return;
    }

    if (!profile) {
      notify(`Room code ${result.roomCode} scanned — sign in to join.`, 'info');
      return;
    }
    try {
      const joinedId = await joinRoomByCode(result.roomCode, profile);
      setActiveOnlineGameId(joinedId);
      setPage('Play');
      notify(`Joined room ${result.roomCode}!`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : `Could not join room ${result.roomCode}.`, 'error');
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
    const isSelf = Boolean(profile?.uid && u.uid === profile.uid);
    const statusLabel = getPlayerSearchStatusLabel(u.status, u.isOnline, u.lastSeenAt);
    const isAccountRestricted = statusLabel === 'Suspended' || statusLabel === 'Banned';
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
            <div className="flex items-center gap-1.5 text-sm font-semibold text-[#141518] dark:text-[#F4F5F7] group-hover:text-[#9E7412] dark:group-hover:text-[#DFB247]">
              <span className="truncate">{u.displayName}</span>
              {u.verified && <VerifiedBadge size={15} />}
              {u.creatorTick && <CreatorBadge size={15} />}
              {isSelf && (
                <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#DFB247]/18 text-[#9E7412] dark:text-[#F2CF6C]">
                  You
                </span>
              )}
              <span className="font-mono-num text-xs font-normal text-[#52555E] dark:text-[#9CA3AF]">
                @{u.username}
              </span>
            </div>
            <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] font-mono-num">
              {u.rating} ELO · {u.country} ·{' '}
              <span
                className={
                  statusLabel === 'Online'
                    ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                    : statusLabel === 'Banned'
                      ? 'text-rose-600 dark:text-rose-400 font-medium'
                      : statusLabel === 'Suspended'
                        ? 'text-amber-600 dark:text-amber-400 font-medium'
                        : ''
                }
              >
                {statusLabel}
              </span>
            </div>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedPlayer(u)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 text-xs font-semibold hover:border-[#DFB247]"
          >
            <UserRound size={13} /> Profile
          </button>

          {profile && !isSelf && (
            <>
              {friendship ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <Check size={13} /> Friends
                </span>
              ) : incomingReq ? (
                <button
                  type="button"
                  onClick={() => void handleRespond(incomingReq, true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold"
                >
                  <Check size={13} /> Accept
                </button>
              ) : outgoingReq ? (
                <button
                  type="button"
                  onClick={() => void handleCancelOutgoing(outgoingReq)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]"
                >
                  Sent · Cancel
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isAccountRestricted}
                  onClick={() => void handleAddFriend(u)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DFB247] text-[#9E7412] dark:text-[#DFB247] text-xs font-semibold hover:bg-[#DFB247]/10 disabled:opacity-40"
                >
                  <UserPlus size={13} /> Add friend
                </button>
              )}

              <button
                type="button"
                disabled={u.allowChallenges === false || isAccountRestricted}
                onClick={() => setSelectedPlayer(u)}
                title={
                  isAccountRestricted
                    ? `Player account is ${statusLabel.toLowerCase()}`
                    : u.allowChallenges === false
                      ? 'Player disabled direct match challenges'
                      : `Configure and send challenge to @${u.username}`
                }
                className="ind-cta-brass inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-40 cursor-pointer"
              >
                <Swords size={13} />{' '}
                {isAccountRestricted
                  ? statusLabel
                  : u.allowChallenges === false
                    ? 'Challenges off'
                    : 'Challenge'}
              </button>
            </>
          )}
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-6 ind-stagger">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#B79033]/22 pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#141518] dark:text-[#FAF5E8]">
            Friends &amp; Challenges
          </h1>
          <p className="text-sm text-[#52555E] dark:text-[#B6C2BA] mt-1">
            Search any IND Chess player, inspect their profile, connect as friends, and send instant match challenges.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <span className="text-xs text-[#52555E] dark:text-[#A9B5AE] whitespace-nowrap">
            Quick challenge:
          </span>
          <select
            aria-label="Default challenge time control"
            value={defaultChallengeTc}
            onChange={(e) => setDefaultChallengeTc(e.target.value)}
            className="ind-btn-glass px-2.5 py-1.5 rounded-lg font-mono-num text-xs font-semibold"
          >
            {QUICK_CHALLENGE_CONTROLS.map((tc) => (
              <option key={tc} value={tc}>
                {tc}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="open-swiss-btn"
            onClick={() => setSwissOpen(true)}
            className="ind-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Trophy size={14} className="text-[#9E7412] dark:text-[#DFB247]" />
            Swiss Bracket
          </button>
          <button
            type="button"
            data-testid="scan-qr-btn"
            onClick={() => setScannerOpen(true)}
            className="ind-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Camera size={14} className="text-[#9E7412] dark:text-[#DFB247]" />
            Scan QR
          </button>
          <button
            type="button"
            disabled={creatingQrChallenge}
            onClick={() => void handleGenerate1v1Qr()}
            className="ind-cta-brass inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <QrCode size={14} />
            {creatingQrChallenge ? 'Creating...' : '1v1 QR Challenge'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSocial()}
            title="Refresh friends and online status"
            className="ind-btn-glass inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Friends Summary Counter Strip */}
      <div
        data-testid="friends-counter"
        className="grid grid-cols-3 gap-3"
      >
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card ind-spotlight px-4 py-3.5">
          <div className="text-[11px] uppercase tracking-wider font-medium text-[#52555E] dark:text-[#A9B5AE]">Friends</div>
          <div className="font-mono-num text-2xl font-bold text-[#141518] dark:text-[#FAF5E8] mt-0.5">
            {profile ? friends.length : friendsCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card ind-spotlight px-4 py-3.5">
          <div className="text-[11px] uppercase tracking-wider font-medium text-[#52555E] dark:text-[#A9B5AE]">Online Now</div>
          <div className="font-mono-num text-2xl font-bold text-[#176849] dark:text-[#4EC290] mt-0.5">
            {friends.filter((f) => f.peerProfile && isPlayerOnline(f.peerProfile.isOnline, f.peerProfile.lastSeenAt)).length}
          </div>
        </div>
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card ind-spotlight px-4 py-3.5">
          <div className="text-[11px] uppercase tracking-wider font-medium text-[#52555E] dark:text-[#A9B5AE]">Pending Requests</div>
          <div className="font-mono-num text-2xl font-bold text-[#9B7210] dark:text-[#F2CF6C] mt-0.5">
            {profile ? incoming.length : pendingFriendReqCount}
          </div>
        </div>
      </div>

      {/* My Friend Code & Instant 1v1 Room Code */}
      {(profile || qrChallengeRoom) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {profile && (
            <QrCodeCard
              title="Share Friend Code"
              subtitle="Share your handle or let your friend search this username in Friends to add you."
              value={`@${profile.username}`}
              badgeText="Player Handle"
              copyLabel="Copy @username"
              copiedLabel="Handle copied"
              compact
              onCopied={() => notify(`Copied @${profile.username}!`, 'success')}
            />
          )}
          {qrChallengeRoom && (
            <div className="space-y-2">
              <QrCodeCard
                title={`1v1 Custom Room (${qrChallengeRoom.tc})`}
                subtitle="Share this 6-character code with your friend to enter in the Play lobby."
                value={qrChallengeRoom.roomCode}
                badgeText={`Code ${qrChallengeRoom.roomCode}`}
                copyLabel="Copy room code"
                copiedLabel="Code copied"
                compact
                onCopied={() => notify(`Copied room code ${qrChallengeRoom.roomCode}`, 'success')}
              />
              <button
                type="button"
                onClick={() => {
                  setActiveOnlineGameId(qrChallengeRoom.gameId);
                  setPage('Play');
                }}
                className="w-full py-2.5 rounded-xl bg-[#779952] hover:bg-[#6A8A47] text-white text-xs font-bold"
              >
                Enter 1v1 Match Room ({qrChallengeRoom.roomCode})
              </button>
            </div>
          )}
        </div>
      )}

      {/* Player Search Bar (works for guests too so anyone can search & view profiles) */}
      <form
        onSubmit={handleSearch}
        className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-4 flex gap-2"
      >
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#52555E] dark:text-[#9CA3AF]" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by username or name (e.g. IND_CHESS)..."
            aria-label="Search player username or name"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#0A1712] text-base sm:text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={searching}
          className="px-4 py-2 rounded-lg bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold whitespace-nowrap shrink-0"
        >
          {searching ? 'Searching...' : 'Search'}
        </button>
      </form>

      {/* Search Results */}
      {hasSearched && (
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">
              Search results ({results.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setHasSearched(false);
                setResults([]);
                setSearchError(null);
                setSearchTerm('');
              }}
              className="text-xs text-[#52555E] dark:text-[#9CA3AF] hover:underline"
            >
              Clear
            </button>
          </div>
          {searchError ? (
            <p className="text-xs text-rose-600 dark:text-rose-400 py-3">{searchError}</p>
          ) : results.length === 0 ? (
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] py-3">
              No players matched “{searchTerm}”. Search works for online and offline accounts — try an exact @username.
            </p>
          ) : (
            <ul className="divide-y divide-[#ECECE8] dark:divide-[#D8B24C]/12">
              {results.map((u) => renderPlayerRow(u))}
            </ul>
          )}
        </div>
      )}

      {!profile && (
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Users size={24} className="text-[#DFB247] shrink-0" />
            <div>
              <h2 className="text-base font-semibold">Sign in to add friends and send challenges</h2>
              <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                You can browse profiles below, or sign in with Google to generate QR codes, send friend requests, and create 1v1 match invites.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleGoogleLogin()}
            className="px-4 py-2 rounded-lg bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Continue with Google
          </button>
        </div>
      )}

      {profile && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Friends List */}
          <section className="lg:col-span-7 rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold">Your Friends ({friends.length})</h2>
              {loading && <Loader2 size={16} className="animate-spin text-[#52555E]" />}
            </div>
            {friends.length === 0 ? (
              <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] py-6">
                No friends connected yet. Share your Friend QR code or search by username above.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECECE8] dark:divide-[#D8B24C]/12">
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
                            <span className="truncate group-hover:text-[#9E7412] dark:group-hover:text-[#DFB247]">
                              {peer?.displayName || peerName}
                            </span>
                            {peer?.verified && <VerifiedBadge size={15} />}
                            {peer?.creatorTick && <CreatorBadge size={15} />}
                            <span className="font-mono-num text-xs font-normal text-[#52555E] dark:text-[#9CA3AF]">
                              @{peerName}
                            </span>
                          </div>
                          <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] font-mono-num">
                            {peer
                              ? `${peer.rating} ELO · ${peer.country} · ${
                                  isPlayerOnline(peer.isOnline, peer.lastSeenAt) ? 'Online' : 'Offline'
                                }`
                              : 'IND Chess player'}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void openProfileByUid(peerUid, peer)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 text-xs font-semibold"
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
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold"
                        >
                          <Swords size={13} />
                          Challenge
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${peerName}`}
                          onClick={() => void handleRemoveFriend(f)}
                          className="p-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 text-[#52555E] hover:text-red-500"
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
          <section className="lg:col-span-5 rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold mb-2">Incoming Requests ({incoming.length})</h2>
              {incoming.length === 0 ? (
                <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">No pending incoming requests.</p>
              ) : (
                <ul className="divide-y divide-[#ECECE8] dark:divide-[#D8B24C]/12">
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
                          className="px-2.5 py-1.5 rounded-lg bg-[#DFB247] text-[#111610] text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Check size={13} /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRespond(req, false)}
                          aria-label={`Reject ${req.fromUsername}`}
                          className="p-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-3 border-t border-[#ECECE8] dark:border-[#D8B24C]/15">
              <h3 className="text-sm font-semibold mb-2">Outgoing ({outgoing.length})</h3>
              {outgoing.length === 0 ? (
                <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">No outgoing friend requests.</p>
              ) : (
                <ul className="divide-y divide-[#ECECE8] dark:divide-[#D8B24C]/12">
                  {outgoing.map((req) => (
                    <li key={req.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => void openProfileByUid(req.toUid)}
                        className="text-[#52555E] dark:text-[#9CA3AF] hover:underline"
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
      <section className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-base font-semibold">Discover IND Chess Players</h2>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Click any player to inspect their profile, add them as a friend, or challenge them to a match.
            </p>
          </div>
          {loading && <Loader2 size={16} className="animate-spin text-[#52555E]" />}
        </div>
        {discoverPlayers.length === 0 ? (
          <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] py-4">
            No other players found yet. Share IND Chess with friends to start connecting.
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

      {/* Camera / Screenshot QR Scanner Modal */}
      {scannerOpen && (
        <QrScannerModal
          onClose={() => setScannerOpen(false)}
          onDetected={(res) => void handleQrDetected(res)}
        />
      )}

      {/* Local / Friend Swiss Bracket Generator */}
      {swissOpen && (
        <SwissBracketModal
          onClose={() => setSwissOpen(false)}
          onNotify={notify}
        />
      )}
    </div>
  );
}
