import { useState } from 'react';
import {
  AlertTriangle,
  Grid,
  Loader2,
  LogOut,
  Moon,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { deleteAccountAndData } from '../lib/authService';
import { BOARD_THEMES, type BoardThemeId } from '../chess/types';

export function SettingsPage() {
  const {
    firebaseUser,
    profile,
    prefs,
    updatePreferences,
    handleGoogleLogin,
    handleLogout,
    notify,
    setPage,
  } = useApp();

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deleting, setDeleting] = useState(false);

  async function handleConfirmDelete() {
    if (!firebaseUser) return;
    if (deletePhrase.trim().toUpperCase() !== 'DELETE') {
      notify('Type DELETE to confirm permanent account removal.', 'error');
      return;
    }
    setDeleting(true);
    try {
      await deleteAccountAndData(firebaseUser, profile?.usernameLower);
      setConfirmDeleteOpen(false);
      setDeletePhrase('');
      setPage('Home');
      notify('Your account and personal records have been deleted.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete account.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-[#141D18] dark:text-[#F2F4EE]">
          Settings
        </h1>
        <p className="text-sm text-[#55635B] dark:text-[#9AA89F] mt-1">
          Personalize your theme, chessboard finish, audio feedback, and account security.
        </p>
      </div>

      {/* Appearance & Theme */}
      <section className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5 space-y-5">
        <h2 className="text-base font-semibold text-[#141D18] dark:text-[#F2F4EE]">
          Appearance &amp; Board
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-[#141D18] dark:text-[#F2F4EE]">
              Interface theme
            </div>
            <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">
              Switch between light daylight mode and dark tournament mode.
            </div>
          </div>
          <div className="inline-flex rounded-lg border border-[#CFD8CB] dark:border-[#314138] p-1 bg-[#F6F7F4] dark:bg-[#101713] self-start">
            <button
              type="button"
              onClick={() => updatePreferences({ theme: 'light' })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                prefs.theme === 'light'
                  ? 'bg-white text-[#141D18] shadow-xs'
                  : 'text-[#55635B] dark:text-[#9AA89F]'
              }`}
            >
              <Sun size={14} /> Light
            </button>
            <button
              type="button"
              onClick={() => updatePreferences({ theme: 'dark' })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                prefs.theme === 'dark'
                  ? 'bg-[#202D24] text-[#F2F4EE]'
                  : 'text-[#55635B] dark:text-[#9AA89F]'
              }`}
            >
              <Moon size={14} /> Dark
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-[#E7ECE5] dark:border-[#24312A]">
          <div className="text-sm font-medium text-[#141D18] dark:text-[#F2F4EE] mb-3">
            Chessboard theme
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
              const t = BOARD_THEMES[id];
              const active = prefs.boardTheme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => updatePreferences({ boardTheme: id })}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    active
                      ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#EFF4EE] dark:bg-[#1E2A23]'
                      : 'border-[#DCE3DA] dark:border-[#28352E] hover:border-[#9EB0A2]'
                  }`}
                >
                  <div className="grid grid-cols-2 w-12 h-12 rounded-md overflow-hidden border border-black/10 mb-2">
                    <div style={{ backgroundColor: t.light }} />
                    <div style={{ backgroundColor: t.dark }} />
                    <div style={{ backgroundColor: t.dark }} />
                    <div style={{ backgroundColor: t.light }} />
                  </div>
                  <div className="text-xs font-semibold text-[#141D18] dark:text-[#F2F4EE]">
                    {t.name}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2 border-t border-[#E7ECE5] dark:border-[#24312A] space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              {prefs.soundEnabled ? (
                <Volume2 size={16} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
              ) : (
                <VolumeX size={16} className="text-[#6B7A71]" />
              )}
              <div>
                <div className="text-sm font-medium text-[#141D18] dark:text-[#F2F4EE]">
                  Move &amp; capture sound effects
                </div>
                <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">
                  Synthesized Web Audio cues for moves, captures, checks, and game finish.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => updatePreferences({ soundEnabled: !prefs.soundEnabled })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                prefs.soundEnabled
                  ? 'border-[#1F5E3B] dark:border-[#B8E08A] text-[#1F5E3B] dark:text-[#B8E08A]'
                  : 'border-[#CFD8CB] dark:border-[#314138] text-[#55635B] dark:text-[#9AA89F]'
              }`}
            >
              {prefs.soundEnabled ? 'Enabled' : 'Muted'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Grid size={16} className="text-[#1F5E3B] dark:text-[#B8E08A]" />
              <div>
                <div className="text-sm font-medium text-[#141D18] dark:text-[#F2F4EE]">
                  Board coordinates
                </div>
                <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">
                  Show a–h file and 1–8 rank labels along the board edges.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => updatePreferences({ showCoordinates: !prefs.showCoordinates })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                prefs.showCoordinates
                  ? 'border-[#1F5E3B] dark:border-[#B8E08A] text-[#1F5E3B] dark:text-[#B8E08A]'
                  : 'border-[#CFD8CB] dark:border-[#314138] text-[#55635B] dark:text-[#9AA89F]'
              }`}
            >
              {prefs.showCoordinates ? 'Visible' : 'Hidden'}
            </button>
          </div>
        </div>
      </section>

      {/* Account & Session Management */}
      <section className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5 space-y-4">
        <h2 className="text-base font-semibold text-[#141D18] dark:text-[#F2F4EE]">
          Account &amp; Session
        </h2>
        {firebaseUser ? (
          <div className="space-y-4">
            <div className="text-sm text-[#55635B] dark:text-[#9AA89F]">
              Signed in via Google as{' '}
              <span className="font-semibold text-[#141D18] dark:text-[#F2F4EE]">
                {firebaseUser.email || profile?.username}
              </span>
              . Account recovery and passwordless security are managed directly by your Google account.
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold hover:border-[#1F5E3B] dark:hover:border-[#B8E08A]"
              >
                <LogOut size={14} /> Sign out
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <Trash2 size={14} /> Delete account
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-[#55635B] dark:text-[#9AA89F]">
              Your board and theme preferences are saved locally. Sign in with Google to synchronize them across devices.
            </p>
            <button
              type="button"
              onClick={() => void handleGoogleLogin()}
              className="px-4 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold hover:opacity-90"
            >
              Continue with Google
            </button>
          </div>
        )}
      </section>

      {/* Account Deletion Confirmation Modal */}
      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
              <AlertTriangle size={20} />
              <h3 id="delete-account-title" className="text-lg font-semibold">
                Delete IND Chess account
              </h3>
            </div>
            <p className="text-sm text-[#55635B] dark:text-[#9AA89F]">
              This permanently removes your profile, private settings, reserved username, and Firebase authentication account. Type <span className="font-mono-num font-semibold text-[#141D18] dark:text-[#F2F4EE]">DELETE</span> to confirm.
            </p>
            <input
              type="text"
              value={deletePhrase}
              onChange={(e) => setDeletePhrase(e.target.value)}
              placeholder="Type DELETE"
              className="w-full px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] bg-[#F7F8F5] dark:bg-[#101713] text-sm font-mono-num"
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setDeletePhrase('');
                }}
                className="px-4 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting && <Loader2 size={14} className="animate-spin" />}
                Permanently delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
