import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CalendarCheck2,
  CheckCircle2,
  Edit3,
  Flame,
  Globe,
  Loader2,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react';
import type { Timestamp } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { changeUserUsername, updateUserProfile } from '../lib/authService';
import {
  canChangeUsername,
  canClaimOfficialHandle,
  OFFICIAL_HANDLE,
  validateUsername,
} from '../chess/validation';
import { calculateWinRate } from '../chess/elo';
import { computeLocalWinStreak } from '../chess/winStreak';
import { fetchWinStreakLeaderboard } from '../lib/socialService';
import { AVATAR_PRESETS, COUNTRIES, type AvatarModerationStatus } from '../chess/types';
import { canClaimCreatorMonthlyStipend, getNextCreatorClaimDateText } from '../chess/creatorTick';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { CreatorBadge } from '../components/CreatorBadge';
import { AvatarDisplay } from '../components/AvatarDisplay';
import { AvatarPicker } from '../components/AvatarPicker';
import { QrCodeCard } from '../components/QrCodeCard';
import { CoinIcon, ExpIcon, GemIcon } from '../components/CurrencyIcons';

export function ProfilePage() {
  const {
    firebaseUser,
    profile,
    localGames,
    puzzleProgress,
    dailyPuzzleStatus,
    completedLessons,
    friendsCount,
    pendingFriendReqCount,
    handleGoogleLogin,
    refreshProfile,
    claimCreatorStipend,
    notify,
    setPage,
    openGameInAnalysis,
  } = useApp();

  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [avatar, setAvatar] = useState(profile?.avatar ?? AVATAR_PRESETS[0].id);
  const [avatarModerationStatus, setAvatarModerationStatus] = useState<AvatarModerationStatus>(
    profile?.avatarModerationStatus ?? 'approved',
  );
  const [country, setCountry] = useState(profile?.country ?? 'IN');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [claimingCreator, setClaimingCreator] = useState(false);
  const [showFriendsPublicly, setShowFriendsPublicly] = useState(profile?.showFriendsPublicly ?? true);
  const [allowChallenges, setAllowChallenges] = useState(profile?.allowChallenges ?? true);
  const [savingProfile, setSavingProfile] = useState(false);

  const [newUsername, setNewUsername] = useState('');
  const [savingUsername, setSavingUsername] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [cloudStreak, setCloudStreak] = useState<{ currentStreak: number; bestStreak: number } | null>(null);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setAvatar(profile.avatar);
    setAvatarModerationStatus(profile.avatarModerationStatus ?? 'approved');
    setCountry(profile.country);
    setBio(profile.bio);
    setShowFriendsPublicly(profile.showFriendsPublicly);
    setAllowChallenges(profile.allowChallenges);
  }, [profile]);

  useEffect(() => {
    if (!profile) {
      setCloudStreak(null);
      return;
    }
    let active = true;
    void fetchWinStreakLeaderboard()
      .then((rows) => {
        if (!active) return;
        const mine = rows.find((r) => r.uid === profile.uid);
        setCloudStreak(
          mine ? { currentStreak: mine.currentStreak, bestStreak: mine.bestStreak } : null,
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [profile]);

  const localWinStreak = useMemo(
    () => computeLocalWinStreak(localGames, profile?.displayName),
    [localGames, profile?.displayName],
  );
  const highestWinStreak = Math.max(localWinStreak.bestStreak, cloudStreak?.bestStreak ?? 0);
  const activeWinStreak = Math.max(localWinStreak.currentStreak, cloudStreak?.currentStreak ?? 0);

  if (!profile) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#E8B400]/15 flex items-center justify-center text-[#B58900] dark:text-[#E8B400]">
            <UserRound size={26} />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#141518] dark:text-[#F4F5F7]">
            Your IND Chess Profile
          </h1>
          <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] max-w-md mx-auto">
            Sign in with Google to claim a unique handle, track your ELO rating across devices, earn achievements, and play rated online games.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void handleGoogleLogin()}
              className="px-5 py-2.5 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-sm font-bold shadow-[0_2px_0_#A67F00]"
            >
              Continue with Google
            </button>
            <button
              type="button"
              onClick={() => setPage('Play')}
              className="px-4 py-2.5 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-sm font-semibold"
            >
              Play as guest
            </button>
          </div>
        </div>

        {/* Guest Career Overview Card */}
        <section
          data-testid="profile-overview-card"
          className="rounded-2xl border border-[#DFDDD5] dark:border-[#242930] bg-white dark:bg-[#16191D] p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
              Profile Overview
            </h2>
            <span className="text-[11px] font-mono-num text-[#60656E] dark:text-[#969DA9]">
              Local Stats
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-[#EAE8E1] dark:border-[#21262D] pt-3">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#969DA9]">
                Highest Win Streak
              </div>
              <div className="font-mono-num text-xl font-bold text-[#8F6A00] dark:text-[#E5B200] inline-flex items-center gap-1 mt-0.5">
                <Flame size={16} /> {highestWinStreak}
              </div>
              <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
                Current {activeWinStreak}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#969DA9]">
                Matches Won
              </div>
              <div className="font-mono-num text-xl font-bold text-[#141518] dark:text-[#F4F5F7] mt-0.5">
                {localWinStreak.wins}
              </div>
              <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
                {localWinStreak.games} played
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#969DA9]">
                Puzzles Solved
              </div>
              <div className="font-mono-num text-xl font-bold text-[#4E7A45] dark:text-[#78A66C] mt-0.5">
                {puzzleProgress.solvedIds.length}
              </div>
              <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
                Best {dailyPuzzleStatus.bestStreak}d daily
              </div>
            </div>
          </div>
        </section>

        {/* Daily Puzzle Streak Card for Guest Profile */}
        <section
          data-testid="profile-daily-streak-card"
          className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarCheck2 size={18} className="text-[#E8B400]" />
              <h2 className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
                Daily Puzzle Streak
              </h2>
            </div>
            <span className="font-mono-num text-sm font-bold text-[#B58900] dark:text-[#E8B400] inline-flex items-center gap-1">
              <Flame size={15} /> {dailyPuzzleStatus.effectiveStreak}d
            </span>
          </div>
          {dailyPuzzleStatus.completedToday ? (
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Today’s daily puzzle is completed. Next reward scales with consecutive days.
            </p>
          ) : (
            <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] flex flex-wrap items-center gap-1.5">
              <span>Solve today's daily puzzle to earn</span>
              <span className="inline-flex items-center gap-1 font-mono-num font-bold text-[#B58900] dark:text-[#E8B400]">
                <CoinIcon size={13} /> +{dailyPuzzleStatus.nextBonus.coins}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num font-bold text-[#0284C7] dark:text-[#38BDF8]">
                <GemIcon size={13} /> +{dailyPuzzleStatus.nextBonus.gems}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num font-bold text-emerald-600 dark:text-emerald-400">
                <ExpIcon size={13} /> +{dailyPuzzleStatus.nextBonus.exp} EXP
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs font-mono-num text-[#52555E] dark:text-[#8E93A0]">
              Best: {dailyPuzzleStatus.bestStreak}d · Solved: {puzzleProgress.solvedIds.length}
            </span>
            <button
              type="button"
              onClick={() => setPage('Puzzles')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00]"
            >
              <Sparkles size={13} />
              {dailyPuzzleStatus.completedToday ? 'View Puzzles' : 'Play Daily Puzzle'}
            </button>
          </div>
        </section>
      </div>
    );
  }

  const allowOfficialHandle = Boolean(
    firebaseUser?.emailVerified && canClaimOfficialHandle(firebaseUser.email),
  );
  const tsChanged = profile.usernameChangedAt as Timestamp | undefined;
  const lastUsernameMs = tsChanged && typeof tsChanged.toMillis === 'function' ? tsChanged.toMillis() : 0;
  const usernameCooldown = allowOfficialHandle
    ? { allowed: true, daysRemaining: 0 }
    : canChangeUsername(lastUsernameMs);
  const createdTs = profile.createdAt as Timestamp | undefined;
  const joinDate =
    createdTs && typeof createdTs.toMillis === 'function'
      ? new Date(createdTs.toMillis()).toLocaleDateString(undefined, {
          month: 'long',
          year: 'numeric',
        })
      : 'Member';

  const winRate = calculateWinRate(profile.wins, profile.losses, profile.draws);
  const countryName = COUNTRIES.find((c) => c.code === profile.country)?.name ?? profile.country;

  const achievements = [
    {
      id: 'ach-first-win',
      title: 'First Victory',
      desc: 'Win a rated or unrated match.',
      earned: profile.wins >= 1 || localGames.some((g) => g.result === '1-0'),
    },
    {
      id: 'ach-tactician',
      title: 'Tactician',
      desc: 'Solve 5 verified chess puzzles.',
      earned: Math.max(profile.puzzlesSolved, puzzleProgress.solvedIds.length) >= 5,
    },
    {
      id: 'ach-scholar',
      title: 'Chess Scholar',
      desc: 'Complete 3 interactive lessons.',
      earned: completedLessons.length >= 3,
    },
    {
      id: 'ach-daily-streak',
      title: 'Daily Tactician',
      desc: 'Build a 3-day Daily Puzzle streak.',
      earned: dailyPuzzleStatus.bestStreak >= 3,
    },
    {
      id: 'ach-club',
      title: 'Club Contender',
      desc: 'Reach 1300 ELO or play 10 games.',
      earned: profile.highestRating >= 1300 || profile.gamesPlayed >= 10,
    },
  ];

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingProfile(true);
    try {
      await updateUserProfile(profile.uid, {
        displayName,
        avatar,
        avatarModerationStatus,
        country,
        bio,
        showFriendsPublicly,
        allowChallenges,
      });
      await refreshProfile();
      notify('Profile updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangeUsername(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setUsernameError(null);
    const localCheck = validateUsername(newUsername, { allowOfficialHandle });
    if (!localCheck.valid) {
      setUsernameError(localCheck.error || 'Invalid username.');
      return;
    }
    setSavingUsername(true);
    try {
      const updated = await changeUserUsername(
        profile,
        newUsername,
        firebaseUser?.email,
        firebaseUser?.emailVerified,
      );
      await refreshProfile();
      setNewUsername('');
      notify(`Username updated to @${updated}.`, 'success');
    } catch (err) {
      setUsernameError(err instanceof Error ? err.message : 'Unable to change username.');
    } finally {
      setSavingUsername(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Identity Card */}
      <section className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <AvatarDisplay
              avatar={profile.avatar}
              alt={profile.displayName}
              sizeClass="w-16 h-16"
              textClass="text-3xl"
            />
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#141518] dark:text-[#F4F5F7] flex items-center gap-2 flex-wrap">
                <span>{profile.displayName}</span>
                {profile.verified && <VerifiedBadge size={22} />}
                {profile.creatorTick && <CreatorBadge size={22} />}
              </h1>
              <div className="text-xs sm:text-sm text-[#52555E] dark:text-[#9CA3AF] flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className="font-mono-num inline-flex items-center gap-1">
                  @{profile.username}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Globe size={13} /> {countryName}
                </span>
                <span aria-hidden="true">·</span>
                <span>Joined {joinDate}</span>
              </div>
              {profile.bio && (
                <p className="text-sm text-[#39463F] dark:text-[#BAC6BD] mt-2 max-w-xl">
                  {profile.bio}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 border-t sm:border-t-0 pt-4 sm:pt-0 border-[#E2E8F0] dark:border-[#22252E]">
            <div>
              <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">Rating</div>
              <div className="font-mono-num text-xl font-semibold text-[#141518] dark:text-[#F4F5F7]">
                {profile.rating}
              </div>
              <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">Peak {profile.highestRating}</div>
            </div>
            <div>
              <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">Record</div>
              <div className="font-mono-num text-xl font-semibold text-[#141518] dark:text-[#F4F5F7]">
                {profile.wins}-{profile.losses}-{profile.draws}
              </div>
              <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">{winRate}% score</div>
            </div>
            <div>
              <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">Puzzles</div>
              <div className="font-mono-num text-xl font-semibold text-[#141518] dark:text-[#F4F5F7]">
                {profile.puzzleRating}
              </div>
              <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                {profile.puzzlesSolved} solved · {dailyPuzzleStatus.effectiveStreak}d streak
              </div>
            </div>
            <button
              type="button"
              data-testid="profile-friends-counter"
              onClick={() => setPage('Friends')}
              className="text-left group focus:outline-none"
            >
              <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] group-hover:text-[#B58900] dark:group-hover:text-[#E8B400]">
                Friends
              </div>
              <div className="font-mono-num text-xl font-semibold text-[#141518] dark:text-[#F4F5F7]">
                {friendsCount}
              </div>
              <div className="text-xs text-[#B58900] dark:text-[#E8B400] group-hover:underline">
                {pendingFriendReqCount > 0 ? `${pendingFriendReqCount} pending` : 'View friends'}
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Career Overview Strip (Highest ELO, Win Streaks, Win Rate, Puzzles & Lessons) */}
      <section
        data-testid="profile-overview-card"
        className="rounded-2xl border border-[#DFDDD5] dark:border-[#242930] bg-white dark:bg-[#16191D] p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#141518] dark:text-[#F4F5F7]">
            Profile Overview
          </h2>
          <span className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
            {profile.gamesPlayed} rated games · {completedLessons.length} lessons completed
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 border-t border-[#EAE8E1] dark:border-[#21262D] pt-3.5">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#969DA9]">
              Highest ELO
            </div>
            <div className="font-mono-num text-xl font-bold text-[#8F6A00] dark:text-[#E5B200] mt-0.5">
              {profile.highestRating}
            </div>
            <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
              Current {profile.rating}
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#969DA9]">
              Best Win Streak
            </div>
            <div className="font-mono-num text-xl font-bold text-[#8F6A00] dark:text-[#E5B200] inline-flex items-center gap-1 mt-0.5">
              <Flame size={16} /> {highestWinStreak}
            </div>
            <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
              Active {activeWinStreak}
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#969DA9]">
              Win Rate
            </div>
            <div className="font-mono-num text-xl font-bold text-[#4E7A45] dark:text-[#78A66C] mt-0.5">
              {winRate}%
            </div>
            <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
              {profile.wins}W · {profile.losses}L · {profile.draws}D
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#969DA9]">
              Total Games
            </div>
            <div className="font-mono-num text-xl font-bold text-[#141518] dark:text-[#F4F5F7] mt-0.5">
              {profile.gamesPlayed}
            </div>
            <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
              +{localGames.length} local
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#969DA9]">
              Puzzle Rating
            </div>
            <div className="font-mono-num text-xl font-bold text-[#141518] dark:text-[#F4F5F7] mt-0.5">
              {profile.puzzleRating}
            </div>
            <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
              {Math.max(profile.puzzlesSolved, puzzleProgress.solvedIds.length)} solved
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#969DA9]">
              Best Daily Streak
            </div>
            <div className="font-mono-num text-xl font-bold text-[#141518] dark:text-[#F4F5F7] mt-0.5">
              {Math.max(dailyPuzzleStatus.bestStreak, profile.bestDailyPuzzleStreak ?? 0)}d
            </div>
            <div className="text-xs text-[#60656E] dark:text-[#969DA9] font-mono-num">
              Active {dailyPuzzleStatus.effectiveStreak}d
            </div>
          </div>
        </div>
      </section>

      {/* Gold Content Creator Tick & Monthly 40k Coins / 3k Gems Perks */}
      {profile.creatorTick && (() => {
        const lastClaimMs =
          (profile.lastCreatorClaimAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const canClaimNow = canClaimCreatorMonthlyStipend({
          creatorTick: true,
          lastCreatorClaimMonth: profile.lastCreatorClaimMonth,
          lastCreatorClaimAtMs: lastClaimMs,
        });
        const nextClaimDate = getNextCreatorClaimDateText({
          lastCreatorClaimMonth: profile.lastCreatorClaimMonth,
          lastCreatorClaimAtMs: lastClaimMs,
        });
        return (
          <section
            data-testid="profile-creator-perks-card"
            className="rounded-2xl border border-[#E8B400]/60 bg-white dark:bg-[#161616] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CreatorBadge size={18} />
                <h2 className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
                  IND Chess Content Creator Perks
                </h2>
              </div>
              <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] flex flex-wrap items-center gap-1.5">
                <span>Monthly creator stipend:</span>
                <strong className="inline-flex items-center gap-1 text-[#B58900] dark:text-[#E8B400]">
                  <CoinIcon size={14} /> +40,000 Coins
                </strong>
                <span>&amp;</span>
                <strong className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#38BDF8]">
                  <GemIcon size={14} /> +3,000 Gems
                </strong>
                <span>per month.</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <div>
                <div className="text-[11px] text-[#52555E] dark:text-[#8E93A0]">Next reward</div>
                <div className="font-mono-num text-xs font-bold text-[#B58900] dark:text-[#E8B400]">
                  {nextClaimDate}
                </div>
              </div>
              {canClaimNow && (
                <button
                  type="button"
                  data-testid="claim-creator-stipend-btn"
                  disabled={claimingCreator}
                  onClick={async () => {
                    setClaimingCreator(true);
                    try {
                      await claimCreatorStipend();
                    } finally {
                      setClaimingCreator(false);
                    }
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00] disabled:opacity-50"
                >
                  {claimingCreator ? 'Claiming...' : 'Claim 40k Coins & 3k Gems'}
                </button>
              )}
            </div>
          </section>
        );
      })()}

      {/* Daily Puzzle Streak & Bonus Dashboard Section */}
      <section
        data-testid="profile-daily-streak-card"
        className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarCheck2 size={17} className="text-[#E8B400] shrink-0" />
            <h2 className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
              Daily Puzzle Streak · {dailyPuzzleStatus.nextBonus.tierLabel}
            </h2>
          </div>
          <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
            {dailyPuzzleStatus.completedToday
              ? 'Today’s Daily Puzzle bonus is claimed. Solve tomorrow UTC to keep your streak climbing.'
              : dailyPuzzleStatus.atRisk
                ? `Your ${dailyPuzzleStatus.effectiveStreak}-day streak is ready to extend today for bigger rewards.`
                : 'Complete today’s Daily Puzzle to start your streak and unlock bonus Coins, Gems, and EXP.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 shrink-0">
          <div>
            <div className="text-[11px] text-[#52555E] dark:text-[#8E93A0]">Active / Best</div>
            <div className="font-mono-num text-sm font-bold text-[#141518] dark:text-[#F4F5F7] inline-flex items-center gap-1">
              <Flame size={14} className="text-amber-500" />
              {dailyPuzzleStatus.effectiveStreak}d / {dailyPuzzleStatus.bestStreak}d
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#52555E] dark:text-[#8E93A0]">
              {dailyPuzzleStatus.completedToday ? 'Earned Today' : 'Today’s Bonus'}
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs font-bold mt-0.5">
              <span className="inline-flex items-center gap-1 text-[#B58900] dark:text-[#E8B400]">
                <CoinIcon size={13} /> +{dailyPuzzleStatus.nextBonus.coins}
              </span>
              <span className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#38BDF8]">
                <GemIcon size={13} /> +{dailyPuzzleStatus.nextBonus.gems}
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <ExpIcon size={13} /> +{dailyPuzzleStatus.nextBonus.exp}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPage('Puzzles')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap ${
              dailyPuzzleStatus.completedToday
                ? 'border border-[#D8D8D4] dark:border-[#2C2C2C] text-[#141518] dark:text-[#F4F5F7] hover:border-[#E8B400]'
                : 'bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] shadow-[0_2px_0_#A67F00]'
            }`}
          >
            <Sparkles size={13} />
            {dailyPuzzleStatus.completedToday ? 'View Puzzles' : 'Play Daily Puzzle'}
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Edit Profile + Change Username */}
        <div className="lg:col-span-7 space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Edit3 size={16} className="text-[#B58900] dark:text-[#E8B400]" />
              <h2 className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
                Edit profile
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#52555E] dark:text-[#9CA3AF] mb-1">
                  Display name
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] bg-[#F8F8F6] dark:bg-[#12141A] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52555E] dark:text-[#9CA3AF] mb-1">
                  Country
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] bg-[#F8F8F6] dark:bg-[#12141A] text-sm"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <AvatarPicker
              value={avatar}
              onChange={setAvatar}
              onModerationStatusChange={setAvatarModerationStatus}
              label="Profile photo or emblem"
            />

            <div>
              <label className="block text-xs font-medium text-[#52555E] dark:text-[#9CA3AF] mb-1">
                Bio (max 200 characters)
              </label>
              <textarea
                rows={3}
                maxLength={200}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Favorite openings, club, or chess goals..."
                className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] bg-[#F8F8F6] dark:bg-[#12141A] text-sm resize-none"
              />
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
                <span>Allow direct match challenges from other players</span>
                <input
                  type="checkbox"
                  checked={allowChallenges}
                  onChange={(e) => setAllowChallenges(e.target.checked)}
                  className="accent-[#E8B400]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
                <span>Show friends list visibility on profile</span>
                <input
                  type="checkbox"
                  checked={showFriendsPublicly}
                  onChange={(e) => setShowFriendsPublicly(e.target.checked)}
                  className="accent-[#E8B400]"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-sm font-bold shadow-[0_2px_0_#A67F00] disabled:opacity-50"
            >
              {savingProfile && <Loader2 size={15} className="animate-spin" />}
              Save profile changes
            </button>
          </form>

          {/* Username Change with 14-day Cooldown */}
          <form
            onSubmit={handleChangeUsername}
            className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-[#B58900] dark:text-[#E8B400]" />
              <h2 className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
                Change username
              </h2>
            </div>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              {allowOfficialHandle
                ? `Official admin account: you may claim the reserved ${OFFICIAL_HANDLE} handle immediately.`
                : '3–20 characters (letters, numbers, underscores). Case-insensitive uniqueness is enforced with a 14-day cooldown between changes.'}
            </p>
            {allowOfficialHandle && profile.usernameLower !== 'ind_chess' && (
              <button
                type="button"
                disabled={savingUsername}
                onClick={() => setNewUsername(OFFICIAL_HANDLE)}
                className="text-xs font-semibold text-[#B58900] dark:text-[#E8B400] hover:underline"
              >
                Use official handle: {OFFICIAL_HANDLE}
              </button>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                disabled={!usernameCooldown.allowed || savingUsername}
                placeholder={
                  usernameCooldown.allowed
                    ? 'Enter new username'
                    : `Available in ${usernameCooldown.daysRemaining} day(s)`
                }
                className="flex-1 px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#121212] text-sm disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!usernameCooldown.allowed || savingUsername || !newUsername.trim()}
                className="px-4 py-2 rounded-lg border border-[#E8B400] text-[#B58900] dark:text-[#E8B400] text-sm font-semibold hover:bg-[#E8B400]/10 disabled:opacity-40 whitespace-nowrap"
              >
                {savingUsername ? 'Updating...' : 'Update handle'}
              </button>
            </div>
            {usernameError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{usernameError}</p>
            )}
          </form>
        </div>

        {/* Right: QR Share + Achievements + Recent Games */}
        <div className="lg:col-span-5 space-y-6">
          <QrCodeCard
            title="My Friend Code"
            subtitle="Share your handle or scan this code so friends can search your username in Friends."
            value={`@${profile.username}`}
            badgeText="Player Handle"
            copyLabel="Copy @username"
            copiedLabel="Handle copied"
            compact
            onCopied={() => notify(`Copied @${profile.username}!`, 'success')}
          />

          <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Award size={16} className="text-[#B58900] dark:text-[#E8B400]" />
              <h2 className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
                Milestones
              </h2>
            </div>
            <ul className="divide-y divide-[#ECECE8] dark:divide-[#242424]">
              {achievements.map((a) => (
                <li key={a.id} className="py-3 flex items-start gap-2.5">
                  <CheckCircle2
                    size={16}
                    className={
                      a.earned
                        ? 'text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0'
                        : 'text-[#B5C0B5] dark:text-[#3A4A41] mt-0.5 shrink-0'
                    }
                  />
                  <div>
                    <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
                      {a.title}
                    </div>
                    <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">{a.desc}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
                Recent local games
              </h2>
              <button
                type="button"
                onClick={() => setPage('History')}
                className="text-xs font-semibold text-[#B58900] dark:text-[#E8B400] hover:underline"
              >
                Full history
              </button>
            </div>
            {localGames.length === 0 ? (
              <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                Play a match to see instant replay links here.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECECE8] dark:divide-[#242424]">
                {localGames.slice(0, 4).map((g) => (
                  <li key={g.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">
                        {g.whiteName} vs {g.blackName}
                      </div>
                      <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] font-mono-num">
                        {g.result} · {g.timeControl}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openGameInAnalysis(g.pgn)}
                      className="text-xs font-semibold text-[#B58900] dark:text-[#E8B400] hover:underline shrink-0"
                    >
                      Analyze
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
