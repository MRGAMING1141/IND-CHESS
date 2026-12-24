import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { sanitizeShortcuts } from '../chess/shortcuts';
import {
  checkIsAdmin,
  ensureOfficialVerifiedBadge,
  ensureUserPrivateSettings,
  fetchUserPrivateSettings,
  fetchUserProfile,
  logoutUser,
  signInWithGoogle,
  updateUserPrivateSettings,
  updateUserProfile,
} from '../lib/authService';
import {
  appendLocalGame,
  applyDailyClaimToWallet,
  clearActiveOnlineGameSession,
  loadActiveOnlineGameSession,
  loadBotStreakStats,
  loadCompletedLessons,
  loadDailyHints,
  loadDailyQuests,
  loadLocalGames,
  loadLocalPrefs,
  loadLocalPuzzleProgress,
  loadOwnedShopItems,
  loadPlayerWallet,
  markLessonCompleted,
  saveActiveOnlineGameSession,
  saveBotStreakStats,
  saveDailyHints,
  saveDailyQuests,
  saveLocalPrefs,
  saveLocalPuzzleProgress,
  saveOwnedShopItems,
  savePlayerWallet,
  loadWeeklyChallenges,
  saveWeeklyChallenges,
  VALID_ANIMATION_PACKS,
  VALID_ANIMATIONS,
  VALID_BOARDS,
  VALID_PIECE_STYLES,
  VALID_SOUND_PACKS,
  type LocalPreferences,
  type LocalPuzzleProgress,
} from '../lib/localStore';
import {
  claimAllQuestsBonus,
  claimQuestReward,
  getQuestStreakSummary,
  recordQuestProgress,
  type DailyQuestId,
  type DailyQuestProgressRecord,
  type QuestEventKind,
  type QuestStreakSummary,
} from '../chess/quests';
import {
  claimWeeklyAllClearBonus,
  claimWeeklyChallenge,
  getWeeklySummary,
  recordWeeklyProgress,
  type WeeklyChallengeId,
  type WeeklyChallengeProgressRecord,
  type WeeklySummary,
} from '../chess/weeklyChallenges';
import {
  attemptUseHint,
  computeDailyHintsStatus,
  getTodayUtcDate,
  HINT_COST_GEMS,
  type DailyHintsStatus,
} from '../chess/hints';
import {
  computeAdaptiveBotProfile,
  DEFAULT_BOT_STREAK_STATS,
  recordBotMatchOutcome,
  type AdaptiveBotProfile,
  type BotMatchOutcome,
  type BotStreakStats,
} from '../chess/adaptiveBot';
import {
  canClaimDailyReward,
  computePlayerLevel,
  estimateBaselineExpFromStats,
  getDailyPuzzleStreakStatus,
  type DailyPuzzleStreakStatus,
  type PlayerLevelInfo,
  type PlayerWallet,
} from '../chess/progression';
import {
  applyEventMultipliers,
  DEFAULT_EVENTS_CONFIG,
  DEFAULT_OWNED_SHOP_ITEMS,
  purchaseShopItem,
  SHOP_ITEMS,
} from '../chess/shop';
import {
  claimCreatorMonthlyStipend,
  cleanupStaleChallengeNotifications,
  fetchActiveEvents,
  fetchNotifications,
  fetchSocialCounts,
} from '../lib/socialService';
import { canClaimCreatorMonthlyStipend } from '../chess/creatorTick';
import { fetchGameById } from '../lib/multiplayerService';
import {
  formatReadableError,
  mergeCloudAndLocalWallet,
  RECONNECT_WINDOW_MS,
  resolveEffectiveCloudPrivateWallet,
} from '../chess/hardening';
import { chessSound } from '../chess/sound';
import { setHapticsEnabled } from '../chess/haptics';
import type {
  ActiveEventsConfig,
  AnimationPackId,
  BoardThemeId,
  LocalGameRecord,
  NotificationDoc,
  PageId,
  PieceAnimationStyle,
  PieceStyleId,
  ReelModePreference,
  ReelSpeedMode,
  SoundPackId,
  ThemeMode,
  UserPrivateSettings,
  UserPublicProfile,
} from '../chess/types';
import type { TicketType } from '../types/tickets';

export interface TicketRouteState {
  view: 'list' | 'new' | 'status' | 'detail';
  ticketId?: string;
  prefillType?: TicketType;
  prefillGameId?: string;
}

function parseTicketRouteFromPath(pathname: string, search: string): {
  isTicketPath: boolean;
  route: TicketRouteState;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);
  const typeParam = params.get('type') as TicketType | null;
  const gameIdParam = params.get('gameId') || undefined;

  if (clean === '/tickets') {
    return { isTicketPath: true, route: { view: 'list' } };
  }
  if (clean === '/ticket' || clean === '/ticket/new') {
    return {
      isTicketPath: true,
      route: {
        view: 'new',
        prefillType:
          typeParam && ['BANNED_APPEAL', 'BUG_REPORT', 'COLLAB', 'DONATION'].includes(typeParam)
            ? typeParam
            : undefined,
        prefillGameId: gameIdParam,
      },
    };
  }
  if (clean === '/ticket/status') {
    return { isTicketPath: true, route: { view: 'status' } };
  }
  if (clean.startsWith('/ticket/')) {
    const id = decodeURIComponent(clean.slice('/ticket/'.length));
    if (id) {
      return { isTicketPath: true, route: { view: 'detail', ticketId: id } };
    }
  }
  return { isTicketPath: false, route: { view: 'list' } };
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface RewardGrant {
  coins?: number;
  gems?: number;
  exp?: number;
}

