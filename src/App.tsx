import { lazy, Suspense, useEffect, useState } from 'react';
import type { PieceSymbol, Square } from 'chess.js';
import {
  BookOpen,
  Check,
  History,
  Home,
  LifeBuoy,
  Menu,
  Microscope,
  Moon,
  Puzzle,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Swords,
  Target,
  Trash2,
  Trophy,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useApp } from './context/AppContext';
import { OnboardingModal } from './components/OnboardingModal';
import { parseQrDeepLink } from './chess/qrLinks';
import { importWithRetry } from './chess/lazyRetry';
import type { PlayLaunchConfig } from './pages/PlayPage';

function withRouteRetry<T>(key: PageId, loader: () => Promise<T>): () => Promise<T> {
  return () =>
    importWithRetry(loader, {
      key,
      retries: 1,
      retryDelayMs: 250,
      storage: typeof window !== 'undefined' ? window.sessionStorage : null,
      onReload: () => {
        if (typeof window !== 'undefined') {
          window.location.reload();
        }
      },
    });
}

const loadHomePage = withRouteRetry('Home', () => import('./pages/HomePage').then((module) => ({ default: module.HomePage })));
const loadPlayPage = withRouteRetry('Play', () => import('./pages/PlayPage').then((module) => ({ default: module.PlayPage })));
const loadShopPage = withRouteRetry('Shop', () => import('./pages/ShopPage').then((module) => ({ default: module.ShopPage })));
const loadLearnPage = withRouteRetry('Learn', () => import('./pages/LearnPage').then((module) => ({ default: module.LearnPage })));
const loadPuzzlesPage = withRouteRetry('Puzzles', () => import('./pages/PuzzlesPage').then((module) => ({ default: module.PuzzlesPage })));
const loadMissionsPage = withRouteRetry('Missions', () => import('./pages/MissionsPage').then((module) => ({ default: module.MissionsPage })));
const loadAnalysisPage = withRouteRetry('Analysis', () => import('./pages/AnalysisPage').then((module) => ({ default: module.AnalysisPage })));
const loadLeaderboardPage = withRouteRetry('Leaderboard', () => import('./pages/LeaderboardPage').then((module) => ({ default: module.LeaderboardPage })));
const loadFriendsPage = withRouteRetry('Friends', () => import('./pages/FriendsPage').then((module) => ({ default: module.FriendsPage })));
const loadHistoryPage = withRouteRetry('History', () => import('./pages/HistoryPage').then((module) => ({ default: module.HistoryPage })));
const loadProfilePage = withRouteRetry('Profile', () => import('./pages/ProfilePage').then((module) => ({ default: module.ProfilePage })));
const loadSettingsPage = withRouteRetry('Settings', () => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })));
const loadAdminPage = withRouteRetry('Admin', () => import('./pages/AdminPage').then((module) => ({ default: module.AdminPage })));
const loadTicketsPage = withRouteRetry('Tickets', () => import('./pages/Tickets').then((module) => ({ default: module.TicketsPage })));

const PAGE_LOADERS: Record<PageId, () => Promise<unknown>> = {
  Home: loadHomePage,
  Play: loadPlayPage,
  Shop: loadShopPage,
  Learn: loadLearnPage,
  Puzzles: loadPuzzlesPage,
  Missions: loadMissionsPage,
  Analysis: loadAnalysisPage,
  Leaderboard: loadLeaderboardPage,
  Friends: loadFriendsPage,
  History: loadHistoryPage,
  Profile: loadProfilePage,
  Settings: loadSettingsPage,
  Admin: loadAdminPage,
  Tickets: loadTicketsPage,
};

const prefetchedPages = new Set<PageId>();
function prefetchPage(target: PageId) {
  if (prefetchedPages.has(target)) return;
  prefetchedPages.add(target);
  const loader = PAGE_LOADERS[target];
  if (loader) {
    void loader().catch(() => {
      prefetchedPages.delete(target);
    });
  }
}

let HomePage = lazy(loadHomePage);
let PlayPage = lazy(loadPlayPage);
let ShopPage = lazy(loadShopPage);
let LearnPage = lazy(loadLearnPage);
let PuzzlesPage = lazy(loadPuzzlesPage);
let MissionsPage = lazy(loadMissionsPage);
let AnalysisPage = lazy(loadAnalysisPage);
let LeaderboardPage = lazy(loadLeaderboardPage);
let FriendsPage = lazy(loadFriendsPage);
let HistoryPage = lazy(loadHistoryPage);
let ProfilePage = lazy(loadProfilePage);
let SettingsPage = lazy(loadSettingsPage);
let AdminPage = lazy(loadAdminPage);
let TicketsPage = lazy(loadTicketsPage);

