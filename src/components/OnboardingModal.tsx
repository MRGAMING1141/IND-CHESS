import { useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import { AVATAR_PRESETS, COUNTRIES, type BoardThemeId, type ThemeMode, type UserPublicProfile } from '../chess/types';
import {
  canClaimOfficialHandle,
  OFFICIAL_VERIFIED_EMAIL,
  validateUsername,
} from '../chess/validation';
import { completeUserOnboarding, isUsernameAvailable } from '../lib/authService';
import { VerifiedBadge } from './VerifiedBadge';
import { AvatarPicker } from './AvatarPicker';

interface OnboardingModalProps {
  user: User;
  theme: ThemeMode;
  boardTheme: BoardThemeId;
  soundEnabled: boolean;
  showCoordinates: boolean;
  onComplete: (profile: UserPublicProfile) => void;
  onCancelSignOut: () => void;
}

export function OnboardingModal({
  user,
  theme,
  boardTheme,
  soundEnabled,
  showCoordinates,
  onComplete,
  onCancelSignOut,
}: OnboardingModalProps) {
  const isOfficialAccount =
    Boolean(user.emailVerified && user.email?.trim().toLowerCase() === OFFICIAL_VERIFIED_EMAIL);
  const allowOfficialHandle = Boolean(user.emailVerified && canClaimOfficialHandle(user.email));

  // Start username and display name blank so players explicitly choose their own identity
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatar, setAvatar] = useState<string>(AVATAR_PRESETS[0].id);
  const [country, setCountry] = useState('IN');
  const [bio, setBio] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [checking, setChecking] = useState(false);
  const [availMsg, setAvailMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleCheckAvailability() {
    setError(null);
    setAvailMsg(null);
    const localCheck = validateUsername(username, { allowOfficialHandle });
    if (!localCheck.valid) {
      setError(localCheck.error || 'Invalid username.');
      return;
    }
    setChecking(true);
    try {
      const res = await isUsernameAvailable(username, { allowOfficialHandle });
      if (res.available) {
        setAvailMsg(`"${username.trim()}" is available.`);
      } else {
        setError(res.error || 'Username already taken.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check username.');
    } finally {
      setChecking(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const check = validateUsername(username, { allowOfficialHandle });
    if (!check.valid) {
      setError(check.error || 'Invalid username.');
      return;
    }
    if (!displayName.trim()) {
      setError('Please enter a display name.');
      return;
    }
    if (!termsAccepted) {
      setError('Please accept the Fair Play & Platform Terms to continue.');
      return;
    }
    setSubmitting(true);
    try {
      const profile = await completeUserOnboarding(user, {
        username,
        displayName,
        avatar,
        country,
        bio,
        termsAccepted,
        theme,
        boardTheme,
        soundEnabled,
        showCoordinates,
      });
      onComplete(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create profile.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0A0F0C]/90 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Complete your IND Chess profile"
    >
      <div className="min-h-full flex items-start sm:items-center justify-center p-4 py-8">
        <div className="w-full max-w-lg rounded-2xl border border-[#D8DFD5] dark:border-[#2E3C34] bg-white dark:bg-[#151D19] p-5 sm:p-7 shadow-2xl">
          <div className="flex items-center gap-2 text-xs text-[#1F5E3B] dark:text-[#B8E08A] font-medium mb-1">
            <ShieldCheck size={15} />
            <span>First-time player setup</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-[#151E19] dark:text-[#F1F4EE] flex items-center gap-2">
            <span>Claim your IND Chess handle</span>
            {isOfficialAccount && <VerifiedBadge size={20} />}
          </h2>
          <p className="text-sm text-[#55635B] dark:text-[#9AA89F] mt-1 mb-5">
            {isOfficialAccount
              ? 'Official admin account recognized. You may claim the IND_CHESS username and receive the verified blue tick.'
              : 'Choose your public username, display name, emblem, and country. Your email stays private.'}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="onb-username" className="block text-xs font-semibold mb-1.5">
                Unique username (3–20 letters, numbers, underscores)
              </label>
              <div className="flex gap-2">
                <input
                  id="onb-username"
                  type="text"
                  autoComplete="off"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setAvailMsg(null);
                  }}
                  maxLength={20}
                  required
                  className="flex-1 min-w-0 px-3 py-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F6F7F4] dark:bg-[#1B2520] text-base sm:text-sm text-[#141D18] dark:text-[#F2F4EE]"
                  placeholder={isOfficialAccount ? 'e.g. IND_CHESS' : 'Enter unique username'}
                />
                <button
                  type="button"
                  onClick={handleCheckAvailability}
                  disabled={checking}
                  className="px-3.5 py-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] text-xs font-semibold hover:bg-[#EFF2EC] dark:hover:bg-[#202C25] whitespace-nowrap shrink-0"
                >
                  {checking ? 'Checking...' : 'Check'}
                </button>
              </div>
              {availMsg && (
                <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 size={13} /> {availMsg}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="onb-display" className="block text-xs font-semibold mb-1.5">
                  Display name
                </label>
                <input
                  id="onb-display"
                  type="text"
                  autoComplete="off"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={40}
                  required
                  placeholder="Enter display name"
                  className="w-full px-3 py-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F6F7F4] dark:bg-[#1B2520] text-base sm:text-sm text-[#141D18] dark:text-[#F2F4EE]"
                />
              </div>

              <div>
                <label htmlFor="onb-country" className="block text-xs font-semibold mb-1.5">
                  Country
                </label>
                <select
                  id="onb-country"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F6F7F4] dark:bg-[#1B2520] text-base sm:text-sm text-[#141D18] dark:text-[#F2F4EE]"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <AvatarPicker value={avatar} onChange={setAvatar} label="Profile photo or emblem" />

            <div>
              <label htmlFor="onb-bio" className="block text-xs font-semibold mb-1.5">
                Bio (optional)
              </label>
              <textarea
                id="onb-bio"
                rows={2}
                maxLength={200}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Favorite opening, chess club, or goal..."
                className="w-full px-3 py-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F6F7F4] dark:bg-[#1B2520] text-base sm:text-sm text-[#141D18] dark:text-[#F2F4EE] resize-none"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#55635B] dark:text-[#9AA89F] cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 accent-[#1F5E3B]"
              />
              <span>
                I agree to IND Chess Fair Play guidelines (no engine assistance during online games, respectful chat) and terms of use.
              </span>
            </label>

            {error && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={onCancelSignOut}
                className="px-4 py-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] text-xs font-semibold hover:bg-[#EFF2EC] dark:hover:bg-[#202C25]"
              >
                Sign out
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-sm font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {submitting && <Loader2 size={15} className="animate-spin" />}
                Complete setup
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