interface AppContextValue {
  page: PageId;
  setPage: (p: PageId) => void;
  ticketRoute: TicketRouteState;
  navigateTicket: (
    path: string,
    opts?: { ticketId?: string; prefillType?: TicketType; prefillGameId?: string },
  ) => void;
  activeOnlineGameId: string | null;
  setActiveOnlineGameId: (id: string | null) => void;
  analysisPgn: string;
  setAnalysisPgn: (pgn: string) => void;
  pendingFriendUsername: string | null;
  setPendingFriendUsername: (u: string | null) => void;
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserPublicProfile | null;
  privateSettings: UserPrivateSettings | null;
  needsOnboarding: boolean;
  isAdmin: boolean;
  isNetworkOnline: boolean;
  notifications: NotificationDoc[];
  unreadCount: number;
  friendsCount: number;
  pendingFriendReqCount: number;
  refreshNotifications: () => Promise<void>;
  refreshSocialCounts: () => Promise<void>;
  prefs: LocalPreferences;
  localGames: LocalGameRecord[];
  puzzleProgress: LocalPuzzleProgress;
  completedLessons: string[];
  botStats: BotStreakStats;
  adaptiveBot: AdaptiveBotProfile;
  effectiveUserElo: number;
  wallet: PlayerWallet;
  levelInfo: PlayerLevelInfo;
  dailyClaimAvailable: boolean;
  dailyPuzzleStatus: DailyPuzzleStreakStatus;
  ownedShopItems: string[];
  activeEvents: ActiveEventsConfig;
  refreshEvents: () => Promise<void>;
  buyShopItem: (itemId: string) => { ok: boolean; message: string };
  equipShopItem: (itemId: string) => void;
  grantReward: (reward: RewardGrant) => void;
  claimDailyReward: () => boolean;
  claimCreatorStipend: () => Promise<boolean>;
  toast: ToastMessage | null;
  notify: (text: string, tone?: 'info' | 'success' | 'error') => void;
  handleGoogleLogin: () => Promise<void>;
  handleLogout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfileDirect: (p: UserPublicProfile) => void;
  updatePreferences: (patch: Partial<LocalPreferences>) => void;
  saveLocalGame: (rec: LocalGameRecord) => void;
  updateLocalPuzzles: (next: LocalPuzzleProgress) => void;
  completeLesson: (lessonId: string) => void;
  recordBotResult: (outcome: BotMatchOutcome, botElo: number) => void;
  resetBotStreak: () => void;
  openGameInAnalysis: (pgn: string) => void;
  dailyHintsStatus: DailyHintsStatus;
  requestPaidHint: () => { ok: boolean; reason?: string; hintsRemainingAfter?: number };
  dailyPuzzleRequested: boolean;
  openDailyPuzzle: () => void;
  consumeDailyPuzzleRequest: () => void;
  dailyQuests: DailyQuestProgressRecord;
  questStreakSummary: QuestStreakSummary;
  recordQuestEvent: (event: QuestEventKind) => void;
  claimDailyQuest: (questId: DailyQuestId) => boolean;
  claimDailyQuestBonus: () => boolean;
  weeklyChallenges: WeeklyChallengeProgressRecord;
  weeklySummary: WeeklySummary;
  claimWeeklyChallengeItem: (id: WeeklyChallengeId) => boolean;
  claimWeeklyBonus: () => boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const initialTicketUrl =
    typeof window !== 'undefined'
      ? parseTicketRouteFromPath(window.location.pathname, window.location.search)
      : { isTicketPath: false, route: { view: 'list' as const } };

  const initialIsAdminPath =
    typeof window !== 'undefined' &&
    window.location.pathname.replace(/\/+$/, '') === '/admin';

  const [page, setPageState] = useState<PageId>(() =>
    initialTicketUrl.isTicketPath ? 'Tickets' : initialIsAdminPath ? 'Admin' : 'Home',
  );
  const [ticketRoute, setTicketRoute] = useState<TicketRouteState>(initialTicketUrl.route);
  const [activeOnlineGameId, setActiveOnlineGameIdState] = useState<string | null>(null);
  const [analysisPgn, setAnalysisPgn] = useState(
    '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Nce7 11. O-O O-O',
  );
  const [pendingFriendUsername, setPendingFriendUsername] = useState<string | null>(null);
  const [dailyPuzzleRequested, setDailyPuzzleRequested] = useState(false);

  const setPage = useCallback((nextPage: PageId) => {
    setPageState(nextPage);
    if (typeof window !== 'undefined') {
      const currPath = window.location.pathname;
      if (nextPage === 'Tickets') {
        if (!currPath.startsWith('/ticket')) {
          window.history.pushState({}, '', '/tickets');
          setTicketRoute({ view: 'list' });
        }
      } else if (nextPage === 'Admin') {
        if (currPath !== '/admin') {
          window.history.pushState({}, '', '/admin');
        }
      } else if (currPath.startsWith('/ticket') || currPath === '/admin') {
        window.history.pushState({}, '', '/');
      }
    }
  }, []);

  const navigateTicket = useCallback(
    (
      path: string,
      opts?: { ticketId?: string; prefillType?: TicketType; prefillGameId?: string },
    ) => {
      let targetUrl = path;
      if (opts?.prefillType || opts?.prefillGameId) {
        const sp = new URLSearchParams();
        if (opts.prefillType) sp.set('type', opts.prefillType);
        if (opts.prefillGameId) sp.set('gameId', opts.prefillGameId);
        targetUrl = `${path}?${sp.toString()}`;
      }
      if (typeof window !== 'undefined') {
        window.history.pushState({}, '', targetUrl);
      }
      const parsed = parseTicketRouteFromPath(path, targetUrl.includes('?') ? targetUrl.split('?')[1] : '');
      setTicketRoute({
        ...parsed.route,
        ...(opts?.ticketId ? { ticketId: opts.ticketId } : {}),
        ...(opts?.prefillType ? { prefillType: opts.prefillType } : {}),
        ...(opts?.prefillGameId ? { prefillGameId: opts.prefillGameId } : {}),
      });
      setPageState('Tickets');
    },
    [],
  );