function resetLazyRoute(target: PageId) {
  prefetchedPages.delete(target);
  switch (target) {
    case 'Home': HomePage = lazy(loadHomePage); break;
    case 'Play': PlayPage = lazy(loadPlayPage); break;
    case 'Shop': ShopPage = lazy(loadShopPage); break;
    case 'Learn': LearnPage = lazy(loadLearnPage); break;
    case 'Puzzles': PuzzlesPage = lazy(loadPuzzlesPage); break;
    case 'Missions': MissionsPage = lazy(loadMissionsPage); break;
    case 'Analysis': AnalysisPage = lazy(loadAnalysisPage); break;
    case 'Leaderboard': LeaderboardPage = lazy(loadLeaderboardPage); break;
    case 'Friends': FriendsPage = lazy(loadFriendsPage); break;
    case 'History': HistoryPage = lazy(loadHistoryPage); break;
    case 'Profile': ProfilePage = lazy(loadProfilePage); break;
    case 'Settings': SettingsPage = lazy(loadSettingsPage); break;
    case 'Admin': AdminPage = lazy(loadAdminPage); break;
    case 'Tickets': TicketsPage = lazy(loadTicketsPage); break;
  }
}
import { BrandLogo } from './components/BrandLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar } from './components/TopBar';
import { chessSound } from './chess/sound';
import {
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
  respondFriendRequestByUsers,
} from './lib/socialService';
import { fetchGameById, joinWaitingGame } from './lib/multiplayerService';
import { DAILY_QUEST_DEFINITIONS } from './chess/quests';
import { WEEKLY_CHALLENGE_DEFINITIONS } from './chess/weeklyChallenges';
import type { GameMode, PageId } from './chess/types';

interface NavItem {
  id: PageId;
  label: string;
  icon: typeof Home;
  group: 'start' | 'compete' | 'account';
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'Home', label: 'Home', icon: Home, group: 'start' },
  { id: 'Play', label: 'Play', icon: Swords, group: 'start' },
  { id: 'Leaderboard', label: 'Leaderboard', icon: Trophy, group: 'start' },
  { id: 'Shop', label: 'Shop', icon: ShoppingBag, group: 'start' },
  { id: 'Puzzles', label: 'Puzzles', icon: Puzzle, group: 'start' },
  { id: 'Missions', label: 'Missions', icon: Target, group: 'start' },
  { id: 'Learn', label: 'Learn', icon: BookOpen, group: 'start' },
  { id: 'History', label: 'History', icon: History, group: 'compete' },
  { id: 'Analysis', label: 'Analysis', icon: Microscope, group: 'compete' },
  { id: 'Friends', label: 'Friends', icon: Users, group: 'compete' },
  { id: 'Profile', label: 'Profile', icon: UserRound, group: 'account' },
  { id: 'Settings', label: 'Settings', icon: Settings, group: 'account' },
  { id: 'Tickets', label: 'Tickets', icon: LifeBuoy, group: 'account' },
];

