import { useState } from 'react';
import {
  AlertTriangle,
  Grid,
  Loader2,
  LogOut,
  Moon,
  ShoppingBag,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { deleteAccountAndData } from '../lib/authService';
import { SHOP_ITEMS } from '../chess/shop';
import { chessSound } from '../chess/sound';
import { triggerHaptic } from '../chess/haptics';
import { AnimationPreviewBoard, type DemoPresetId } from '../components/AnimationPreviewBoard';
import { KeyboardShortcutsEditor } from '../components/KeyboardShortcutsEditor';
import {
  BOARD_THEMES,
  type BoardThemeId,
  type PieceAnimationStyle,
  type ReelModePreference,
  type ReelSpeedMode,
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
    <div className="max-w-3xl space-y-6 ind-stagger">
      <div className="border-b border-[#B79033]/22 pb-5">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#141518] dark:text-[#FAF5E8]">
          Settings
        </h1>
        <p className="text-sm text-[#52555E] dark:text-[#B6C2BA] mt-1">
          Personalize your theme, board finish, piece animations, audio volume, and account security.
        </p>
      </div>

      {/* Appearance & Board */}
      <section className="rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card ind-spotlight p-5 sm:p-6 space-y-5">
        <h2 className="font-display text-lg font-semibold text-[#141518] dark:text-[#FAF5E8]">
          Appearance &amp; Board
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[#141518] dark:text-[#FAF5E8]">
              Interface theme
            </div>
            <div className="text-xs text-[#52555E] dark:text-[#B6C2BA]">
              Switch between light Museum Ivory and dark Royal Emerald mode.
            </div>
          </div>
          <div className="ind-tab-track inline-flex rounded-xl p-1 self-start gap-1">
            <button
              type="button"
              onClick={() => {
                chessSound.playUiClick();
                updatePreferences({ theme: 'light' });
              }}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                prefs.theme === 'light'
                  ? 'ind-tab-active'
                  : 'text-[#52555E] dark:text-[#A9B5AE]'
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
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                prefs.theme === 'dark'
                  ? 'ind-tab-active'
                  : 'text-[#52555E] dark:text-[#A9B5AE]'
              }`}
            >
              <Moon size={14} /> Dark
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-[#ECECE8] dark:border-[#D8B24C]/15">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
              Chessboard theme
            </div>
            <button
              type="button"
              onClick={() => {
                chessSound.playUiClick();
                setPage('Shop');
              }}
              className="text-xs font-semibold text-[#9E7412] dark:text-[#DFB247] hover:underline"
            >
              More boards in Shop →
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
              const t = BOARD_THEMES[id];
              const active = prefs.boardTheme === id;
              const owned =
                ownedShopItems.includes(`board:${id}`) ||
                id === 'forest' ||
                id === 'walnut' ||
                id === 'reel_pink';
              if (!owned && !active) return null;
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
                      ? 'border-[#DFB247] bg-[#DFB247]/10 dark:bg-[#1E1E1E]'
                      : 'border-[#E5E5E2] dark:border-[#D8B24C]/18 hover:border-[#9CA3AF]'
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

        <div className="pt-4 border-t border-[#ECECE8] dark:border-[#D8B24C]/15 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Grid size={16} className="text-[#DFB247] shrink-0" />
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
                ? 'border-[#DFB247] bg-[#DFB247]/10 text-[#9E7412] dark:text-[#DFB247]'
                : 'border-[#D8D8D4] dark:border-[#2C303C] text-[#52555E] dark:text-[#9CA3AF]'
            }`}
          >
            {prefs.showCoordinates ? 'Visible' : 'Hidden'}
          </button>
        </div>
      </section>

      {/* Piece Movement Animation */}
      <section className="rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card ind-spotlight p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-2.5">
          <Wand2 size={18} className="text-[#A87B16] dark:text-[#F2CF6C] mt-0.5 shrink-0" />
          <div>
            <h2 className="font-display text-lg font-semibold text-[#141518] dark:text-[#FAF5E8]">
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
                    ? 'border-[#DFB247] bg-[#DFB247]/10 dark:bg-[#1E1E1E]'
                    : 'border-[#E5E5E2] dark:border-[#D8B24C]/18 hover:border-[#9CA3AF]'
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

        <div className="pt-3 border-t border-[#ECECE8] dark:border-[#D8B24C]/15 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#141518] dark:text-[#F4F5F7]">
              Reel Mode (Viral Chess FX)
            </div>
            <p className="text-[11px] text-[#52555E] dark:text-[#9CA3AF]">
              Auto = ON for Puzzles, Lessons &amp; Analysis; OFF for Online Rated &amp; Computer.
            </p>
            <div className="inline-flex rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/18 p-1 bg-[#F5F5F3] dark:bg-[#101010]">
              {(['auto', 'on', 'off'] as ReelModePreference[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`reel-mode-${mode}`}
                  onClick={() => {
                    chessSound.playUiClick();
                    updatePreferences({ reelMode: mode });
                    setDemoPreset('checkmate');
                    setDemoSeq((s) => s + 1);
                  }}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold uppercase transition-colors ${
                    (prefs.reelMode ?? 'auto') === mode
                      ? 'bg-[#DFB247] text-[#111610]'
                      : 'text-[#52555E] dark:text-[#9CA3AF]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-[#141518] dark:text-[#F4F5F7]">
              Reel Animation Speed
            </div>
            <p className="text-[11px] text-[#52555E] dark:text-[#9CA3AF]">
              Fast keeps moves snappy under 200ms; Cinematic emphasizes tactical pops.
            </p>
            <div className="inline-flex rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/18 p-1 bg-[#F5F5F3] dark:bg-[#101010]">
              {(['fast', 'cinematic'] as ReelSpeedMode[]).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  data-testid={`reel-speed-${spd}`}
                  onClick={() => {
                    chessSound.playUiClick();
                    updatePreferences({ reelSpeed: spd });
                    setDemoPreset('capture');
                    setDemoSeq((s) => s + 1);
                  }}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold capitalize transition-colors ${
                    (prefs.reelSpeed ?? 'fast') === spd
                      ? 'bg-[#DFB247] text-[#111610]'
                      : 'text-[#52555E] dark:text-[#9CA3AF]'
                  }`}
                >
                  {spd}
                </button>
              ))}
            </div>
          </div>
        </div>

        <AnimationPreviewBoard
          boardTheme={prefs.boardTheme}
          pieceStyle={prefs.pieceStyle}
          animationStyle={prefs.pieceAnimation}
          animationPack={prefs.animationPack}
          reelMode={prefs.reelMode}
          reelSpeed={prefs.reelSpeed}
          autoTriggerPreset={demoPreset}
          autoTriggerSeq={demoSeq}
        />

        {/* Compact Active Loadout Summary (Zero Shop Prices / Zero Clutter) */}
        <div
          data-testid="settings-active-loadout"
          className="pt-4 border-t border-[#ECECE8] dark:border-[#D8B24C]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-2 flex-1 min-w-0">
            <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
              Active Loadout
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-lg bg-[#F5F5F3] dark:bg-[#111111] px-2.5 py-2">
                <div className="text-[10px] uppercase tracking-wider text-[#717580]">Board</div>
                <div className="font-semibold text-[#141518] dark:text-[#F4F5F7] truncate mt-0.5">
                  {BOARD_THEMES[prefs.boardTheme]?.name ?? prefs.boardTheme}
                </div>
              </div>
              <div className="rounded-lg bg-[#F5F5F3] dark:bg-[#111111] px-2.5 py-2">
                <div className="text-[10px] uppercase tracking-wider text-[#717580]">Pieces</div>
                <div className="font-semibold text-[#141518] dark:text-[#F4F5F7] truncate mt-0.5">
                  {SHOP_ITEMS.find((i) => i.category === 'pieces' && i.itemKey === prefs.pieceStyle)?.name ?? prefs.pieceStyle}
                </div>
              </div>
              <div className="rounded-lg bg-[#F5F5F3] dark:bg-[#111111] px-2.5 py-2">
                <div className="text-[10px] uppercase tracking-wider text-[#717580]">Sound Pack</div>
                <div className="font-semibold text-[#141518] dark:text-[#F4F5F7] truncate mt-0.5">
                  {SHOP_ITEMS.find((i) => i.category === 'sound' && i.itemKey === prefs.soundPack)?.name ?? prefs.soundPack}
                </div>
              </div>
              <div className="rounded-lg bg-[#F5F5F3] dark:bg-[#111111] px-2.5 py-2">
                <div className="text-[10px] uppercase tracking-wider text-[#717580]">Impact FX</div>
                <div className="font-semibold text-[#141518] dark:text-[#F4F5F7] truncate mt-0.5">
                  {SHOP_ITEMS.find((i) => i.category === 'animation' && i.itemKey === prefs.animationPack)?.name ?? prefs.animationPack}
                </div>
              </div>
            </div>
          </div>
          <button
            type="button"
            data-testid="settings-customize-in-shop"
            onClick={() => {
              chessSound.playUiClick();
              setPage('Shop');
            }}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold shrink-0 self-start sm:self-center whitespace-nowrap"
          >
            <ShoppingBag size={14} /> Customize in Shop
          </button>
        </div>
      </section>

      {/* Sound Effects & Volume */}
      <section className="rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {prefs.soundEnabled ? (
              <Volume2 size={18} className="text-[#DFB247] shrink-0" />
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
                ? 'border-[#DFB247] bg-[#DFB247]/10 text-[#9E7412] dark:text-[#DFB247]'
                : 'border-[#D8D8D4] dark:border-[#2C303C] text-[#52555E] dark:text-[#9CA3AF]'
            }`}
          >
            {prefs.soundEnabled ? 'Sound On' : 'Muted'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#E5E5E2] dark:border-[#1F3F32]">
          <div>
            <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
              Mobile Haptic Feedback
            </div>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Subtle vibration on moves, captures, checks, and game results on supported phones.
            </p>
          </div>
          <button
            type="button"
            data-testid="haptics-toggle"
            onClick={() => {
              const next = !prefs.hapticsEnabled;
              updatePreferences({ hapticsEnabled: next });
              if (next) triggerHaptic('move', { enabled: true });
            }}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-bold border transition-colors shrink-0 cursor-pointer ${
              prefs.hapticsEnabled
                ? 'border-[#DFB247] bg-[#DFB247]/10 text-[#9E7412] dark:text-[#DFB247]'
                : 'border-[#D8D8D4] dark:border-[#2C303C] text-[#52555E] dark:text-[#9CA3AF]'
            }`}
          >
            {prefs.hapticsEnabled ? 'Haptics On' : 'Off'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#E5E5E2] dark:border-[#1F3F32]">
          <div>
            <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
              High-Contrast Colorblind Board
            </div>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Switches the board to an accessible ivory &amp; slate-blue palette with crisp amber move highlights.
            </p>
          </div>
          <button
            type="button"
            data-testid="high-contrast-toggle"
            onClick={() => {
              chessSound.playUiClick();
              updatePreferences({ highContrastBoard: !prefs.highContrastBoard });
            }}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-bold border transition-colors shrink-0 cursor-pointer ${
              prefs.highContrastBoard
                ? 'border-[#DFB247] bg-[#DFB247]/10 text-[#9E7412] dark:text-[#DFB247]'
                : 'border-[#D8D8D4] dark:border-[#2C303C] text-[#52555E] dark:text-[#9CA3AF]'
            }`}
          >
            {prefs.highContrastBoard ? 'On' : 'Off'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#E5E5E2] dark:border-[#1F3F32]">
          <div>
            <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
              Screen-Reader Move Announcements
            </div>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Announces played moves, checks, captures, and game results politely to assistive technology.
            </p>
          </div>
          <button
            type="button"
            data-testid="announce-moves-toggle"
            onClick={() => {
              chessSound.playUiClick();
              updatePreferences({ announceMoves: !prefs.announceMoves });
            }}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-bold border transition-colors shrink-0 cursor-pointer ${
              prefs.announceMoves
                ? 'border-[#DFB247] bg-[#DFB247]/10 text-[#9E7412] dark:text-[#DFB247]'
                : 'border-[#D8D8D4] dark:border-[#2C303C] text-[#52555E] dark:text-[#9CA3AF]'
            }`}
          >
            {prefs.announceMoves ? 'On' : 'Off'}
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="sound-volume-slider" className="font-semibold text-[#141518] dark:text-[#F4F5F7]">
              Master volume
            </label>
            <span className="font-mono-num font-bold text-[#9E7412] dark:text-[#DFB247]">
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
            className="w-full accent-[#DFB247] cursor-pointer disabled:opacity-40"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-[#52555E] dark:text-[#9CA3AF] mr-1">Preview:</span>
          <button
            type="button"
            disabled={!prefs.soundEnabled}
            onClick={() => chessSound.playMove()}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#F0F0EC] dark:bg-[#132920] hover:bg-[#E4E4DE] dark:hover:bg-[#2B2B2B] text-xs font-semibold disabled:opacity-40"
          >
            Move (tok)
          </button>
          <button
            type="button"
            disabled={!prefs.soundEnabled}
            onClick={() => chessSound.playCapture()}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#F0F0EC] dark:bg-[#132920] hover:bg-[#E4E4DE] dark:hover:bg-[#2B2B2B] text-xs font-semibold disabled:opacity-40"
          >
            Capture
          </button>
          <button
            type="button"
            disabled={!prefs.soundEnabled}
            onClick={() => chessSound.playCheck()}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#F0F0EC] dark:bg-[#132920] hover:bg-[#E4E4DE] dark:hover:bg-[#2B2B2B] text-xs font-semibold disabled:opacity-40"
          >
            Check
          </button>
          <button
            type="button"
            disabled={!prefs.soundEnabled}
            onClick={() => chessSound.playCheckmate(true)}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#F0F0EC] dark:bg-[#132920] hover:bg-[#E4E4DE] dark:hover:bg-[#2B2B2B] text-xs font-semibold disabled:opacity-40"
          >
            Checkmate
          </button>
        </div>
      </section>

      {/* Keyboard Shortcuts */}
      <section className="rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 sm:p-6">
        <KeyboardShortcutsEditor
          shortcuts={prefs.shortcuts}
          enabled={prefs.shortcutsEnabled}
          onChangeEnabled={(shortcutsEnabled) => updatePreferences({ shortcutsEnabled })}
          onChangeShortcuts={(shortcuts) => updatePreferences({ shortcuts })}
        />
      </section>

      {/* Account & Session Management */}
      <section className="rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 sm:p-6 space-y-4">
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
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] text-xs font-semibold hover:border-[#DFB247]"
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
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold"
            >
              Continue with Google
            </button>
          </div>
        )}
      </section>

      {/* Account Deletion Confirmation Modal */}
      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-[120] ind-modal-backdrop flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="w-full max-w-md rounded-2xl border ind-modal-panel p-6 space-y-5">
            <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
              <AlertTriangle size={20} />
              <h3 id="delete-account-title" className="font-display text-lg font-bold">
                Delete IND Chess account
              </h3>
            </div>
            <p className="text-sm text-[#52555E] dark:text-[#A9B8B0] leading-relaxed">
              This permanently removes your profile, private settings, reserved username, and Firebase authentication account. Type{' '}
              <span className="font-mono-num font-semibold text-[#141518] dark:text-[#FAF5E8]">
                DELETE
              </span>{' '}
              to confirm.
            </p>
            <input
              type="text"
              value={deletePhrase}
              onChange={(e) => setDeletePhrase(e.target.value)}
              placeholder="Type DELETE"
              className="w-full px-3 py-2.5 rounded-lg border ind-modal-well text-sm font-mono-num text-[#141518] dark:text-[#FAF5E8] placeholder:text-[#73837B] dark:placeholder:text-[#6E8479]"
            />
            <div className="flex items-center justify-end gap-2 pt-2 border-t ind-modal-divider">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setDeletePhrase('');
                }}
                className="px-4 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#244A3B] text-xs font-semibold hover:border-[#DFB247]/50 transition-colors"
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
