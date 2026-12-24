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
  UserRound,
} from 'lucide-react';
import profileBanner from '../assets/images/profile_banner_1797851733987.jpg';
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
import { RankShareCardButton } from '../components/RankShareCardButton';
import { PlayerStatsPanel } from '../components/PlayerStatsPanel';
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
  const [bannerImgFailed, setBannerImgFailed] = useState(false);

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
      <div className="max-w-3xl mx-auto space-y-6 ind-stagger">
        <section className="ind-photo-banner rounded-2xl p-7 sm:p-10 text-center sm:text-left">
          {!bannerImgFailed && (
            <img
              src={profileBanner}
              alt=""
              aria-hidden="true"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setBannerImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-[75%_50%] ind-hero-photo pointer-events-none select-none"
            />
          )}
          <div className="absolute inset-0 ind-photo-banner-scrim pointer-events-none" />

          <div className="relative z-10 max-w-xl space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.18em] uppercase text-[#F2CF6C]">
              <UserRound size={14} />
              <span>Club Membership</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#FAF5E8] leading-tight">
              Your IND Chess Profile
            </h1>
            <div className="ind-brass-rule w-28 mx-auto sm:mx-0" aria-hidden="true" />
            <p className="text-sm text-[#E4DEC9]/90 leading-relaxed">
              Sign in with Google to claim a unique handle, track your ELO rating across devices, earn club milestones, and play rated online matches.
            </p>
            <div className="pt-2 flex flex-wrap justify-center sm:justify-start gap-3">
              <button
                type="button"
                onClick={() => void handleGoogleLogin()}
                className="ind-cta-brass px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
              >
                Continue with Google
              </button>
              <button
                type="button"
                onClick={() => setPage('Play')}
                className="px-4 py-2.5 rounded-xl border border-[#E8C563]/40 bg-[#0A1A14]/60 hover:bg-[#133025]/80 text-[#F7F1DF] text-sm font-semibold backdrop-blur-md transition-colors cursor-pointer"
              >
                Play as guest
              </button>
            </div>
          </div>
        </section>

        {/* Guest Career Overview Card */}
        <section
          data-testid="profile-overview-card"
          className="rounded-2xl border border-[#DFDDD5] dark:border-[#242930] bg-white dark:bg-[#0D1C16]/90 ind-glass-card ind-spotlight p-5 sm:p-6 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[#141518] dark:text-[#F6F1E4]">
              Profile Overview
            </h2>
            <span className="text-[11px] font-mono-num uppercase tracking-wider text-[#60656E] dark:text-[#C8B98B]">
              Local Stats
            </span>
          </div>
          <div className="ind-brass-rule" aria-hidden="true" />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-5 pt-1">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#A9B5AE]">
                Highest Win Streak
              </div>
              <div className="font-mono-num text-2xl font-bold text-[#9B7210] dark:text-[#F2CF6C] inline-flex items-center gap-1.5 mt-1">
                <Flame size={17} /> {highestWinStreak}
              </div>
              <div className="text-xs text-[#60656E] dark:text-[#98A69E] font-mono-num">
                Current {activeWinStreak}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#A9B5AE]">
                Matches Won
              </div>
              <div className="font-mono-num text-2xl font-bold text-[#141518] dark:text-[#F6F1E4] mt-1">
                {localWinStreak.wins}
              </div>
              <div className="text-xs text-[#60656E] dark:text-[#98A69E] font-mono-num">
                {localWinStreak.games} played
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#A9B5AE]">
                Puzzles Solved
              </div>
              <div className="font-mono-num text-2xl font-bold text-[#176849] dark:text-[#4EC290] mt-1">
                {puzzleProgress.solvedIds.length}
              </div>
              <div className="text-xs text-[#60656E] dark:text-[#98A69E] font-mono-num">
                Best {dailyPuzzleStatus.bestStreak}d daily
              </div>
            </div>
          </div>
        </section>

        {/* Daily Puzzle Streak Card for Guest Profile */}
        <section
          data-testid="profile-daily-streak-card"
          className="rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card ind-spotlight p-5 sm:p-6 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarCheck2 size={18} className="text-[#A87B16] dark:text-[#F2CF6C]" />
              <h2 className="font-display text-lg font-semibold text-[#141518] dark:text-[#F6F1E4]">
                Daily Puzzle Streak
              </h2>
            </div>
            <span className="font-mono-num text-sm font-bold text-[#9B7210] dark:text-[#F2CF6C] inline-flex items-center gap-1">
              <Flame size={15} /> {dailyPuzzleStatus.effectiveStreak}d
            </span>
          </div>
          {dailyPuzzleStatus.completedToday ? (
            <p className="text-xs sm:text-sm text-[#52555E] dark:text-[#B6C2BA]">
              Today’s daily puzzle is completed. Next reward scales with consecutive days.
            </p>
          ) : (
            <div className="text-xs sm:text-sm text-[#52555E] dark:text-[#B6C2BA] flex flex-wrap items-center gap-1.5">
              <span>Solve today’s daily puzzle to earn</span>
              <span className="inline-flex items-center gap-1 font-mono-num font-bold text-[#9B7210] dark:text-[#F2CF6C]">
                <CoinIcon size={13} /> +{dailyPuzzleStatus.nextBonus.coins}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num font-bold text-[#0284C7] dark:text-[#38BDF8]">
                <GemIcon size={13} /> +{dailyPuzzleStatus.nextBonus.gems}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num font-bold text-[#176849] dark:text-[#4EC290]">
                <ExpIcon size={13} /> +{dailyPuzzleStatus.nextBonus.exp} EXP
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs font-mono-num text-[#52555E] dark:text-[#98A69E]">
              Best: {dailyPuzzleStatus.bestStreak}d · Solved: {puzzleProgress.solvedIds.length}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <RankShareCardButton
                displayName="Guest Player"
                username="guest"
                rating={400}
                highestRating={400}
                wins={localWinStreak.wins}
                losses={Math.max(0, localWinStreak.games - localWinStreak.wins)}
                draws={0}
                puzzlesSolved={puzzleProgress.solvedIds.length}
                puzzleRating={puzzleProgress.rating}
                onNotify={notify}
              />
              <button
                type="button"
                onClick={() => setPage('Puzzles')}
                className="ind-cta-brass inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                <CalendarCheck2 size={13} />
                {dailyPuzzleStatus.completedToday ? 'View Puzzles' : 'Play Daily Puzzle'}
              </button>
            </div>
          </div>
        </section>

        <PlayerStatsPanel
          localGames={localGames}
          puzzleAttempts={puzzleProgress.attempts}
          currentRating={400}
        />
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
    <div className="space-y-6 ind-stagger">
      {/* Header Identity Hero Card */}
      <section className="ind-photo-banner rounded-2xl p-6 sm:p-7">
        {!bannerImgFailed && (
          <img
            src={profileBanner}
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setBannerImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-[75%_45%] ind-hero-photo pointer-events-none select-none"
          />
        )}
        <div className="absolute inset-0 ind-photo-banner-scrim pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            <div className="rounded-2xl p-0.5 bg-gradient-to-br from-[#F2CF6C]/80 via-[#D49F24]/40 to-transparent shadow-lg shrink-0">
              <AvatarDisplay
                avatar={profile.avatar}
                alt={profile.displayName}
                sizeClass="w-16 h-16 sm:w-[72px] sm:h-[72px]"
                textClass="text-3xl"
              />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FAF5E8] flex items-center gap-2 flex-wrap">
                <span className="truncate">{profile.displayName}</span>
                {profile.verified && <VerifiedBadge size={22} />}
                {profile.creatorTick && <CreatorBadge size={22} />}
              </h1>
              <div className="text-xs sm:text-sm text-[#D7CEB3] flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className="font-mono-num inline-flex items-center gap-1 text-[#F2CF6C]">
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
                <p className="text-sm text-[#EAE4D1]/90 mt-2 max-w-xl leading-relaxed">
                  {profile.bio}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-5 rounded-xl border border-[#E8C563]/25 bg-[#081611]/70 backdrop-blur-md px-5 py-3.5 shrink-0">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[#C8BFA2]">Rating</div>
              <div className="font-mono-num text-xl font-semibold text-[#F2CF6C]">
                {profile.rating}
              </div>
              <div className="text-[11px] text-[#C8BFA2] font-mono-num">Peak {profile.highestRating}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[#C8BFA2]">Record</div>
              <div className="font-mono-num text-xl font-semibold text-[#FAF5E8]">
                {profile.wins}-{profile.losses}-{profile.draws}
              </div>
              <div className="text-[11px] text-[#C8BFA2] font-mono-num">{winRate}% score</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[#C8BFA2]">Puzzles</div>
              <div className="font-mono-num text-xl font-semibold text-[#FAF5E8]">
                {profile.puzzleRating}
              </div>
              <div className="text-[11px] text-[#C8BFA2] font-mono-num">
                {profile.puzzlesSolved} solved · {dailyPuzzleStatus.effectiveStreak}d
              </div>
            </div>
            <button
              type="button"
              data-testid="profile-friends-counter"
              onClick={() => setPage('Friends')}
              className="text-left group focus:outline-none cursor-pointer"
            >
              <div className="text-[11px] uppercase tracking-wider text-[#C8BFA2] group-hover:text-[#F2CF6C] transition-colors">
                Friends
              </div>
              <div className="font-mono-num text-xl font-semibold text-[#FAF5E8]">
                {friendsCount}
              </div>
              <div className="text-[11px] text-[#F2CF6C] group-hover:underline">
                {pendingFriendReqCount > 0 ? `${pendingFriendReqCount} pending` : 'View friends'}
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Career Overview Strip (Highest ELO, Win Streaks, Win Rate, Puzzles & Lessons) */}
      <section
        data-testid="profile-overview-card"
        className="rounded-2xl border border-[#DFDDD5] dark:border-[#242930] bg-white dark:bg-[#0D1C16]/90 ind-glass-card ind-spotlight p-5 sm:p-6 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#141518] dark:text-[#F6F1E4]">
              Profile Overview
            </h2>
            <span className="text-xs text-[#60656E] dark:text-[#C8B98B] font-mono-num">
              {profile.gamesPlayed} rated games · {completedLessons.length} lessons completed
            </span>
          </div>
          <RankShareCardButton
            displayName={profile.displayName}
            username={profile.username}
            rating={profile.rating}
            highestRating={profile.highestRating}
            wins={profile.wins}
            losses={profile.losses}
            draws={profile.draws}
            puzzlesSolved={profile.puzzlesSolved}
            puzzleRating={profile.puzzleRating}
            onNotify={notify}
          />
        </div>

        <div className="ind-brass-rule" aria-hidden="true" />

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-1">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#60656E] dark:text-[#A9B5AE]">
              Highest ELO
            </div>
            <div className="font-mono-num text-xl font-bold text-[#9B7210] dark:text-[#F2CF6C] mt-0.5">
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
            <div className="font-mono-num text-xl font-bold text-[#8F6A00] dark:text-[#DFB247] inline-flex items-center gap-1 mt-0.5">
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

      <PlayerStatsPanel
        localGames={localGames}
        puzzleAttempts={puzzleProgress.attempts}
        currentRating={profile.rating}
        playerName={profile.displayName}
      />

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
            className="rounded-2xl border border-[#DFB247]/60 bg-white dark:bg-[#0D1C16]/88 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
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
                <strong className="inline-flex items-center gap-1 text-[#9E7412] dark:text-[#DFB247]">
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
                <div className="font-mono-num text-xs font-bold text-[#9E7412] dark:text-[#DFB247]">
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
                  className="ind-cta-brass min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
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
        className="rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card ind-spotlight p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarCheck2 size={17} className="text-[#A87B16] dark:text-[#F2CF6C] shrink-0" />
            <h2 className="font-display text-base font-semibold text-[#141518] dark:text-[#F6F1E4]">
              Daily Puzzle Streak · {dailyPuzzleStatus.nextBonus.tierLabel}
            </h2>
          </div>
          <p className="text-xs text-[#52555E] dark:text-[#B6C2BA]">
            {dailyPuzzleStatus.completedToday
              ? 'Today’s Daily Puzzle bonus is claimed. Solve tomorrow UTC to keep your streak climbing.'
              : dailyPuzzleStatus.atRisk
                ? `Your ${dailyPuzzleStatus.effectiveStreak}-day streak is ready to extend today for bigger rewards.`
                : 'Complete today’s Daily Puzzle to start your streak and unlock bonus Coins, Gems, and EXP.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 shrink-0">
          <div>
            <div className="text-[11px] text-[#52555E] dark:text-[#98A69E]">Active / Best</div>
            <div className="font-mono-num text-sm font-bold text-[#141518] dark:text-[#F6F1E4] inline-flex items-center gap-1">
              <Flame size={14} className="text-amber-500" />
              {dailyPuzzleStatus.effectiveStreak}d / {dailyPuzzleStatus.bestStreak}d
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#52555E] dark:text-[#98A69E]">
              {dailyPuzzleStatus.completedToday ? 'Earned Today' : 'Today’s Bonus'}
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs font-bold mt-0.5">
              <span className="inline-flex items-center gap-1 text-[#9B7210] dark:text-[#F2CF6C]">
                <CoinIcon size={13} /> +{dailyPuzzleStatus.nextBonus.coins}
              </span>
              <span className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#38BDF8]">
                <GemIcon size={13} /> +{dailyPuzzleStatus.nextBonus.gems}
              </span>
              <span className="inline-flex items-center gap-1 text-[#176849] dark:text-[#4EC290]">
                <ExpIcon size={13} /> +{dailyPuzzleStatus.nextBonus.exp}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPage('Puzzles')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
              dailyPuzzleStatus.completedToday
                ? 'ind-btn-glass'
                : 'ind-cta-brass'
            }`}
          >
            <CalendarCheck2 size={13} />
            {dailyPuzzleStatus.completedToday ? 'View Puzzles' : 'Play Daily Puzzle'}
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Edit Profile + Change Username */}
        <div className="lg:col-span-7 space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Edit3 size={16} className="text-[#9E7412] dark:text-[#DFB247]" />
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
                  className="accent-[#DFB247]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
                <span>Show friends list visibility on profile</span>
                <input
                  type="checkbox"
                  checked={showFriendsPublicly}
                  onChange={(e) => setShowFriendsPublicly(e.target.checked)}
                  className="accent-[#DFB247]"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="ind-cta-brass inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              {savingProfile && <Loader2 size={15} className="animate-spin" />}
              Save profile changes
            </button>
          </form>

          {/* Username Change with 14-day Cooldown */}
          <form
            onSubmit={handleChangeUsername}
            className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-[#9E7412] dark:text-[#DFB247]" />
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
                className="text-xs font-semibold text-[#9E7412] dark:text-[#DFB247] hover:underline"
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
                className="flex-1 px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#0A1712] text-sm disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!usernameCooldown.allowed || savingUsername || !newUsername.trim()}
                className="px-4 py-2 rounded-lg border border-[#DFB247] text-[#9E7412] dark:text-[#DFB247] text-sm font-semibold hover:bg-[#DFB247]/10 disabled:opacity-40 whitespace-nowrap"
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

          <div className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Award size={16} className="text-[#9E7412] dark:text-[#DFB247]" />
              <h2 className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
                Milestones
              </h2>
            </div>
            <ul className="divide-y divide-[#ECECE8] dark:divide-[#D8B24C]/12">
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

          <div className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
                Recent local games
              </h2>
              <button
                type="button"
                onClick={() => setPage('History')}
                className="text-xs font-semibold text-[#9E7412] dark:text-[#DFB247] hover:underline"
              >
                Full history
              </button>
            </div>
            {localGames.length === 0 ? (
              <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                Play a match to see instant replay links here.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECECE8] dark:divide-[#D8B24C]/12">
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
                      className="text-xs font-semibold text-[#9E7412] dark:text-[#DFB247] hover:underline shrink-0"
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