export default function App() {
  const {
    page,
    setPage,
    navigateTicket,
    firebaseUser,
    profile,
    needsOnboarding,
    isAdmin,
    notifications,
    friendsCount,
    pendingFriendReqCount,
    refreshNotifications,
    refreshSocialCounts,
    prefs,
    toast,
    handleGoogleLogin,
    handleLogout,
    setProfileDirect,
    updatePreferences,
    setActiveOnlineGameId,
    setPendingFriendUsername,
    notify,
    dailyQuests,
    questStreakSummary,
    weeklyChallenges,
    weeklySummary,
  } = useApp();

  const claimableMissionsCount =
    DAILY_QUEST_DEFINITIONS.filter(
      (q) => dailyQuests.progress[q.id] >= q.target && !dailyQuests.claimed[q.id],
    ).length +
    (questStreakSummary.allClearBonusReady ? 1 : 0) +
    WEEKLY_CHALLENGE_DEFINITIONS.filter(
      (c) => weeklyChallenges.progress[c.id] >= c.target && !weeklyChallenges.claimed[c.id],
    ).length +
    (weeklySummary.bonusReady ? 1 : 0);

  const isRestrictedAccount = Boolean(
    !isAdmin && profile && (profile.status === 'banned' || profile.status === 'suspended'),
  );
  const [dismissedInviteIds, setDismissedInviteIds] = useState<string[]>([]);
  const liveChallengeToast = profile
    ? notifications.find(
        (n) =>
          (n.type === 'rematch' || n.type === 'match_invite') &&
          !n.read &&
          Boolean(n.linkGameId) &&
          !dismissedInviteIds.includes(n.id) &&
          page !== 'Play',
      ) ?? null
    : null;

  const [launchConfig, setLaunchConfig] = useState<PlayLaunchConfig | null>(null);
  const [routeRetryNonce, setRouteRetryNonce] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [busyNotifId, setBusyNotifId] = useState<string | null>(null);

  // Deep link support for ?join=ROOMCODE, /join/ROOMCODE, #join=ROOMCODE, ?addFriend=USERNAME, or ?autostart=1
  useEffect(() => {
    const parsed = parseQrDeepLink(
      window.location.search,
      window.location.pathname,
      window.location.hash,
    );
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart');
    let savedPendingCode: string | null = null;
    try {
      savedPendingCode = window.sessionStorage.getItem('ind_pending_join_code');
    } catch {
      savedPendingCode = null;
    }

    if (parsed.kind === 'join_room') {
      try {
        window.sessionStorage.setItem('ind_pending_join_code', parsed.roomCode);
      } catch {
        // Ignore storage errors
      }
      // Clean URL back to root cleanly so no query parameters linger
      try {
        window.history.replaceState(null, '', '/');
      } catch {
        // Ignore history restrictions
      }
      setLaunchConfig({ mode: 'friend', joinCode: parsed.roomCode });
      setPage('Play');
    } else if (parsed.kind === 'add_friend') {
      try {
        window.history.replaceState(null, '', '/');
      } catch {
        // Ignore history restrictions
      }
      setPendingFriendUsername(parsed.username);
      setPage('Friends');
    } else if (savedPendingCode && /^[A-Z0-9]{4,12}$/.test(savedPendingCode)) {
      setLaunchConfig({ mode: 'friend', joinCode: savedPendingCode });
      setPage('Play');
    } else if (autostart === '1') {
      setLaunchConfig({ mode: 'ai', timeControl: '10+0', autoStart: true });
      setPage('Play');
    }
  }, [setPage, setPendingFriendUsername]);

  useEffect(() => {
    const unlockOnce = () => {
      chessSound.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    return () => window.removeEventListener('pointerdown', unlockOnce);
  }, []);

  // Warm the most-visited lazy routes once the main thread is idle (helps mobile tap speed).
  useEffect(() => {
    const warm = () => {
      prefetchPage('Play');
      prefetchPage('Leaderboard');
      prefetchPage('Shop');
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warm, { timeout: 2200 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(warm, 1400);
    return () => window.clearTimeout(t);
  }, []);

  function handleQuickStart(opts: {
    mode: GameMode;
    timeControl?: string;
    openCustom?: boolean;
    spectateGameId?: string;
    initialMove?: { from: Square; to: Square; promotion?: PieceSymbol };
  }) {
    chessSound.playUiClick();
    setLaunchConfig({
      mode: opts.mode,
      timeControl: opts.timeControl,
      openCustom: opts.openCustom,
      spectateGameId: opts.spectateGameId,
      initialMove: opts.initialMove,
      autoStart: opts.mode === 'ai' || opts.mode === 'local' || opts.mode === 'ai_vs_ai',
    });
    setPage('Play');
  }

  function handleNavigate(target: PageId) {
    chessSound.playUiClick();
    setPage(target);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  }

  const navItems: NavItem[] = isAdmin
    ? [...PRIMARY_NAV, { id: 'Admin', label: 'Admin', icon: ShieldCheck, group: 'account' }]
    : PRIMARY_NAV;

  const startItems = navItems.filter((i) => i.group === 'start');
  const competeItems = navItems.filter((i) => i.group === 'compete');
  const accountItems = navItems.filter((i) => i.group === 'account');

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const active = page === item.id;
    const isFriends = item.id === 'Friends';
    return (
      <button
        key={item.id}
        type="button"
        onMouseEnter={() => prefetchPage(item.id)}
        onFocus={() => prefetchPage(item.id)}
        onClick={() => handleNavigate(item.id)}
        className={`relative w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[14px] border transition-all duration-200 whitespace-nowrap ${
          active
            ? 'ind-nav-active bg-[#E4B43B]/16 dark:bg-[#E4B43B]/14 border-[#C9971F]/38 dark:border-[#E4B43B]/32 text-[#16201B] dark:text-[#F8F3E6] font-semibold shadow-[inset_0_1px_0_rgba(255,248,220,0.22)]'
            : 'border-transparent text-[#49534E] dark:text-[#9CB0A6] hover:bg-[#1C5E44]/7 dark:hover:bg-white/[0.06] hover:text-[#161E1A] dark:hover:text-[#F5EFE2] font-medium'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            size={17}
            className={`shrink-0 ${
              active ? 'text-[#8F6A00] dark:text-[#DFB247]' : 'text-[#737882] dark:text-[#767D8A]'
            }`}
          />
          <span>{item.label}</span>
        </span>
        {item.id === 'Missions' && claimableMissionsCount > 0 ? (
          <span
            data-testid="nav-missions-ready-badge"
            className="font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-[#DFB247] text-[#111610]"
          >
            {claimableMissionsCount}
          </span>
        ) : isFriends && profile && pendingFriendReqCount > 0 ? (
          <span
            data-testid="nav-friends-pending-badge"
            className="font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-[#DFB247] text-[#111610]"
          >
            {pendingFriendReqCount}
          </span>
        ) : isFriends && profile ? (
          <span
            data-testid="nav-friends-count"
            className="font-mono-num text-xs text-[#717580] dark:text-[#8E93A0]"
          >
            {friendsCount}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden text-[#161A18] dark:text-[#F3EFE4] flex">
      {/* Subtle Heritage Emerald & Brass Ambient Layer */}
      <div className="ind-ambient-backdrop" aria-hidden="true">
        <span className="ind-mote w-1 h-1 left-[18%] bottom-[16%]" style={{ animationDelay: '0s', animationDuration: '22s' }} />
        <span className="ind-mote w-1.5 h-1.5 left-[64%] bottom-[22%]" style={{ animationDelay: '5s', animationDuration: '26s' }} />
        <span className="ind-mote w-1 h-1 left-[86%] bottom-[14%]" style={{ animationDelay: '10s', animationDuration: '24s' }} />
      </div>

      {/* Frosted Glass Left Navigation Rail (Desktop) */}
      <aside className="ind-glass-chrome relative z-20 hidden lg:flex lg:flex-col w-56 shrink-0 border-r sticky top-0 h-screen">
        <div className="h-14 px-4 flex items-center border-b border-[#8C6C2A]/18 dark:border-[#DAB24C]/16">
          <button
            type="button"
            onClick={() => handleNavigate('Home')}
            className="text-left focus:outline-none"
          >
            <BrandLogo size="md" showWordmark />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Main navigation">
          <div className="space-y-0.5">{startItems.map(renderNavButton)}</div>

          <div className="border-t border-[#EAE8E1] dark:border-[#21262D] pt-3 space-y-0.5">
            {competeItems.map(renderNavButton)}
          </div>

          <div className="border-t border-[#EAE8E1] dark:border-[#21262D] pt-3 space-y-0.5">
            {accountItems.map(renderNavButton)}
          </div>
        </nav>

        {/* Clean Guest Sign-In / Theme Utility Footer inside Rail */}
        {!profile && (
          <div className="p-3 border-t border-[#ECECE8] dark:border-[#D8B24C]/14">
            <button
              type="button"
              onClick={() => {
                chessSound.playUiClick();
                void handleGoogleLogin();
              }}
              className="ind-cta-brass w-full py-2.5 px-3 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer"
            >
              Sign in with Google
            </button>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Consistent Top Bar across Desktop & Mobile, Menu & In-Game Screens */}
        <TopBar
          onNavigate={handleNavigate}
          notifOpen={notifOpen}
          onToggleNotif={() => {
            const nextOpen = !notifOpen;
            setNotifOpen(nextOpen);
            if (nextOpen) void refreshNotifications();
          }}
        />

        {/* Notifications Popover */}
        {profile && notifOpen && (
          <div
            className="fixed inset-0 z-40"
            onClick={() => setNotifOpen(false)}
          >
            <div
              className="ind-modal-panel fixed top-16 right-4 lg:right-10 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border p-4 z-50"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 mb-2 border-b ind-modal-divider">
                <span className="text-xs font-semibold">Notifications</span>
                <div className="flex items-center gap-2">
                  {notifications.some((n) => !n.read) && (
                    <button
                      type="button"
                      onClick={async () => {
                        const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
                        await markAllNotificationsRead(unreadIds);
                        await refreshNotifications();
                      }}
                      className="text-[11px] font-semibold text-[#8F6A00] dark:text-[#DFB247] hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-[#52555E] dark:text-[#9CA3AF]"
                    aria-label="Close notifications"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] py-5 text-center">
                  You are all caught up.
                </p>
              ) : (
                <ul className="max-h-72 overflow-y-auto divide-y divide-[#ECECE8] dark:divide-[#D8B24C]/12">
                  {notifications.map((n) => (
                    <li key={n.id} className="py-2.5 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold">{n.title}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          {!n.read && (
                            <button
                              type="button"
                              onClick={async () => {
                                await markNotificationRead(n.id);
                                await refreshNotifications();
                              }}
                              className="text-[11px] font-semibold text-[#141518] dark:text-[#E5E7EB] underline whitespace-nowrap"
                            >
                              Mark read
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Dismiss notification ${n.title}`}
                            onClick={async () => {
                              await deleteNotification(n.id);
                              await refreshNotifications();
                            }}
                            className="text-[#8E93A0] hover:text-rose-500 transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">{n.body}</p>
                      {n.type === 'friend_request' && n.fromUid && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busyNotifId === n.id}
                            onClick={async () => {
                              if (!profile) return;
                              setBusyNotifId(n.id);
                              try {
                                const res = await respondFriendRequestByUsers(profile.uid, n.fromUid, true);
                                await markNotificationRead(n.id);
                                await Promise.all([refreshNotifications(), refreshSocialCounts()]);
                                if (res.status === 'accepted') {
                                  notify('Friend request accepted!', 'success');
                                } else {
                                  notify('This friend request was already handled.', 'info');
                                }
                              } catch (err) {
                                notify(
                                  err instanceof Error ? err.message : 'Unable to accept friend request.',
                                  'error',
                                );
                              } finally {
                                setBusyNotifId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-[11px] font-bold disabled:opacity-50"
                          >
                            <Check size={12} /> Accept
                          </button>
                          <button
                            type="button"
                            disabled={busyNotifId === n.id}
                            onClick={async () => {
                              if (!profile) return;
                              setBusyNotifId(n.id);
                              try {
                                await respondFriendRequestByUsers(profile.uid, n.fromUid, false);
                                await markNotificationRead(n.id);
                                await Promise.all([refreshNotifications(), refreshSocialCounts()]);
                                notify('Friend request declined.', 'info');
                              } catch (err) {
                                notify(
                                  err instanceof Error ? err.message : 'Unable to decline request.',
                                  'error',
                                );
                              } finally {
                                setBusyNotifId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded-md border border-[#D8D8D4] dark:border-[#D8B24C]/18 text-[11px] font-semibold disabled:opacity-50"
                          >
                            Decline
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void markNotificationRead(n.id);
                              setNotifOpen(false);
                              setPage('Friends');
                            }}
                            className="text-[11px] font-semibold text-[#8F6A00] dark:text-[#DFB247] hover:underline ml-auto"
                          >
                            View Friends
                          </button>
                        </div>
                      )}
                      {n.linkGameId && (
                        <button
                          type="button"
                          disabled={busyNotifId === n.id}
                          onClick={async () => {
                            if (!profile) return;
                            setBusyNotifId(n.id);
                            try {
                              await markNotificationRead(n.id);
                              void refreshNotifications();
                              const room = await fetchGameById(n.linkGameId);
                              if (!room) {
                                notify('This match invite has expired or been removed.', 'info');
                                return;
                              }
                              const alreadyInRoom = room.participantUids.includes(profile.uid);
                              if (room.status !== 'waiting' && !(alreadyInRoom && room.status === 'active')) {
                                notify('This match invite is no longer active.', 'info');
                                return;
                              }
                              if (!alreadyInRoom) {
                                await joinWaitingGame(n.linkGameId, profile);
                              }
                              setActiveOnlineGameId(n.linkGameId);
                              setPage('Play');
                              setNotifOpen(false);
                            } catch (err) {
                              notify(
                                err instanceof Error ? err.message : 'Unable to join match.',
                                'error',
                              );
                            } finally {
                              setBusyNotifId(null);
                            }
                          }}
                          className="text-xs font-semibold text-[#8F6A00] dark:text-[#DFB247] hover:underline disabled:opacity-50"
                        >
                          {busyNotifId === n.id ? 'Joining match...' : 'Accept & join match'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Full-Height Spacious Main Arena (Banned/Suspended Guard: allowIfBanned = true ONLY on /ticket routes) */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 py-5 lg:py-8 pb-24 lg:pb-12">
          {isRestrictedAccount && page !== 'Tickets' ? (
            <div className="max-w-lg mx-auto rounded-2xl border border-rose-500/40 bg-white dark:bg-[#0D1C16]/88 p-6 sm:p-8 text-center space-y-4">
              <ShieldAlert size={34} className="mx-auto text-rose-500" />
              <h1 className="font-display text-2xl font-bold text-[#141518] dark:text-[#F4F5F7]">
                Account {profile?.status === 'banned' ? 'Banned' : 'Suspended'}
              </h1>
              <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] leading-relaxed">
                {profile?.statusReason || 'Your account access has been restricted by moderation.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => navigateTicket('/ticket')}
                  className="px-4 py-2.5 rounded-xl bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold"
                >
                  Submit Appeal (/ticket)
                </button>
                <button
                  type="button"
                  onClick={() => navigateTicket('/ticket/status')}
                  className="px-4 py-2.5 rounded-xl border border-[#D8D8D4] dark:border-[#D8B24C]/18 text-xs font-semibold"
                >
                  View Appeal Status
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="px-4 py-2.5 rounded-xl border border-rose-400/50 text-rose-600 dark:text-rose-400 text-xs font-semibold"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <ErrorBoundary
              variant="route"
              resetKey={`${page}:${routeRetryNonce}`}
              label={page}
              onRetry={() => {
                resetLazyRoute(page);
                setRouteRetryNonce((n) => n + 1);
              }}
            >
              <Suspense
                fallback={
                  <div
                    role="status"
                    aria-live="polite"
                    className="min-h-[40vh] flex items-center justify-center gap-3 text-sm font-semibold text-[#717580] dark:text-[#9CA3AF]"
                  >
                    <span className="h-5 w-5 rounded-full border-2 border-[#E4B43B] border-t-transparent animate-spin" />
                    Loading IND Chess...
                  </div>
                }
              >
                <div key={`${page}:${routeRetryNonce}`} className="ind-page-enter">
                  {page === 'Home' && <HomePage onQuickStart={handleQuickStart} />}
                  {page === 'Play' && (
                    <PlayPage
                      launchConfig={launchConfig}
                      onClearLaunch={() => setLaunchConfig(null)}
                    />
                  )}
                  {page === 'Shop' && <ShopPage />}
                  {page === 'Learn' && <LearnPage />}
                  {page === 'Puzzles' && <PuzzlesPage />}
                  {page === 'Missions' && <MissionsPage onQuickStart={handleQuickStart} />}
                  {page === 'Analysis' && <AnalysisPage />}
                  {page === 'Leaderboard' && <LeaderboardPage />}
                  {page === 'Friends' && <FriendsPage />}
                  {page === 'History' && <HistoryPage />}
                  {page === 'Profile' && <ProfilePage />}
                  {page === 'Settings' && <SettingsPage />}
                  {page === 'Tickets' && <TicketsPage />}
                  {page === 'Admin' && <AdminPage />}
                </div>
              </Suspense>
            </ErrorBoundary>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="app-mobile-nav ind-glass-chrome lg:hidden fixed bottom-0 inset-x-0 z-30 h-15 border-t grid grid-cols-5"
        aria-label="Mobile navigation"
      >
        {[
          { id: 'Home' as PageId, label: 'Home', icon: Home },
          { id: 'Play' as PageId, label: 'Play', icon: Swords },
          { id: 'Shop' as PageId, label: 'Shop', icon: ShoppingBag },
          { id: 'Puzzles' as PageId, label: 'Puzzles', icon: Puzzle },
        ].map((item) => {
          const Icon = item.icon;
          const active = page === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onMouseEnter={() => prefetchPage(item.id)}
              onFocus={() => prefetchPage(item.id)}
              onClick={() => handleNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active
                  ? 'text-[#8F6A00] dark:text-[#DFB247] font-semibold'
                  : 'text-[#52555E] dark:text-[#8E93A0]'
              }`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            chessSound.playUiClick();
            setMobileMenuOpen((prev) => !prev);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            mobileMenuOpen
              ? 'text-[#8F6A00] dark:text-[#DFB247] font-semibold'
              : 'text-[#52555E] dark:text-[#8E93A0]'
          }`}
        >
          {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          <span>More</span>
        </button>
      </nav>

      {/* Mobile "More" Sheet — Heritage Emerald Glass */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-[#050C09]/68 backdrop-blur-[4px] flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More navigation"
            className="w-full rounded-t-2xl bg-[#F7F2E7]/96 dark:bg-[#0B1B15]/96 backdrop-blur-2xl border-t border-[#9E7412]/28 dark:border-[#DFB247]/22 px-5 pt-3 pb-7 space-y-4 shadow-[0_-18px_48px_-14px_rgba(0,0,0,0.65)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto w-10 h-1 rounded-full bg-[#9E7412]/30 dark:bg-[#DFB247]/25" aria-hidden="true" />
            <div className="flex items-center justify-between pb-1 border-b border-[#8C6C2A]/16 dark:border-[#D8B24C]/14">
              <BrandLogo size="sm" showWordmark />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={prefs.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                  onClick={() => {
                    chessSound.playUiClick();
                    updatePreferences({ theme: prefs.theme === 'dark' ? 'light' : 'dark' });
                  }}
                  className="p-2 rounded-lg border border-[#8C6C2A]/20 dark:border-[#D8B24C]/18 bg-[#EFE8D9]/80 dark:bg-[#12261E]/85 text-[#49534E] dark:text-[#C5D1CA] hover:border-[#DFB247]/40 transition-colors"
                >
                  {prefs.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="p-2 rounded-lg border border-transparent hover:border-[#8C6C2A]/20 dark:hover:border-[#D8B24C]/18 text-[#49534E] dark:text-[#9CB0A6] hover:text-[#16201B] dark:hover:text-[#F4EFE2] transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            {(() => {
              const moreItems = navItems.filter(
                (item) => !['Home', 'Play', 'Shop', 'Puzzles'].includes(item.id),
              );
              const hasOddTail = moreItems.length % 2 === 1;
              return (
                <div className="grid grid-cols-2 gap-2">
                  {moreItems.map((item, idx) => {
                    const Icon = item.icon;
                    const active = page === item.id;
                    const isFriends = item.id === 'Friends';
                    const isOddLast = hasOddTail && idx === moreItems.length - 1;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => prefetchPage(item.id)}
                        onFocus={() => prefetchPage(item.id)}
                        onClick={() => handleNavigate(item.id)}
                        className={`flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl border text-sm transition-all ${
                          isOddLast ? 'col-span-2' : ''
                        } ${
                          active
                            ? 'bg-[#E4B43B]/16 dark:bg-[#E4B43B]/14 border-[#C9971F]/38 dark:border-[#DFB247]/34 text-[#16201B] dark:text-[#F7F1E2] font-semibold'
                            : 'bg-[#EFE8D9]/75 dark:bg-[#10231C]/82 border-[#8C6C2A]/16 dark:border-[#D8B24C]/14 text-[#3F4A44] dark:text-[#C0CFC7] hover:bg-[#E8DFCC] dark:hover:bg-[#163026] font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            size={16}
                            className={
                              active
                                ? 'text-[#9E7412] dark:text-[#DFB247] shrink-0'
                                : 'text-[#6B7670] dark:text-[#86A094] shrink-0'
                            }
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {isFriends && profile && pendingFriendReqCount > 0 ? (
                          <span className="font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-[#E4B43B] text-[#111610]">
                            {pendingFriendReqCount}
                          </span>
                        ) : isFriends && profile ? (
                          <span className="font-mono-num text-xs opacity-75">{friendsCount}</span>
                        ) : isOddLast && item.id === 'Tickets' ? (
                          <span className="text-[11px] text-[#6B7670] dark:text-[#7E968A] font-normal">
                            Support &amp; appeals
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })()}
            {!profile && (
              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setMobileMenuOpen(false);
                  void handleGoogleLogin();
                }}
                className="ind-cta-brass w-full py-3 rounded-xl text-sm font-bold cursor-pointer"
              >
                Sign in with Google
              </button>
            )}
          </div>
        </div>
      )}

      {/* First-Time Onboarding Modal */}
      {firebaseUser && needsOnboarding && (
        <OnboardingModal
          user={firebaseUser}
          theme={prefs.theme}
          boardTheme={prefs.boardTheme}
          soundEnabled={prefs.soundEnabled}
          showCoordinates={prefs.showCoordinates}
          onComplete={(createdProfile) => setProfileDirect(createdProfile)}
          onCancelSignOut={() => void handleLogout()}
        />
      )}

      {/* Live Friend-Challenge / Quick-Rematch Toast Banner (visible across pages) */}
      {liveChallengeToast && profile && (
        <div
          role="alert"
          data-testid="global-rematch-toast"
          className="fixed bottom-20 lg:bottom-auto lg:top-20 left-4 right-4 sm:left-auto sm:right-4 sm:w-80 z-[68] rounded-2xl border border-[#DFB247]/55 bg-[#FBF8F1]/96 dark:bg-[#0B1B15]/96 backdrop-blur-xl shadow-2xl p-3.5 flex flex-col gap-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#9E7412] dark:text-[#F2CF6C]">
                {liveChallengeToast.type === 'rematch' ? 'Quick Rematch Ready' : 'Live Match Invite'}
              </div>
              <div className="text-xs text-[#141518] dark:text-[#FAF5E8] truncate mt-0.5">
                {liveChallengeToast.body || liveChallengeToast.title}
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss challenge notification"
              onClick={() =>
                setDismissedInviteIds((prev) => [...prev, liveChallengeToast.id])
              }
              className="p-1 text-[#52555E] dark:text-[#A9B8B0] hover:text-[#141518] dark:hover:text-[#FAF5E8] cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busyNotifId === liveChallengeToast.id}
              onClick={async () => {
                setBusyNotifId(liveChallengeToast.id);
                try {
                  await markNotificationRead(liveChallengeToast.id);
                  void refreshNotifications();
                  const room = await fetchGameById(liveChallengeToast.linkGameId);
                  if (!room) {
                    notify('This match invite has expired.', 'info');
                    return;
                  }
                  const alreadyInRoom = room.participantUids.includes(profile.uid);
                  if (room.status !== 'waiting' && !(alreadyInRoom && room.status === 'active')) {
                    notify('This match invite is no longer active.', 'info');
                    return;
                  }
                  if (!alreadyInRoom) {
                    await joinWaitingGame(liveChallengeToast.linkGameId, profile);
                  }
                  setActiveOnlineGameId(liveChallengeToast.linkGameId);
                  setPage('Play');
                } catch (err) {
                  notify(
                    err instanceof Error ? err.message : 'Unable to join match.',
                    'error',
                  );
                } finally {
                  setBusyNotifId(null);
                }
              }}
              className="flex-1 ind-cta-brass py-1.5 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {busyNotifId === liveChallengeToast.id ? 'Joining…' : 'Accept & Play'}
            </button>
            <button
              type="button"
              onClick={() => {
                setDismissedInviteIds((prev) => [...prev, liveChallengeToast.id]);
              }}
              className="ind-btn-glass px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Later
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification Banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-16 left-1/2 -translate-x-1/2 lg:top-auto lg:left-auto lg:translate-x-0 lg:bottom-6 lg:right-4 z-[70] max-w-[calc(100vw-2rem)] sm:max-w-sm px-4 py-2.5 rounded-xl shadow-lg backdrop-blur-xl border text-xs font-semibold pointer-events-none ${
            toast.tone === 'error'
              ? 'bg-rose-50/95 dark:bg-rose-950/90 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : toast.tone === 'success'
                ? 'bg-[#F8F3E8]/95 dark:bg-[#0D1E17]/94 border-[#C9971F]/45 dark:border-[#DFB247]/38 text-[#16201B] dark:text-[#F4EFE2]'
                : 'bg-[#F8F3E8]/95 dark:bg-[#0D1E17]/94 border-[#8C6C2A]/24 dark:border-[#D8B24C]/22 text-[#16201B] dark:text-[#F4EFE2]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
