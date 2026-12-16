import { ArrowLeft, Bell, Moon, Sun, Trophy } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatAbbreviatedNumber } from '../chess/progression';
import { chessSound } from '../chess/sound';
import { AvatarDisplay } from './AvatarDisplay';
import { BrandLogo } from './BrandLogo';
import type { PageId } from '../chess/types';

interface TopBarProps {
  onNavigate: (page: PageId) => void;
  notifOpen: boolean;
  onToggleNotif: () => void;
}

const PAGE_LABELS: Record<PageId, string> = {
  Home: 'Arena Home',
  Play: 'Match Arena',
  Shop: 'Cosmetic Shop',
  Learn: 'Chess Academy',
  Puzzles: 'Tactical Puzzles',
  Analysis: 'Game Analysis',
  Leaderboard: 'Leaderboard',
  Friends: 'Friends & Challenges',
  History: 'Match History',
  Profile: 'Player Profile',
  Settings: 'Settings',
  Tickets: 'Support & Appeals',
  Admin: 'Admin Console',
};

function GemIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <polygon
        points="6,3 18,3 22,9 12,21 2,9"
        fill="#38BDF8"
        stroke="#0284C7"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <polygon points="6,3 18,3 15,9 9,9" fill="#BAE6FD" opacity="0.7" />
      <polygon points="9,9 15,9 12,21" fill="#0EA5E9" opacity="0.65" />
    </svg>
  );
}

function CoinIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="#E8B400" stroke="#9A7200" strokeWidth="1.4" />
      <circle cx="12" cy="12" r="6.5" fill="#FACC15" opacity="0.55" />
      <path
        d="M12 7.5v9M10 9.5h3a1.5 1.5 0 0 1 0 3h-2a1.5 1.5 0 0 0 0 3h3"
        fill="none"
        stroke="#785600"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TopBar({ onNavigate, notifOpen, onToggleNotif }: TopBarProps) {
  const {
    page,
    profile,
    prefs,
    wallet,
    levelInfo,
    effectiveUserElo,
    unreadCount,
    activeEvents,
    updatePreferences,
  } = useApp();

  const elo = profile ? profile.rating : effectiveUserElo;
  const activeEventFlags = [
    activeEvents.doubleCoins ? '2x Coins' : '',
    activeEvents.doubleExp ? '2x EXP' : '',
    activeEvents.doubleGems ? '2x Gems' : '',
  ].filter(Boolean);

  return (
    <header
      data-testid="app-top-bar"
      className="sticky top-0 z-30 h-14 border-b border-[#E5E5E2] dark:border-[#222222] bg-white/95 dark:bg-[#121212]/95 backdrop-blur-sm px-2 sm:px-6 lg:px-10 flex items-center justify-between gap-1.5 sm:gap-4"
    >
      {/* Left: Mobile Brand Logo (Home) / Back Button (Sub-pages) */}
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        <button
          type="button"
          onClick={() => {
            chessSound.playUiClick();
            onNavigate('Home');
          }}
          className={`${
            page === 'Home' ? 'flex' : 'hidden sm:flex'
          } lg:hidden items-center shrink-0 min-h-[40px]`}
          aria-label="Go to IND Chess home"
        >
          <BrandLogo size="sm" />
          <span className="hidden sm:inline-block ml-2 font-display text-[15px] font-extrabold tracking-tight text-[#141518] dark:text-[#F4F5F7] whitespace-nowrap">
            IND <span className="text-[#B58900] dark:text-[#E8B400]">CHESS</span>
          </span>
        </button>

        {page !== 'Home' && (
          <button
            type="button"
            data-testid="top-bar-back"
            aria-label="Back to home"
            onClick={() => {
              chessSound.playUiClick();
              onNavigate('Home');
            }}
            className="inline-flex items-center justify-center gap-1 w-8 h-8 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 rounded-lg bg-[#F0F0EC] lg:bg-transparent dark:bg-[#1E1E1E] lg:dark:bg-transparent text-xs font-semibold text-[#141518] lg:text-[#52555E] dark:text-[#F4F5F7] lg:dark:text-[#9CA3AF] hover:bg-[#EAEAE6] dark:hover:bg-[#1C1C1C] hover:text-[#141518] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft size={14} />
            <span className="hidden sm:inline">Back</span>
          </button>
        )}

        <span className="hidden lg:inline-block text-sm font-semibold text-[#141518] dark:text-[#F4F5F7] truncate">
          {PAGE_LABELS[page]}
        </span>

        {activeEventFlags.length > 0 && (
          <span
            data-testid="top-bar-event-pill"
            className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full bg-[#E8B400]/15 border border-[#E8B400]/40 text-[11px] font-bold text-[#B58900] dark:text-[#E8B400] whitespace-nowrap shrink-0"
          >
            {activeEventFlags.join(' · ')}
          </span>
        )}
      </div>

      {/* Right Cluster: Evenly-Spaced Rounded Currency Pills + Utility + Profile Header */}
      <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
        {/* Currency Bar: Gems & Coins */}
        <div
          data-testid="currency-bar"
          aria-label="Player currencies"
          className="flex items-center gap-1 sm:gap-2"
        >
          <div
            title={`${wallet.gems.toLocaleString()} Gems`}
            data-testid="currency-gems"
            className="inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-[#F2F2EE] dark:bg-[#191919] border border-[#E2E2DC] dark:border-[#292929] min-h-[28px] sm:min-h-[34px]"
          >
            <GemIcon />
            <span className="font-mono-num text-[11px] sm:text-xs font-bold text-[#0F172A] dark:text-[#F4F5F7] leading-none">
              {formatAbbreviatedNumber(wallet.gems)}
            </span>
          </div>

          <div
            title={`${wallet.coins.toLocaleString()} Coins`}
            data-testid="currency-coins"
            className="inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-[#F2F2EE] dark:bg-[#191919] border border-[#E2E2DC] dark:border-[#292929] min-h-[28px] sm:min-h-[34px]"
          >
            <CoinIcon />
            <span className="font-mono-num text-[11px] sm:text-xs font-bold text-[#0F172A] dark:text-[#F4F5F7] leading-none">
              {formatAbbreviatedNumber(wallet.coins)}
            </span>
          </div>
        </div>

        {/* Quick Leaderboard Access (Always 1 tap on Desktop & Mobile) */}
        <button
          type="button"
          data-testid="top-bar-leaderboard"
          aria-label="Open Leaderboard"
          title="Leaderboard"
          onClick={() => {
            chessSound.playUiClick();
            onNavigate('Leaderboard');
          }}
          className={`inline-flex items-center justify-center w-7 h-7 sm:w-9 sm:h-9 rounded-full border transition-colors shrink-0 ${
            page === 'Leaderboard'
              ? 'border-[#E8B400] bg-[#E8B400] text-[#0F0F0F]'
              : 'border-[#E2E2DC] dark:border-[#292929] bg-[#F2F2EE] dark:bg-[#191919] text-[#B58900] dark:text-[#E8B400] hover:border-[#E8B400]'
          }`}
        >
          <Trophy size={14} />
        </button>

        {/* Utility Icons (Theme on sm+, Notifications when signed in) */}
        <button
          type="button"
          aria-label={prefs.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={() => {
            chessSound.playUiClick();
            updatePreferences({ theme: prefs.theme === 'dark' ? 'light' : 'dark' });
          }}
          className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#52555E] dark:text-[#9CA3AF] hover:bg-[#F0F0EC] dark:hover:bg-[#1C1C1C] hover:text-[#141518] dark:hover:text-white transition-colors"
        >
          {prefs.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        {profile && (
          <button
            type="button"
            aria-label="Notifications"
            aria-expanded={notifOpen}
            onClick={() => {
              chessSound.playUiClick();
              onToggleNotif();
            }}
            className="relative inline-flex items-center justify-center w-7 h-7 sm:w-9 sm:h-9 rounded-lg text-[#52555E] dark:text-[#9CA3AF] hover:bg-[#F0F0EC] dark:hover:bg-[#1C1C1C] hover:text-[#141518] dark:hover:text-white transition-colors shrink-0"
          >
            <Bell size={15} />
            {unreadCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#E8B400] text-[#0F0F0F] font-mono-num text-[9px] font-bold flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>
        )}

        {/* Top-Right Profile Header: Avatar/Logo + Lv. X · Y ELO */}
        <button
          type="button"
          data-testid="top-right-profile"
          onClick={() => {
            chessSound.playUiClick();
            onNavigate('Profile');
          }}
          aria-label={
            profile
              ? `${profile.displayName}, Level ${levelInfo.level}, ${elo} ELO`
              : `Guest player, Level ${levelInfo.level}, ${elo} ELO`
          }
          className="inline-flex items-center gap-1 sm:gap-2 pl-0.5 pr-1.5 sm:pl-1 sm:pr-3 py-0.5 sm:py-1 rounded-full bg-[#F2F2EE] dark:bg-[#1A1A1A] hover:bg-[#E7E7E1] dark:hover:bg-[#232323] border border-[#E2E2DC] dark:border-[#2C2C2C] transition-colors min-h-[30px] sm:min-h-[38px] shrink-0"
        >
          {profile ? (
            <AvatarDisplay
              avatar={profile.avatar}
              alt={profile.displayName}
              sizeClass="w-5 h-5 sm:w-7 sm:h-7"
              textClass="text-[11px] sm:text-sm"
              roundedClass="rounded-full"
            />
          ) : (
            <AvatarDisplay
              avatar="preset:knight"
              alt="Guest player"
              sizeClass="w-5 h-5 sm:w-7 sm:h-7"
              textClass="text-[11px] sm:text-sm"
              roundedClass="rounded-full"
            />
          )}

          <div className="flex items-center gap-0.5 sm:gap-1.5 font-mono-num text-[10px] sm:text-xs font-semibold whitespace-nowrap leading-none">
            <span className="text-[#141518] dark:text-[#F4F5F7]">Lv.{levelInfo.level}</span>
            <span className="text-[#8E93A0]" aria-hidden="true">
              ·
            </span>
            <span className="text-[#B58900] dark:text-[#E8B400] font-bold">{elo} ELO</span>
          </div>
        </button>
      </div>
    </header>
  );
}
