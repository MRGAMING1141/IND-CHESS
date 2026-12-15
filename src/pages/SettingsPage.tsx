import { useState } from 'react';
import {
  AlertTriangle,
  Grid,
  Loader2,
  LogOut,
  Moon,
  ShoppingBag,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { deleteAccountAndData } from '../lib/authService';
import { SHOP_ITEMS } from '../chess/shop';
import { chessSound } from '../chess/sound';
import { AnimationPreviewBoard, type DemoPresetId } from '../components/AnimationPreviewBoard';
import {
  BOARD_THEMES,
  type BoardThemeId,
  type PieceAnimationStyle,
  type SoundPackId,
} from '../chess/types';

const ANIMATION_STYLES: {
  id: PieceAnimationStyle;
  label: string;
  desc: string;
}[] = [
  { id: 'slide', label: 'Slide', desc: 'Smooth glide with subtle knight arc' },
  { id: 'jump', label: 'Jump', desc: 'Energetic hop arc on moves' },
  { id: 'off', label: 'Off', desc: 'Instant placement with zero motion' },
];

export function SettingsPage() {
  const {
    firebaseUser,
    profile,
    prefs,
    ownedShopItems,
    equipShopItem,
    updatePreferences,
    handleGoogleLogin,
    handleLogout,
    notify,
    setPage,
  } = useApp();

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [demoPreset, setDemoPreset] = useState<DemoPresetId>('slide');
  const [demoSeq, setDemoSeq] = useState(0);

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

  const volumePct = Math.round((prefs.soundVolume ?? 0.8) * 100);

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#141518] dark:text-[#F4F5F7]">
          Settings
        </h1>
        <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] mt-1">
          Personalize your theme, board finish, piece animations, audio volume, and account security.
        </p>
      </div>

      {/* Appearance & Board */}
      <section className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 sm:p-6 space-y-5">
        <h2 className="text-base font-bold text-[#141518] dark:text-[#F4F5F7]">
          Appearance &amp; Board
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
              Interface theme
            </div>
            <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Switch between light daylight mode and dark tournament mode.
            </div>
          </div>
          <div className="inline-flex rounded-xl border border-[#E5E5E2] dark:border-[#2A2A2A] p-1 bg-[#F5F5F3] dark:bg-[#101010] self-start">
            <button
              type="button"
              onClick={() => {
                chessSound.playUiClick();
                updatePreferences({ theme: 'light' });
              }}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                prefs.theme === 'light'
                  ? 'bg-[#E8B400] text-[#0F0F0F]'
                  : 'text-[#52555E] dark:text-[#9CA3AF]'
              }`}
            >
              <Sun size={14} /> Light
            </button>
            <button
              type="button"
              onClick={() => {
                chessSound.playUiClick();
                updatePreferences({ theme: 'dark' });
              }}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                prefs.theme === 'dark'
                  ? 'bg-[#E8B400] text-[#0F0F0F]'
                  : 'text-[#52555E] dark:text-[#9CA3AF]'
              }`}
            >
              <Moon size={14} /> Dark
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-[#ECECE8] dark:border-[#242424]">
          <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7] mb-3">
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
                  onClick={() => {
                    chessSound.playUiClick();
                    updatePreferences({ boardTheme: id });
                  }}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    active
                      ? 'border-[#E8B400] bg-[#E8B400]/10 dark:bg-[#1E1E1E]'
                      : 'border-[#E5E5E2] dark:border-[#2A2A2A] hover:border-[#9CA3AF]'
                  }`}
                >
                  <div className="grid grid-cols-2 w-12 h-12 rounded-md overflow-hidden border border-black/10 mb-2">
                    <div style={{ backgroundColor: t.light }} />
                    <div style={{ backgroundColor: t.dark }} />
                    <div style={{ backgroundColor: t.dark }} />
                    <div style={{ backgroundColor: t.light }} />
                  </div>
                  <div className="text-xs font-semibold text-[#141518] dark:text-[#F4F5F7]">
                    {t.name}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-[#ECECE8] dark:border-[#242424] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Grid size={16} className="text-[#E8B400] shrink-0" />
            <div>
              <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
                Board coordinates
              </div>
              <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                Show a–h file and 1–8 rank labels along the board edges.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              chessSound.playUiClick();
              updatePreferences({ showCoordinates: !prefs.showCoordinates });
            }}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              prefs.showCoordinates
                ? 'border-[#E8B400] bg-[#E8B400]/10 text-[#B58900] dark:text-[#E8B400]'
                : 'border-[#D8D8D4] dark:border-[#2C303C] text-[#52555E] dark:text-[#9CA3AF]'
            }`}
          >
            {prefs.showCoordinates ? 'Visible' : 'Hidden'}
          </button>
        </div>
      </section>

      {/* Piece Movement Animation */}
      <section className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-2.5">
          <Sparkles size={18} className="text-[#E8B400] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-base font-bold text-[#141518] dark:text-[#F4F5F7]">
              Piece Movement Animation
            </h2>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
              Smooth square-to-square movement, knight arcs, and capture dust bursts.
            </p>
          </div>
        </div>

        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
          role="radiogroup"
          aria-label="Piece animation style"
        >
          {ANIMATION_STYLES.map((opt) => {
            const active = prefs.pieceAnimation === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`anim-style-${opt.id}`}
                onClick={() => {
                  chessSound.playUiClick();
                  updatePreferences({ pieceAnimation: opt.id });
                  setDemoPreset(opt.id === 'jump' ? 'jump' : 'slide');
                  setDemoSeq((s) => s + 1);
                }}
                className={`min-h-[56px] p-3.5 rounded-xl border text-left transition-colors ${
                  active
                    ? 'border-[#E8B400] bg-[#E8B400]/10 dark:bg-[#1E1E1E]'
                    : 'border-[#E5E5E2] dark:border-[#2A2A2A] hover:border-[#9CA3AF]'
                }`}
              >
                <div className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">
                  {opt.label}
                </div>
                <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
                  {opt.desc}
                </div>
              </button>
            );
          })}
        </div>

        <AnimationPreviewBoard
          boardTheme={prefs.boardTheme}
          pieceStyle={prefs.pieceStyle}
          animationStyle={prefs.pieceAnimation}
          animationPack={prefs.animationPack}
          autoTriggerPreset={demoPreset}
          autoTriggerSeq={demoSeq}
        />

        <div className="pt-3 border-t border-[#ECECE8] dark:border-[#242424] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
              Cosmetic Packs (Piece Style, Sound Pack &amp; Checkmate Reel)
            </div>
            <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Equip unlocked styles directly or visit Shop to unlock new sets.
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              chessSound.playUiClick();
              setPage('Shop');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shrink-0 self-start"
          >
            <ShoppingBag size={14} /> Open Shop
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Piece Styles */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">Piece Style</div>
            {SHOP_ITEMS.filter((i) => i.category === 'pieces').map((item) => {
              const owned = ownedShopItems.includes(item.id);
              const equipped = prefs.pieceStyle === item.itemKey;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (owned) equipShopItem(item.id);
                    else setPage('Shop');
                  }}
                  className={`w-full px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between gap-2 ${
                    equipped
                      ? 'border-[#E8B400] bg-[#E8B400]/10 font-bold text-[#141518] dark:text-white'
                      : 'border-[#E5E5E2] dark:border-[#2A2A2A] text-[#52555E] dark:text-[#9CA3AF]'
                  }`}
                >
                  <span className="truncate">{item.name}</span>
                  <span className="font-mono-num text-[11px] shrink-0">
                    {equipped ? 'Equipped' : owned ? 'Equip' : `${item.price}C`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Sound Packs */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">Sound Pack</div>
            {SHOP_ITEMS.filter((i) => i.category === 'sound').map((item) => {
              const owned = ownedShopItems.includes(item.id);
              const equipped = prefs.soundPack === item.itemKey;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (owned) {
                      equipShopItem(item.id);
                      chessSound.previewSoundPack(item.itemKey as SoundPackId);
                    } else {
                      setPage('Shop');
                    }
                  }}
                  className={`w-full px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between gap-2 ${
                    equipped
                      ? 'border-[#E8B400] bg-[#E8B400]/10 font-bold text-[#141518] dark:text-white'
                      : 'border-[#E5E5E2] dark:border-[#2A2A2A] text-[#52555E] dark:text-[#9CA3AF]'
                  }`}
                >
                  <span className="truncate">{item.name}</span>
                  <span className="font-mono-num text-[11px] shrink-0">
                    {equipped ? 'Equipped' : owned ? 'Equip' : `${item.price}G`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Impact Reel Packs */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">Impact Pack</div>
            {SHOP_ITEMS.filter((i) => i.category === 'animation').map((item) => {
              const owned = ownedShopItems.includes(item.id);
              const equipped = prefs.animationPack === item.itemKey;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (owned) {
                      equipShopItem(item.id);
                      setDemoPreset('checkmate');
                      setDemoSeq((s) => s + 1);
                    } else {
                      setPage('Shop');
                    }
                  }}
                  className={`w-full px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between gap-2 ${
                    equipped
                      ? 'border-[#E8B400] bg-[#E8B400]/10 font-bold text-[#141518] dark:text-white'
                      : 'border-[#E5E5E2] dark:border-[#2A2A2A] text-[#52555E] dark:text-[#9CA3AF]'
                  }`}
                >
                  <span className="truncate">{item.name}</span>
                  <span className="font-mono-num text-[11px] shrink-0">
                    {equipped ? 'Equipped' : owned ? 'Equip' : `${item.price}G`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Sound Effects & Volume */}
      <section className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {prefs.soundEnabled ? (
              <Volume2 size={18} className="text-[#E8B400] shrink-0" />
            ) : (
              <VolumeX size={18} className="text-[#717580] shrink-0" />
            )}
            <div>
              <h2 className="text-base font-bold text-[#141518] dark:text-[#F4F5F7]">
                Sound Effects &amp; Volume
              </h2>
              <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                Wooden piece moves, heavy captures, check alerts, and UI taps.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="sound-mute-toggle"
            onClick={() => {
              const nextEnabled = !prefs.soundEnabled;
              updatePreferences({ soundEnabled: nextEnabled });
              if (nextEnabled) {
                chessSound.enabled = true;
                chessSound.playUiClick();
              }
            }}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-xs font-bold border transition-colors shrink-0 ${
              prefs.soundEnabled
                ? 'border-[#E8B400] bg-[#E8B400]/10 text-[#B58900] dark:text-[#E8B400]'
                : 'border-[#D8D8D4] dark:border-[#2C303C] text-[#52555E] dark:text-[#9CA3AF]'
            }`}
          >
            {prefs.soundEnabled ? 'Sound On' : 'Muted'}
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="sound-volume-slider" className="font-semibold text-[#141518] dark:text-[#F4F5F7]">
              Master volume
            </label>
            <span className="font-mono-num font-bold text-[#B58900] dark:text-[#E8B400]">
              {prefs.soundEnabled ? `${volumePct}%` : 'Muted'}
            </span>
          </div>
          <input
            id="sound-volume-slider"
            data-testid="sound-volume-slider"
            type="range"
            min={0}
            max={100}
            step={5}
            value={volumePct}
            disabled={!prefs.soundEnabled}
            onChange={(e) => {
              const nextVol = Number(e.target.value) / 100;
              updatePreferences({ soundVolume: nextVol });
            }}
            onMouseUp={() => chessSound.playMove()}
            onTouchEnd={() => chessSound.playMove()}
            className="w-full accent-[#E8B400] cursor-pointer disabled:opacity-40"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-[#52555E] dark:text-[#9CA3AF] mr-1">Preview:</span>
          <button
            type="button"
            disabled={!prefs.soundEnabled}
            onClick={() => chessSound.playMove()}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#F0F0EC] dark:bg-[#222222] hover:bg-[#E4E4DE] dark:hover:bg-[#2B2B2B] text-xs font-semibold disabled:opacity-40"
          >
            Move (tok)
          </button>
          <button
            type="button"
            disabled={!prefs.soundEnabled}
            onClick={() => chessSound.playCapture()}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#F0F0EC] dark:bg-[#222222] hover:bg-[#E4E4DE] dark:hover:bg-[#2B2B2B] text-xs font-semibold disabled:opacity-40"
          >
            Capture
          </button>
          <button
            type="button"
            disabled={!prefs.soundEnabled}
            onClick={() => chessSound.playCheck()}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#F0F0EC] dark:bg-[#222222] hover:bg-[#E4E4DE] dark:hover:bg-[#2B2B2B] text-xs font-semibold disabled:opacity-40"
          >
            Check
          </button>
          <button
            type="button"
            disabled={!prefs.soundEnabled}
            onClick={() => chessSound.playCheckmate(true)}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#F0F0EC] dark:bg-[#222222] hover:bg-[#E4E4DE] dark:hover:bg-[#2B2B2B] text-xs font-semibold disabled:opacity-40"
          >
            Checkmate
          </button>
        </div>
      </section>

      {/* Account & Session Management */}
      <section className="rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-[#141518] dark:text-[#F4F5F7]">
          Account &amp; Session
        </h2>
        {firebaseUser ? (
          <div className="space-y-4">
            <div className="text-sm text-[#52555E] dark:text-[#9CA3AF]">
              Signed in via Google as{' '}
              <span className="font-semibold text-[#141518] dark:text-[#F4F5F7]">
                {firebaseUser.email || profile?.username}
              </span>
              . Account recovery and passwordless security are managed directly by your Google account.
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  void handleLogout();
                }}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] text-xs font-semibold hover:border-[#E8B400]"
              >
                <LogOut size={14} /> Sign out
              </button>
              <button
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setConfirmDeleteOpen(true);
                }}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <Trash2 size={14} /> Delete account
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-[#52555E] dark:text-[#9CA3AF]">
              Your board, animation, and sound preferences are saved locally. Sign in with Google to synchronize them across devices.
            </p>
            <button
              type="button"
              onClick={() => {
                chessSound.playUiClick();
                void handleGoogleLogin();
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold"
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
          <div className="w-full max-w-md rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
              <AlertTriangle size={20} />
              <h3 id="delete-account-title" className="text-lg font-semibold">
                Delete IND Chess account
              </h3>
            </div>
            <p className="text-sm text-[#52555E] dark:text-[#9CA3AF]">
              This permanently removes your profile, private settings, reserved username, and Firebase authentication account. Type{' '}
              <span className="font-mono-num font-semibold text-[#141518] dark:text-[#F4F5F7]">
                DELETE
              </span>{' '}
              to confirm.
            </p>
            <input
              type="text"
              value={deletePhrase}
              onChange={(e) => setDeletePhrase(e.target.value)}
              placeholder="Type DELETE"
              className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] bg-[#F8F8F6] dark:bg-[#101010] text-sm font-mono-num"
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setDeletePhrase('');
                }}
                className="px-4 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] text-xs font-semibold"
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
