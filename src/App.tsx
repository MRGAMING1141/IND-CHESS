import { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  History,
  Home,
  Menu,
  Microscope,
  Moon,
  Puzzle,
  Settings,
  ShieldCheck,
  Sun,
  Swords,
  Trophy,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useApp } from './context/AppContext';
import { OnboardingModal } from './components/OnboardingModal';
import { HomePage } from './pages/HomePage';
import { PlayPage, type PlayLaunchConfig } from './pages/PlayPage';
import { LearnPage } from './pages/LearnPage';
import { PuzzlesPage } from './pages/PuzzlesPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { FriendsPage } from './pages/FriendsPage';
import { HistoryPage } from './pages/HistoryPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminPage } from './pages/AdminPage';
import { VerifiedBadge } from './components/VerifiedBadge';
import { AvatarDisplay } from './components/AvatarDisplay';
import { markNotificationRead } from './lib/socialService';
import { joinWaitingGame } from './lib/multiplayerService';
import type { GameMode, PageId } from './chess/types';

interface NavItem {
  id: PageId;
  label: string;
  icon: typeof Home;
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'Home', label: 'Home', icon: Home },
  { id: 'Play', label: 'Play', icon: Swords },
  { id: 'Puzzles', label: 'Puzzles', icon: Puzzle },
  { id: 'Learn', label: 'Learn', icon: BookOpen },
  { id: 'Analysis', label: 'Analysis', icon: Microscope },
  { id: 'Leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'Friends', label: 'Friends', icon: Users },
  { id: 'History', label: 'History', icon: History },
  { id: 'Profile', label: 'Profile', icon: UserRound },
  { id: 'Settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const {
    page,
    setPage,
    firebaseUser,
    profile,
    needsOnboarding,
    isAdmin,
    notifications,
    unreadCount,
    prefs,
    toast,
    handleGoogleLogin,
    handleLogout,
    setProfileDirect,
    updatePreferences,
    setActiveOnlineGameId,
    notify,
  } = useApp();

  const [launchConfig, setLaunchConfig] = useState<PlayLaunchConfig | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Deep link support for ?join=ROOMCODE or ?autostart=1
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get('join');
    const autostart = params.get('autostart');
    if (joinCode && /^[A-Za-z0-9]{4,12}$/.test(joinCode.trim())) {
      setLaunchConfig({ mode: 'friend', joinCode: joinCode.trim().toUpperCase() });
      setPage('Play');
    } else if (autostart === '1') {
      setLaunchConfig({ mode: 'ai', timeControl: '10+0', autoStart: true });
      setPage('Play');
    }
  }, [setPage]);

  function handleQuickStart(opts: {
    mode: GameMode;
    timeControl?: string;
    openCustom?: boolean;
    spectateGameId?: string;
  }) {
    setLaunchConfig({
      mode: opts.mode,
      timeControl: opts.timeControl,
      openCustom: opts.openCustom,
      spectateGameId: opts.spectateGameId,
      autoStart: opts.mode === 'ai' || opts.mode === 'local' || opts.mode === 'ai_vs_ai',
    });
    setPage('Play');
  }

  function handleNavigate(target: PageId) {
    setPage(target);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  }

  const navItems: NavItem[] = isAdmin
    ? [...PRIMARY_NAV, { id: 'Admin', label: 'Admin', icon: ShieldCheck }]
    : PRIMARY_NAV;

  return (
    <div className="min-h-screen bg-[#F5F7F3] dark:bg-[#0E1411] text-[#141D18] dark:text-[#F2F4EE] flex">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 border-r border-[#DCE3DA] dark:border-[#222E27] bg-white dark:bg-[#121A16] sticky top-0 h-screen">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-[#E7ECE5] dark:border-[#202B25]">
          <button
            type="button"
            onClick={() => handleNavigate('Home')}
            className="flex items-center gap-2.5 text-left"
          >
            <span
              className="w-8 h-8 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] flex items-center justify-center text-lg font-semibold leading-none"
              aria-hidden="true"
            >
              ♞
            </span>
            <div>
              <div className="font-display text-base font-semibold leading-none tracking-tight">
                IND Chess
              </div>
              <div className="text-[11px] text-[#55635B] dark:text-[#8E9D93] mt-0.5">
                Play · Learn · Improve
              </div>
            </div>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#EFF4EE] dark:bg-[#1E2B23] text-[#1F5E3B] dark:text-[#B8E08A] font-semibold'
                    : 'text-[#425048] dark:text-[#A4B2A9] hover:bg-[#F5F7F3] dark:hover:bg-[#18221D]'
                }`}
              >
                <Icon size={17} className="shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E7ECE5] dark:border-[#202B25]">
          {profile ? (
            <button
              type="button"
              onClick={() => handleNavigate('Profile')}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[#F5F7F3] dark:hover:bg-[#18221D] text-left"
            >
              <AvatarDisplay
                avatar={profile.avatar}
                alt={profile.displayName}
                sizeClass="w-8 h-8"
                textClass="text-base"
                roundedClass="rounded-lg"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate flex items-center gap-1">
                  <span className="truncate">{profile.displayName}</span>
                  {profile.verified && <VerifiedBadge size={14} />}
                </div>
                <div className="font-mono-num text-[11px] text-[#55635B] dark:text-[#8E9D93] truncate">
                  @{profile.username} · {profile.rating}
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleGoogleLogin()}
              className="w-full py-2.5 px-3 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold hover:opacity-90 whitespace-nowrap"
            >
              Continue with Google
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Clean 3-Zone Top Header */}
        <header className="h-14 sticky top-0 z-30 border-b border-[#DCE3DA] dark:border-[#222E27] bg-white/95 dark:bg-[#121A16]/95 backdrop-blur-xs px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => handleNavigate('Home')}
              className="lg:hidden flex items-center gap-2 shrink-0"
            >
              <span
                className="w-7 h-7 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] flex items-center justify-center text-base font-semibold leading-none"
                aria-hidden="true"
              >
                ♞
              </span>
              <span className="font-display text-base font-semibold whitespace-nowrap">
                IND Chess
              </span>
            </button>
            <span className="hidden lg:inline text-sm font-semibold text-[#141D18] dark:text-[#F2F4EE] whitespace-nowrap">
              {page}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Theme Toggle */}
            <button
              type="button"
              aria-label={prefs.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={() => updatePreferences({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })}
              className="p-2 rounded-lg border border-[#DCE3DA] dark:border-[#28352E] text-[#425048] dark:text-[#BAC6BD] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A] transition-colors shrink-0"
            >
              {prefs.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {/* Notifications Bell */}
            {profile && (
              <div className="relative">
                <button
                  type="button"
                  aria-label="Notifications"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  className="relative p-2 rounded-lg border border-[#DCE3DA] dark:border-[#28352E] text-[#425048] dark:text-[#BAC6BD] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A] transition-colors shrink-0"
                >
                  <Bell size={16} />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] font-mono-num text-[10px] font-bold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] shadow-lg p-3 z-40">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E7ECE5] dark:border-[#24312A]">
                      <span className="text-xs font-semibold">Notifications</span>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-[#55635B] dark:text-[#9AA89F]"
                        aria-label="Close notifications"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="text-xs text-[#55635B] dark:text-[#9AA89F] py-4 text-center">
                        You are all caught up.
                      </p>
                    ) : (
                      <ul className="max-h-72 overflow-y-auto divide-y divide-[#E7ECE5] dark:divide-[#24312A]">
                        {notifications.map((n) => (
                          <li key={n.id} className="py-2.5 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-[#141D18] dark:text-[#F2F4EE]">
                                {n.title}
                              </span>
                              {!n.read && (
                                <button
                                  type="button"
                                  onClick={() => void markNotificationRead(n.id)}
                                  className="text-[11px] font-semibold text-[#1F5E3B] dark:text-[#B8E08A] whitespace-nowrap shrink-0"
                                >
                                  Mark read
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-[#55635B] dark:text-[#9AA89F]">{n.body}</p>
                            {n.linkGameId && (
                              <button
                                type="button"
                                onClick={async () => {
                                  void markNotificationRead(n.id);
                                  if (profile) {
                                    try {
                                      await joinWaitingGame(n.linkGameId, profile);
                                    } catch (err) {
                                      notify(
                                        err instanceof Error ? err.message : 'Joining match room...',
                                        'info',
                                      );
                                    }
                                  }
                                  setActiveOnlineGameId(n.linkGameId);
                                  setPage('Play');
                                  setNotifOpen(false);
                                }}
                                className="text-xs font-semibold text-[#1F5E3B] dark:text-[#B8E08A] hover:underline"
                              >
                                Accept &amp; join match
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Auth CTA / Profile Chip */}
            {profile ? (
              <button
                type="button"
                onClick={() => handleNavigate('Profile')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE3DA] dark:border-[#28352E] text-xs font-semibold hover:border-[#1F5E3B] dark:hover:border-[#B8E08A] whitespace-nowrap shrink-0"
              >
                <span>@{profile.username}</span>
                {profile.verified && <VerifiedBadge size={14} />}
                <span className="font-mono-num text-[#55635B] dark:text-[#9AA89F]">
                  {profile.rating}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleLogin()}
                className="px-3.5 py-1.5 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
              >
                Sign in
              </button>
            )}
          </div>
        </header>

        {/* Main Workspace Container */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {page === 'Home' && <HomePage onQuickStart={handleQuickStart} />}
          {page === 'Play' && (
            <PlayPage
              launchConfig={launchConfig}
              onClearLaunch={() => setLaunchConfig(null)}
            />
          )}
          {page === 'Learn' && <LearnPage />}
          {page === 'Puzzles' && <PuzzlesPage />}
          {page === 'Analysis' && <AnalysisPage />}
          {page === 'Leaderboard' && <LeaderboardPage />}
          {page === 'Friends' && <FriendsPage />}
          {page === 'History' && <HistoryPage />}
          {page === 'Profile' && <ProfilePage />}
          {page === 'Settings' && <SettingsPage />}
          {page === 'Admin' && <AdminPage />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (<= 56px height, < 8% viewport height) */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 border-t border-[#DCE3DA] dark:border-[#222E27] bg-white/95 dark:bg-[#121A16]/95 backdrop-blur-xs grid grid-cols-5"
        aria-label="Mobile navigation"
      >
        {[
          { id: 'Home' as PageId, label: 'Home', icon: Home },
          { id: 'Play' as PageId, label: 'Play', icon: Swords },
          { id: 'Puzzles' as PageId, label: 'Puzzles', icon: Puzzle },
          { id: 'Learn' as PageId, label: 'Learn', icon: BookOpen },
        ].map((item) => {
          const Icon = item.icon;
          const active = page === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active
                  ? 'text-[#1F5E3B] dark:text-[#B8E08A] font-semibold'
                  : 'text-[#55635B] dark:text-[#9AA89F]'
              }`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            mobileMenuOpen
              ? 'text-[#1F5E3B] dark:text-[#B8E08A] font-semibold'
              : 'text-[#55635B] dark:text-[#9AA89F]'
          }`}
        >
          {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          <span>More</span>
        </button>
      </nav>

      {/* Mobile "More" Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/50 flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-white dark:bg-[#151D19] border-t border-[#DCE3DA] dark:border-[#28352E] p-5 pb-8 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-lg font-semibold">IND Chess Menu</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="p-1.5 rounded-lg text-[#55635B] dark:text-[#9AA89F]"
              >
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {navItems
                .filter((item) => !['Home', 'Play', 'Puzzles', 'Learn'].includes(item.id))
                .map((item) => {
                  const Icon = item.icon;
                  const active = page === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      className={`flex items-center gap-2.5 px-3.5 py-3 rounded-xl border text-sm font-medium ${
                        active
                          ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#EFF4EE] dark:bg-[#1E2B23] text-[#1F5E3B] dark:text-[#B8E08A]'
                          : 'border-[#DCE3DA] dark:border-[#28352E]'
                      }`}
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
            </div>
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

      {/* Toast Notification Banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-16 lg:bottom-6 right-4 z-50 max-w-sm px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold ${
            toast.tone === 'error'
              ? 'bg-rose-50 dark:bg-rose-950 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : toast.tone === 'success'
                ? 'bg-[#EFF6EE] dark:bg-[#1B2B20] border-[#1F5E3B] dark:border-[#B8E08A] text-[#143D26] dark:text-[#D5F0B2]'
                : 'bg-white dark:bg-[#1A241E] border-[#DCE3DA] dark:border-[#2E3E35] text-[#141D18] dark:text-[#F2F4EE]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