  useEffect(() => {
    const onPopState = () => {
      const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/';
      const parsed = parseTicketRouteFromPath(window.location.pathname, window.location.search);
      if (parsed.isTicketPath) {
        setTicketRoute(parsed.route);
        setPageState('Tickets');
      } else if (cleanPath === '/admin') {
        setPageState('Admin');
      } else if (cleanPath === '/') {
        setPageState((curr) => (curr === 'Tickets' || curr === 'Admin' ? 'Home' : curr));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserPublicProfile | null>(null);
  const [privateSettings, setPrivateSettings] = useState<UserPrivateSettings | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);
  const [friendsCount, setFriendsCount] = useState(0);
  const [pendingFriendReqCount, setPendingFriendReqCount] = useState(0);

  const [prefs, setPrefs] = useState<LocalPreferences>(() => loadLocalPrefs());
  const [localGames, setLocalGames] = useState<LocalGameRecord[]>(() => loadLocalGames());
  const [puzzleProgress, setPuzzleProgress] = useState<LocalPuzzleProgress>(() => loadLocalPuzzleProgress());
  const [completedLessons, setCompletedLessons] = useState<string[]>(() => loadCompletedLessons());
  const [botStats, setBotStats] = useState<BotStreakStats>(() => loadBotStreakStats());
  const [ownedShopItems, setOwnedShopItems] = useState<string[]>(() => loadOwnedShopItems(null));
  const ownedShopItemsRef = useRef<string[]>(ownedShopItems);
  ownedShopItemsRef.current = ownedShopItems;
  const [activeEvents, setActiveEvents] = useState<ActiveEventsConfig>(DEFAULT_EVENTS_CONFIG);

  const guestBaselineExp = useMemo(
    () =>
      estimateBaselineExpFromStats({
        gamesPlayed: localGames.length,
        wins: botStats.wins,
        puzzlesSolved: puzzleProgress.solvedIds.length,
        lessonsCompleted: completedLessons.length,
      }),
    [localGames.length, botStats.wins, puzzleProgress.solvedIds.length, completedLessons.length],
  );

  const [wallet, setWallet] = useState<PlayerWallet>(() => loadPlayerWallet(null, guestBaselineExp));
  const walletRef = useRef<PlayerWallet>(wallet);
  walletRef.current = wallet;
  const lastFocusSyncRef = useRef(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [dailyHintsState, setDailyHintsState] = useState(() => loadDailyHints(null));
  const dailyHintsStatus = useMemo(
    () => computeDailyHintsStatus(dailyHintsState.dateUtc, dailyHintsState.usedToday),
    [dailyHintsState],
  );

  const [dailyQuests, setDailyQuests] = useState<DailyQuestProgressRecord>(() => loadDailyQuests(null));
  const questStreakSummary = useMemo(() => getQuestStreakSummary(dailyQuests), [dailyQuests]);

  const [weeklyChallenges, setWeeklyChallenges] = useState<WeeklyChallengeProgressRecord>(() =>
    loadWeeklyChallenges(null),
  );
  const weeklySummary = useMemo(() => getWeeklySummary(weeklyChallenges), [weeklyChallenges]);

  useEffect(() => {
    setDailyHintsState(loadDailyHints(profile?.uid ?? null));
    setDailyQuests(loadDailyQuests(profile?.uid ?? null));
    setWeeklyChallenges(loadWeeklyChallenges(profile?.uid ?? null));
  }, [profile?.uid]);

  const notify = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now();
    const cleanText = formatReadableError(text, 'Something went wrong.');
    setToast({ id, text: cleanText, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 4200);
  }, []);

  const refreshEvents = useCallback(async () => {
    const cfg = await fetchActiveEvents();
    setActiveEvents(cfg);
  }, []);

  useEffect(() => {
    void refreshEvents();
  }, [refreshEvents]);

  const setActiveOnlineGameId = useCallback(
    (id: string | null) => {
      setActiveOnlineGameIdState(id);
      if (id && profile?.uid) {
        saveActiveOnlineGameSession(id, profile.uid);
      } else if (!id) {
        clearActiveOnlineGameSession();
      }
    },
    [profile?.uid],
  );

  // Sync theme, sound mute, sound volume, and equipped sound pack immediately
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    chessSound.enabled = prefs.soundEnabled;
    chessSound.volume = prefs.soundVolume;
    chessSound.pack = prefs.soundPack;
    setHapticsEnabled(prefs.hapticsEnabled);
    saveLocalPrefs(prefs);
  }, [prefs]);

  // Sync wallet & owned shop items storage key when user switches or cloud settings arrive
  useEffect(() => {
    const uid = profile?.uid ?? null;
    const baseline = profile
      ? estimateBaselineExpFromStats({
          gamesPlayed: profile.gamesPlayed,
          wins: profile.wins,
          puzzlesSolved: profile.puzzlesSolved,
          lessonsCompleted: completedLessons.length,
        })
      : guestBaselineExp;
    const localWallet = loadPlayerWallet(uid, baseline);
    const effectiveCloudPrivate = resolveEffectiveCloudPrivateWallet(profile, privateSettings);
    const merged = mergeCloudAndLocalWallet(localWallet, effectiveCloudPrivate, baseline);
    walletRef.current = merged.wallet;
    setWallet(merged.wallet);
    savePlayerWallet(merged.wallet, uid);

    const localOwned = loadOwnedShopItems(uid);
    const cloudOwned = Array.isArray(privateSettings?.ownedShopItems)
      ? privateSettings.ownedShopItems
      : [];
    const mergedOwned = Array.from(
      new Set([...DEFAULT_OWNED_SHOP_ITEMS, ...localOwned, ...cloudOwned]),
    );
    setOwnedShopItems(mergedOwned);
    saveOwnedShopItems(mergedOwned, uid);
  }, [profile, privateSettings, completedLessons.length, guestBaselineExp]);

  // Support deep link ?autostart=1
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setPage('Play');
    }
  }, []);

  const loadUserRecords = useCallback(
    async (user: User) => {
      const [pub, priv, adminFlag] = await Promise.all([
        fetchUserProfile(user.uid),
        fetchUserPrivateSettings(user.uid),
        checkIsAdmin(user),
      ]);
      setIsAdmin(adminFlag);
      let effectivePub: UserPublicProfile | null = null;
      let effectivePriv: UserPrivateSettings | null = priv;

      if (pub) {
        const suspendUntilMs =
          (pub.statusUntil as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const normalizedPub: UserPublicProfile =
          pub.status === 'suspended' && suspendUntilMs > 0 && suspendUntilMs <= Date.now()
            ? { ...pub, status: 'active', statusReason: null, statusUntil: null }
            : pub;
        const verifiedProfile = await ensureOfficialVerifiedBadge(user, normalizedPub);
        effectivePub = verifiedProfile;

        if (verifiedProfile.creatorTick) {
          const prevClaimAtMs =
            (verifiedProfile.lastCreatorClaimAt as { toMillis?: () => number } | undefined)?.toMillis?.() ??
            0;
          if (
            canClaimCreatorMonthlyStipend({
              creatorTick: true,
              lastCreatorClaimMonth: verifiedProfile.lastCreatorClaimMonth,
              lastCreatorClaimAtMs: prevClaimAtMs,
            })
          ) {
            try {
              const claimRes = await claimCreatorMonthlyStipend(user.uid);
              if (claimRes.claimed) {
                effectivePub = {
                  ...verifiedProfile,
                  coins: (verifiedProfile.coins ?? 0) + (claimRes.coins ?? 0),
                  gems: (verifiedProfile.gems ?? 0) + (claimRes.gems ?? 0),
                  lastCreatorClaimMonth: claimRes.lastCreatorClaimMonth,
                };
                if (effectivePriv) {
                  effectivePriv = {
                    ...effectivePriv,
                    walletCoins: claimRes.nextCoins ?? effectivePriv.walletCoins,
                    walletGems: claimRes.nextGems ?? effectivePriv.walletGems,
                  };
                }
                notify(
                  'Content Creator monthly reward claimed: +40,000 Coins & +3,000 Gems!',
                  'success',
                );
              }
            } catch {
              // Claim retry will succeed on next profile load / manual claim button
            }
          }
        }

        setProfile(effectivePub);
        setNeedsOnboarding(false);
        const onlineNow = typeof navigator !== 'undefined' ? navigator.onLine : true;
        void updateUserProfile(user.uid, { isOnline: onlineNow }).catch(() => {});

        // Reconnect within 30s if the user refreshed during an active online match (non-blocking)
        const savedGameId = loadActiveOnlineGameSession(user.uid, RECONNECT_WINDOW_MS);
        if (savedGameId) {
          void fetchGameById(savedGameId)
            .then((game) => {
              if (
                game &&
                (game.status === 'active' || game.status === 'waiting') &&
                game.participantUids.includes(user.uid)
              ) {
                setActiveOnlineGameIdState(savedGameId);
                setPage('Play');
                notify('Reconnected to your active online game.', 'success');
              } else {
                clearActiveOnlineGameSession();
              }
            })
            .catch(() => {});
        }
      } else {
        setProfile(null);
        setNeedsOnboarding(true);
      }
      if (!effectivePriv && effectivePub) {
        const localPrefs = loadLocalPrefs();
        effectivePriv = await ensureUserPrivateSettings(user, {
          theme: localPrefs.theme,
          boardTheme: localPrefs.boardTheme,
          soundEnabled: localPrefs.soundEnabled,
          showCoordinates: localPrefs.showCoordinates,
        }).catch(() => null);
      }
      if (effectivePriv) {
        setPrivateSettings(effectivePriv);
        setPrefs((curr) => ({
          theme: effectivePriv.theme === 'light' ? 'light' : 'dark',
          boardTheme: VALID_BOARDS.has(effectivePriv.boardTheme) ? effectivePriv.boardTheme : curr.boardTheme,
          pieceStyle:
            effectivePriv.pieceStyle && VALID_PIECE_STYLES.has(effectivePriv.pieceStyle)
              ? effectivePriv.pieceStyle
              : curr.pieceStyle,
          soundPack:
            effectivePriv.soundPack && VALID_SOUND_PACKS.has(effectivePriv.soundPack)
              ? effectivePriv.soundPack
              : curr.soundPack,
          animationPack:
            effectivePriv.animationPack && VALID_ANIMATION_PACKS.has(effectivePriv.animationPack)
              ? effectivePriv.animationPack
              : curr.animationPack,
          reelMode:
            effectivePriv.reelMode === 'on' ||
            effectivePriv.reelMode === 'off' ||
            effectivePriv.reelMode === 'auto'
              ? effectivePriv.reelMode
              : curr.reelMode,
          reelSpeed:
            effectivePriv.reelSpeed === 'fast' || effectivePriv.reelSpeed === 'cinematic'
              ? effectivePriv.reelSpeed
              : curr.reelSpeed,
          soundEnabled: effectivePriv.soundEnabled,
          hapticsEnabled: curr.hapticsEnabled,
          soundVolume:
            typeof effectivePriv.soundVolume === 'number' && Number.isFinite(effectivePriv.soundVolume)
              ? Math.min(1, Math.max(0, effectivePriv.soundVolume))
              : curr.soundVolume,
          pieceAnimation:
            effectivePriv.pieceAnimation && VALID_ANIMATIONS.has(effectivePriv.pieceAnimation)
              ? effectivePriv.pieceAnimation
              : curr.pieceAnimation,
          showCoordinates: effectivePriv.showCoordinates,
          showHintArrows:
            typeof effectivePriv.showHintArrows === 'boolean'
              ? effectivePriv.showHintArrows
              : curr.showHintArrows,
          highContrastBoard: curr.highContrastBoard,
          announceMoves: curr.announceMoves,
          shortcutsEnabled:
            typeof effectivePriv.shortcutsEnabled === 'boolean'
              ? effectivePriv.shortcutsEnabled
              : curr.shortcutsEnabled,
          shortcuts: effectivePriv.shortcuts
            ? sanitizeShortcuts(effectivePriv.shortcuts)
            : curr.shortcuts,
        }));

        if (effectivePub) {
          const baseline = estimateBaselineExpFromStats({
            gamesPlayed: effectivePub.gamesPlayed,
            wins: effectivePub.wins,
            puzzlesSolved: effectivePub.puzzlesSolved,
            lessonsCompleted: loadCompletedLessons().length,
          });
          const localW = loadPlayerWallet(user.uid, baseline);
          const effectiveCloudPriv = resolveEffectiveCloudPrivateWallet(effectivePub, effectivePriv);
          const merged = mergeCloudAndLocalWallet(localW, effectiveCloudPriv, baseline);
          walletRef.current = merged.wallet;
          setWallet(merged.wallet);
          savePlayerWallet(merged.wallet, user.uid);

          const mergedOwned = Array.from(
            new Set([
              ...DEFAULT_OWNED_SHOP_ITEMS,
              ...loadOwnedShopItems(user.uid),
              ...(Array.isArray(effectivePriv.ownedShopItems) ? effectivePriv.ownedShopItems : []),
            ]),
          );
          setOwnedShopItems(mergedOwned);
          saveOwnedShopItems(mergedOwned, user.uid);

          if (merged.needsCloudBackfill || !Array.isArray(effectivePriv.ownedShopItems)) {
            void updateUserPrivateSettings(user.uid, {
              lastDailyClaimDate: merged.wallet.lastDailyClaimDate,
              walletCoins: merged.wallet.coins,
              walletGems: merged.wallet.gems,
              walletExp: merged.wallet.exp,
              ownedShopItems: mergedOwned,
            }).catch(() => {});
          }
        }
      }
    },
    [notify, setPage],
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          await loadUserRecords(user);
        } catch {
          // Handled cleanly without blocking guest play
        }
      } else {
        setProfile(null);
        setPrivateSettings(null);
        setNeedsOnboarding(false);
        setIsAdmin(false);
        setNotifications([]);
        setFriendsCount(0);
        setPendingFriendReqCount(0);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadUserRecords]);

  // Paginated get() for notifications & social counters (no persistent collection onSnapshot)
  const uid = profile?.uid;
  const refreshNotifications = useCallback(async () => {
    if (!uid) {
      setNotifications([]);
      return;
    }
    const items = await fetchNotifications(uid, 20);
    const deletedIds = await cleanupStaleChallengeNotifications(uid, items);
    if (deletedIds.length > 0) {
      const deletedSet = new Set(deletedIds);
      setNotifications(items.filter((n) => !deletedSet.has(n.id)));
    } else {
      setNotifications(items);
    }
  }, [uid]);

  const refreshSocialCounts = useCallback(async () => {
    if (!uid) {
      setFriendsCount(0);
      setPendingFriendReqCount(0);
      return;
    }
    const counts = await fetchSocialCounts(uid);
    setFriendsCount(counts.friendsCount);
    setPendingFriendReqCount(counts.pendingRequestsCount);
  }, [uid]);

  useEffect(() => {
    if (!authReady || !uid) return;
    void Promise.all([refreshNotifications(), refreshSocialCounts()]);
  }, [authReady, uid, refreshNotifications, refreshSocialCounts]);

  // Real online/offline network detection, 45s visible presence heartbeat, 15s hidden-tab offline, and throttled focus refresh
  useEffect(() => {
    let hiddenOfflineTimer: number | null = null;

    const clearHiddenTimer = () => {
      if (hiddenOfflineTimer !== null) {
        window.clearTimeout(hiddenOfflineTimer);
        hiddenOfflineTimer = null;
      }
    };

    const handleOnline = () => {
      setIsNetworkOnline(true);
      clearHiddenTimer();
      if (uid && document.visibilityState === 'visible') {
        void updateUserProfile(uid, { isOnline: true }).catch(() => {});
        void Promise.all([refreshNotifications(), refreshSocialCounts()]);
      }
    };
    const handleOffline = () => {
      setIsNetworkOnline(false);
      clearHiddenTimer();
      if (uid) {
        void updateUserProfile(uid, { isOnline: false }).catch(() => {});
      }
    };
    const handlePageHide = () => {
      clearHiddenTimer();
      if (uid && navigator.onLine) {
        void updateUserProfile(uid, { isOnline: false }).catch(() => {});
      }
    };
    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') {
        clearHiddenTimer();
        if (uid && navigator.onLine) {
          hiddenOfflineTimer = window.setTimeout(() => {
            if (document.visibilityState === 'hidden' && navigator.onLine) {
              void updateUserProfile(uid, { isOnline: false }).catch(() => {});
            }
          }, 15_000);
        }
        return;
      }
      clearHiddenTimer();
      if (uid && navigator.onLine) {
        const now = Date.now();
        if (now - lastFocusSyncRef.current >= 25_000) {
          lastFocusSyncRef.current = now;
          void updateUserProfile(uid, { isOnline: true }).catch(() => {});
          void Promise.all([refreshNotifications(), refreshSocialCounts()]);
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    const heartbeat = uid
      ? window.setInterval(() => {
          if (navigator.onLine && document.visibilityState === 'visible') {
            void updateUserProfile(uid, { isOnline: true }).catch(() => {});
          }
        }, 45_000)
      : null;

    return () => {
      clearHiddenTimer();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      if (heartbeat !== null) window.clearInterval(heartbeat);
    };
  }, [uid, refreshNotifications, refreshSocialCounts]);

  // Refresh saved active online session timestamp right before unload so 30s window starts at refresh
  useEffect(() => {
    if (!activeOnlineGameId || !uid) return;
    saveActiveOnlineGameSession(activeOnlineGameId, uid);
    const onBeforeUnload = () => {
      saveActiveOnlineGameSession(activeOnlineGameId, uid);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [activeOnlineGameId, uid]);

  const handleGoogleLogin = useCallback(async () => {
    if (typeof window !== 'undefined' && window.self === window.top) {
      const host = window.location.hostname.toLowerCase();
      if (host !== 'indchess.vercel.app' && host !== 'localhost' && host !== '127.0.0.1') {
        notify('Redirecting to verified domain https://indchess.vercel.app for Google Sign-In...', 'info');
        window.location.href = `https://indchess.vercel.app${window.location.pathname}${window.location.search}${window.location.hash}`;
        return;
      }
    }
    try {
      await signInWithGoogle();
      notify('Signed in with Google.', 'success');
    } catch (err) {
      const code = (err as { code?: unknown } | null)?.code;
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        notify(
          'Google Sign-In is only verified on https://indchess.vercel.app. Open https://indchess.vercel.app to sign in.',
          'error',
        );
      } else if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        notify(
          'Sign-in popup was blocked. Allow popups or open https://indchess.vercel.app in Chrome/Safari.',
          'error',
        );
      } else if (!msg.includes('popup-closed-by-user') && code !== 'auth/popup-closed-by-user') {
        notify(msg, 'error');
      }
    }
  }, [notify]);

  const handleLogout = useCallback(async () => {
    clearActiveOnlineGameSession();
    setActiveOnlineGameIdState(null);
    await logoutUser(profile?.uid);
    setPage('Home');
    notify('Signed out.', 'info');
  }, [profile?.uid, notify]);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadUserRecords(firebaseUser);
    }
  }, [firebaseUser, loadUserRecords]);

  const setProfileDirect = useCallback((p: UserPublicProfile) => {
    setProfile(p);
    setNeedsOnboarding(false);
  }, []);

  const updatePreferences = useCallback(
    (patch: Partial<LocalPreferences>) => {
      setPrefs((prev) => {
        const next: LocalPreferences = {
          theme: (patch.theme ?? prev.theme) as ThemeMode,
          boardTheme: (patch.boardTheme ?? prev.boardTheme) as BoardThemeId,
          pieceStyle: (patch.pieceStyle ?? prev.pieceStyle) as PieceStyleId,
          soundPack: (patch.soundPack ?? prev.soundPack) as SoundPackId,
          animationPack: (patch.animationPack ?? prev.animationPack) as AnimationPackId,
          reelMode: (patch.reelMode ?? prev.reelMode) as ReelModePreference,
          reelSpeed: (patch.reelSpeed ?? prev.reelSpeed) as ReelSpeedMode,
          soundEnabled: patch.soundEnabled ?? prev.soundEnabled,
          hapticsEnabled: patch.hapticsEnabled ?? prev.hapticsEnabled,
          soundVolume:
            typeof patch.soundVolume === 'number' && Number.isFinite(patch.soundVolume)
              ? Math.min(1, Math.max(0, patch.soundVolume))
              : prev.soundVolume,
          pieceAnimation: (patch.pieceAnimation ?? prev.pieceAnimation) as PieceAnimationStyle,
          showCoordinates: patch.showCoordinates ?? prev.showCoordinates,
          showHintArrows: patch.showHintArrows ?? prev.showHintArrows,
          highContrastBoard: patch.highContrastBoard ?? prev.highContrastBoard,
          announceMoves: patch.announceMoves ?? prev.announceMoves,
          shortcutsEnabled:
            typeof patch.shortcutsEnabled === 'boolean'
              ? patch.shortcutsEnabled
              : prev.shortcutsEnabled,
          shortcuts: patch.shortcuts ? sanitizeShortcuts(patch.shortcuts) : prev.shortcuts,
        };
        if (firebaseUser && profile) {
          void updateUserPrivateSettings(firebaseUser.uid, next).catch(() => {});
        }
        return next;
      });
    },
    [firebaseUser, profile],
  );

  const equipShopItem = useCallback(
    (itemId: string) => {
      const item = SHOP_ITEMS.find((i) => i.id === itemId);
      if (!item) return;
      if (item.category === 'board') {
        updatePreferences({ boardTheme: item.itemKey as BoardThemeId });
      } else if (item.category === 'pieces') {
        updatePreferences({ pieceStyle: item.itemKey as PieceStyleId });
      } else if (item.category === 'sound') {
        updatePreferences({ soundPack: item.itemKey as SoundPackId });
      } else if (item.category === 'animation') {
        updatePreferences({ animationPack: item.itemKey as AnimationPackId });
      }
      chessSound.playUiClick();
      notify(`Equipped ${item.name}.`, 'success');
    },
    [updatePreferences, notify],
  );

  const buyShopItem = useCallback(
    (itemId: string): { ok: boolean; message: string } => {
      const item = SHOP_ITEMS.find((i) => i.id === itemId);
      if (!item) return { ok: false, message: 'Item not found.' };

      const res = purchaseShopItem(walletRef.current, ownedShopItemsRef.current, itemId);
      if (res.alreadyOwned) {
        equipShopItem(itemId);
        return { ok: true, message: `Equipped ${item.name}.` };
      }
      if (!res.purchased) {
        const msg = res.error || 'Purchase could not be completed.';
        notify(msg, 'error');
        return { ok: false, message: msg };
      }

      const txMs = Date.now();
      walletRef.current = res.nextWallet;
      ownedShopItemsRef.current = res.nextOwnedIds;
      setWallet(res.nextWallet);
      savePlayerWallet(res.nextWallet, profile?.uid ?? null);
      setOwnedShopItems(res.nextOwnedIds);
      saveOwnedShopItems(res.nextOwnedIds, profile?.uid ?? null);

      if (firebaseUser && profile) {
        setPrivateSettings((prev) =>
          prev
            ? {
                ...prev,
                walletCoins: res.nextWallet.coins,
                walletGems: res.nextWallet.gems,
                walletExp: res.nextWallet.exp,
                ownedShopItems: res.nextOwnedIds,
                updatedAt: txMs,
              }
            : prev,
        );
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                coins: res.nextWallet.coins,
                gems: res.nextWallet.gems,
              }
            : prev,
        );
        void updateUserPrivateSettings(firebaseUser.uid, {
          walletCoins: res.nextWallet.coins,
          walletGems: res.nextWallet.gems,
          walletExp: res.nextWallet.exp,
          ownedShopItems: res.nextOwnedIds,
        }).catch(() => {});
        void updateUserProfile(firebaseUser.uid, {
          coins: res.nextWallet.coins,
          gems: res.nextWallet.gems,
        }).catch(() => {});
      }

      if (item.category === 'board') {
        updatePreferences({ boardTheme: item.itemKey as BoardThemeId });
      } else if (item.category === 'pieces') {
        updatePreferences({ pieceStyle: item.itemKey as PieceStyleId });
      } else if (item.category === 'sound') {
        updatePreferences({ soundPack: item.itemKey as SoundPackId });
      } else if (item.category === 'animation') {
        updatePreferences({ animationPack: item.itemKey as AnimationPackId });
      }

      chessSound.playUiClick();
      const successMsg = `Unlocked and equipped ${item.name}!`;
      notify(successMsg, 'success');
      return { ok: true, message: successMsg };
    },
    [equipShopItem, firebaseUser, profile, updatePreferences, notify],
  );

  const grantReward = useCallback(
    (reward: RewardGrant) => {
      const finalReward = applyEventMultipliers(reward, activeEvents);
      if (finalReward.coins === 0 && finalReward.gems === 0 && finalReward.exp === 0) return;

      const prev = walletRef.current;
      const next: PlayerWallet = {
        ...prev,
        coins: prev.coins + finalReward.coins,
        gems: prev.gems + finalReward.gems,
        exp: prev.exp + finalReward.exp,
      };
      walletRef.current = next;
      setWallet(next);
      savePlayerWallet(next, profile?.uid ?? null);

      if (firebaseUser && profile) {
        const txMs = Date.now();
        setPrivateSettings((ps) =>
          ps
            ? {
                ...ps,
                walletCoins: next.coins,
                walletGems: next.gems,
                walletExp: next.exp,
                updatedAt: txMs,
              }
            : ps,
        );
        setProfile((prev) =>
          prev ? { ...prev, coins: next.coins, gems: next.gems } : prev,
        );
        void updateUserPrivateSettings(firebaseUser.uid, {
          walletCoins: next.coins,
          walletGems: next.gems,
          walletExp: next.exp,
        }).catch(() => {});
        void updateUserProfile(firebaseUser.uid, {
          coins: next.coins,
          gems: next.gems,
        }).catch(() => {});
      }
    },
    [firebaseUser, profile, activeEvents],
  );

  const claimDailyReward = useCallback(() => {
    const current = walletRef.current;
    const { nextWallet, claimed } = applyDailyClaimToWallet(current);
    if (!claimed) {
      return false;
    }

    const multiplied = applyEventMultipliers({ coins: 40, gems: 6, exp: 35 }, activeEvents);
    const boosted: PlayerWallet = {
      ...nextWallet,
      coins: current.coins + multiplied.coins,
      gems: current.gems + multiplied.gems,
      exp: current.exp + multiplied.exp,
    };

    walletRef.current = boosted;
    setWallet(boosted);
    savePlayerWallet(boosted, profile?.uid ?? null);

    if (firebaseUser && profile) {
      const txMs = Date.now();
      setPrivateSettings((ps) =>
        ps
          ? {
              ...ps,
              lastDailyClaimDate: boosted.lastDailyClaimDate,
              walletCoins: boosted.coins,
              walletGems: boosted.gems,
              walletExp: boosted.exp,
              updatedAt: txMs,
            }
          : ps,
      );
      setProfile((prev) =>
        prev ? { ...prev, coins: boosted.coins, gems: boosted.gems } : prev,
      );
      void updateUserPrivateSettings(firebaseUser.uid, {
        lastDailyClaimDate: boosted.lastDailyClaimDate,
        walletCoins: boosted.coins,
        walletGems: boosted.gems,
        walletExp: boosted.exp,
      }).catch(() => {});
      void updateUserProfile(firebaseUser.uid, {
        coins: boosted.coins,
        gems: boosted.gems,
      }).catch(() => {});
    }

    chessSound.playUiClick();
    const eventNote =
      activeEvents.doubleCoins || activeEvents.doubleGems || activeEvents.doubleExp
        ? ' (2x Event Active!)'
        : '';
    notify(
      `Daily reward claimed: +${multiplied.coins} Coins, +${multiplied.gems} Gems, +${multiplied.exp} EXP${eventNote}!`,
      'success',
    );
    return true;
  }, [firebaseUser, profile, notify, activeEvents]);

  const claimCreatorStipend = useCallback(async () => {
    if (!firebaseUser || !profile?.creatorTick) return false;
    try {
      const res = await claimCreatorMonthlyStipend(firebaseUser.uid);
      if (!res.claimed) {
        notify('Monthly Content Creator stipend was already claimed for this cycle.', 'info');
        return false;
      }
      chessSound.playUiClick();
      notify('Content Creator monthly reward claimed: +40,000 Coins & +3,000 Gems!', 'success');
      await loadUserRecords(firebaseUser);
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to claim Content Creator stipend.', 'error');
      return false;
    }
  }, [firebaseUser, profile?.creatorTick, notify, loadUserRecords]);


  const requestPaidHint = useCallback((): { ok: boolean; reason?: string; hintsRemainingAfter?: number } => {
    const userUid = profile?.uid ?? null;
    const stored = loadDailyHints(userUid);
    const result = attemptUseHint(walletRef.current.gems, stored.dateUtc, stored.usedToday);

    if (!result.success) {
      const msg = result.errorMessage || 'Cannot use hint.';
      notify(msg, 'error');
      return { ok: false, reason: msg, hintsRemainingAfter: result.hintsRemaining };
    }

    const nextGems = result.nextGems ?? Math.max(0, walletRef.current.gems - HINT_COST_GEMS);
    const nextWallet: PlayerWallet = {
      ...walletRef.current,
      gems: nextGems,
    };
    walletRef.current = nextWallet;
    setWallet(nextWallet);
    savePlayerWallet(nextWallet, userUid);

    const nextHintsState = {
      dateUtc: result.nextDateUtc || getTodayUtcDate(),
      usedToday: result.nextUsedToday || stored.usedToday + 1,
    };
    saveDailyHints(nextHintsState, userUid);
    setDailyHintsState(nextHintsState);

    if (firebaseUser && profile) {
      const txMs = Date.now();
      setPrivateSettings((ps) =>
        ps ? { ...ps, walletGems: nextGems, updatedAt: txMs } : ps,
      );
      setProfile((prev) =>
        prev ? { ...prev, gems: nextGems } : prev,
      );
      void updateUserPrivateSettings(firebaseUser.uid, { walletGems: nextGems }).catch(() => {});
      void updateUserProfile(firebaseUser.uid, { gems: nextGems }).catch(() => {});
    }

    chessSound.playUiClick();
    notify(`Hint unlocked (-${HINT_COST_GEMS} Gems · ${result.hintsRemaining} left today)`, 'info');
    return { ok: true, hintsRemainingAfter: result.hintsRemaining };
  }, [profile, firebaseUser, notify]);

  const saveLocalGame = useCallback((rec: LocalGameRecord) => {
    setLocalGames(appendLocalGame(rec));
  }, []);

  const updateLocalPuzzles = useCallback((next: LocalPuzzleProgress) => {
    setPuzzleProgress(next);
    saveLocalPuzzleProgress(next);
  }, []);

  const completeLesson = useCallback(
    (lessonId: string) => {
      setCompletedLessons((prev) => {
        const already = prev.includes(lessonId);
        const updated = markLessonCompleted(lessonId);
        if (!already) {
          grantReward({ coins: 20, gems: 2, exp: 35 });
        }
        return updated;
      });
    },
    [grantReward],
  );

  const recordBotResult = useCallback((outcome: BotMatchOutcome, botElo: number) => {
    setBotStats((prev) => {
      const next = recordBotMatchOutcome(prev, outcome, botElo);
      saveBotStreakStats(next);
      return next;
    });
  }, []);

  const resetBotStreak = useCallback(() => {
    setBotStats(DEFAULT_BOT_STREAK_STATS);
    saveBotStreakStats(DEFAULT_BOT_STREAK_STATS);
  }, []);

  const openGameInAnalysis = useCallback((pgn: string) => {
    setAnalysisPgn(pgn);
    setPage('Analysis');
  }, [setPage]);

  const openDailyPuzzle = useCallback(() => {
    setDailyPuzzleRequested(true);
    setPage('Puzzles');
  }, [setPage]);

  const consumeDailyPuzzleRequest = useCallback(() => {
    setDailyPuzzleRequested(false);
  }, []);

  const recordQuestEvent = useCallback(
    (event: QuestEventKind) => {
      const userUid = profile?.uid ?? null;
      setDailyQuests((prev) => {
        const res = recordQuestProgress(prev, event);
        saveDailyQuests(res.nextState, userUid);
        if (res.newlyCompletedQuest) {
          notify(`Daily quest ready to claim: ${res.newlyCompletedQuest.title}!`, 'success');
        }
        return res.nextState;
      });
      setWeeklyChallenges((prev) => {
        const res = recordWeeklyProgress(prev, event);
        saveWeeklyChallenges(res.nextState, userUid);
        if (res.newlyCompleted) {
          notify(`Weekly challenge ready to claim: ${res.newlyCompleted.title}!`, 'success');
        }
        return res.nextState;
      });
    },
    [profile?.uid, notify],
  );

  const claimDailyQuest = useCallback(
    (questId: DailyQuestId): boolean => {
      const userUid = profile?.uid ?? null;
      const res = claimQuestReward(dailyQuests, questId);
      if (!res.claimed || !res.reward) return false;
      setDailyQuests(res.nextState);
      saveDailyQuests(res.nextState, userUid);
      grantReward(res.reward);
      chessSound.playUiClick();
      notify(
        `Quest claimed: +${res.reward.coins} Coins, +${res.reward.gems} Gems, +${res.reward.exp} EXP!`,
        'success',
      );
      return true;
    },
    [dailyQuests, profile?.uid, grantReward, notify],
  );

  const claimDailyQuestBonus = useCallback((): boolean => {
    const userUid = profile?.uid ?? null;
    const res = claimAllQuestsBonus(dailyQuests);
    if (!res.claimed || !res.reward) return false;
    setDailyQuests(res.nextState);
    saveDailyQuests(res.nextState, userUid);
    grantReward(res.reward);
    chessSound.playGameOver(true);
    notify(
      `All-Clear Streak Day ${res.newStreak}! +${res.reward.coins} Coins, +${res.reward.gems} Gems, +${res.reward.exp} EXP!`,
      'success',
    );
    return true;
  }, [dailyQuests, profile?.uid, grantReward, notify]);

  const claimWeeklyChallengeItem = useCallback(
    (id: WeeklyChallengeId): boolean => {
      const userUid = profile?.uid ?? null;
      const res = claimWeeklyChallenge(weeklyChallenges, id);
      if (!res.claimed || !res.reward) return false;
      setWeeklyChallenges(res.nextState);
      saveWeeklyChallenges(res.nextState, userUid);
      grantReward(res.reward);
      chessSound.playUiClick();
      notify(
        `Weekly reward claimed: +${res.reward.coins} Coins, +${res.reward.gems} Gems, +${res.reward.exp} EXP!`,
        'success',
      );
      return true;
    },
    [weeklyChallenges, profile?.uid, grantReward, notify],
  );

  const claimWeeklyBonus = useCallback((): boolean => {
    const userUid = profile?.uid ?? null;
    const res = claimWeeklyAllClearBonus(weeklyChallenges);
    if (!res.claimed || !res.reward) return false;
    setWeeklyChallenges(res.nextState);
    saveWeeklyChallenges(res.nextState, userUid);
    grantReward(res.reward);
    chessSound.playGameOver(true);
    notify(
      `Weekly All-Clear Chest! +${res.reward.coins} Coins, +${res.reward.gems} Gems, +${res.reward.exp} EXP!`,
      'success',
    );
    return true;
  }, [weeklyChallenges, profile?.uid, grantReward, notify]);

  const effectiveUserElo = profile ? profile.rating : botStats.practiceElo;
  const adaptiveBot = useMemo(
    () => computeAdaptiveBotProfile(effectiveUserElo, botStats),
    [effectiveUserElo, botStats],
  );
  const levelInfo = useMemo(() => computePlayerLevel(wallet.exp), [wallet.exp]);
  const dailyClaimAvailable = canClaimDailyReward(wallet.lastDailyClaimDate);
  const dailyPuzzleStatus = useMemo(() => {
    const cloudDate = profile?.lastDailyPuzzleDate ?? '';
    const localDate = puzzleProgress.lastDailyDate ?? '';
    const useCloud = Boolean(profile && cloudDate && cloudDate >= localDate);
    return getDailyPuzzleStreakStatus({
      currentStreak: useCloud
        ? (profile?.dailyPuzzleStreak ?? 0)
        : puzzleProgress.dailyStreak,
      bestStreak: Math.max(
        profile?.bestDailyPuzzleStreak ?? 0,
        puzzleProgress.bestDailyStreak,
      ),
      lastSolvedUtcDate: useCloud ? cloudDate : localDate,
    });
  }, [profile, puzzleProgress.dailyStreak, puzzleProgress.bestDailyStreak, puzzleProgress.lastDailyDate]);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AppContext.Provider
      value={{
        page,
        setPage,
        ticketRoute,
        navigateTicket,
        activeOnlineGameId,
        setActiveOnlineGameId,
        analysisPgn,
        setAnalysisPgn,
        pendingFriendUsername,
        setPendingFriendUsername,
        authReady,
        firebaseUser,
        profile,
        privateSettings,
        needsOnboarding,
        isAdmin,
        isNetworkOnline,
        notifications,
        unreadCount,
        friendsCount,
        pendingFriendReqCount,
        refreshNotifications,
        refreshSocialCounts,
        prefs,
        localGames,
        puzzleProgress,
        completedLessons,
        botStats,
        adaptiveBot,
        effectiveUserElo,
        wallet,
        levelInfo,
        dailyClaimAvailable,
        dailyPuzzleStatus,
        ownedShopItems,
        activeEvents,
        refreshEvents,
        buyShopItem,
        equipShopItem,
        grantReward,
        claimDailyReward,
        claimCreatorStipend,
        toast,
        notify,
        handleGoogleLogin,
        handleLogout,
        refreshProfile,
        setProfileDirect,
        updatePreferences,
        saveLocalGame,
        updateLocalPuzzles,
        completeLesson,
        recordBotResult,
        resetBotStreak,
        openGameInAnalysis,
        dailyHintsStatus,
        requestPaidHint,
        dailyPuzzleRequested,
        openDailyPuzzle,
        consumeDailyPuzzleRequest,
        dailyQuests,
        questStreakSummary,
        recordQuestEvent,
        claimDailyQuest,
        claimDailyQuestBonus,
        weeklyChallenges,
        weeklySummary,
        claimWeeklyChallengeItem,
        claimWeeklyBonus,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
