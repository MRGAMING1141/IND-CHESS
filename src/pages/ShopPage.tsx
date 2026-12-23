import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crown,
  Palette,
  Play,
  Volume2,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatAbbreviatedNumber } from '../chess/progression';
import {
  canAffordShopItem,
  SHOP_ITEMS,
  type ShopCategory,
  type ShopItem,
} from '../chess/shop';
import { buildDustBurstParticles } from '../chess/boardAnimation';
import { chessSound } from '../chess/sound';
import {
  BOARD_THEMES,
  type AnimationPackId,
  type BoardThemeId,
  type PieceStyleId,
  type SoundPackId,
} from '../chess/types';
import { ChessPieceSvg } from '../components/ChessPieceSvg';
import { AnimationPreviewBoard } from '../components/AnimationPreviewBoard';
import { CoinIcon, GemIcon } from '../components/CurrencyIcons';

type CategoryFilter = 'all' | ShopCategory;

function BoardTileGlyph({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <rect x="2" y="2" width="16" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.6" />
      <rect x="3" y="3" width="7" height="7" rx="1" fill="currentColor" opacity="0.9" />
      <rect x="10" y="10" width="7" height="7" rx="1" fill="currentColor" opacity="0.9" />
      <rect x="10" y="3" width="7" height="7" rx="1" fill="currentColor" opacity="0.25" />
      <rect x="3" y="10" width="7" height="7" rx="1" fill="currentColor" opacity="0.25" />
    </svg>
  );
}

function SoundWaveGlyph({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <rect x="3" y="7.5" width="2.2" height="5" rx="1.1" fill="currentColor" opacity="0.7" />
      <rect x="7" y="4" width="2.2" height="12" rx="1.1" fill="currentColor" />
      <rect x="11" y="6" width="2.2" height="8" rx="1.1" fill="currentColor" opacity="0.85" />
      <rect x="15" y="3" width="2.2" height="14" rx="1.1" fill="currentColor" />
    </svg>
  );
}

const SHOP_TABS: { id: CategoryFilter; label: string }[] = [
  { id: 'all', label: 'All Items' },
  { id: 'board', label: 'Boards' },
  { id: 'pieces', label: 'Pieces' },
  { id: 'sound', label: 'Sounds' },
  { id: 'animation', label: 'Animations & Reels' },
];

const PREVIEW_DUST = buildDustBurstParticles(14);

function isItemEquipped(
  item: ShopItem,
  prefs: {
    boardTheme: BoardThemeId;
    pieceStyle: PieceStyleId;
    soundPack: SoundPackId;
    animationPack: AnimationPackId;
  },
): boolean {
  if (item.category === 'board') return prefs.boardTheme === item.itemKey;
  if (item.category === 'pieces') return prefs.pieceStyle === item.itemKey;
  if (item.category === 'sound') return prefs.soundPack === item.itemKey;
  if (item.category === 'animation') return prefs.animationPack === item.itemKey;
  return false;
}

export function ShopPage() {
  const {
    prefs,
    wallet,
    ownedShopItems,
    buyShopItem,
    equipShopItem,
    notify,
  } = useApp();

  const [category, setCategory] = useState<CategoryFilter>('all');
  const [animPreviewId, setAnimPreviewId] = useState<string | null>(null);
  const [animPreviewTick, setAnimPreviewTick] = useState(0);

  const sectionDefs: { id: ShopCategory; title: string; subtitle: string }[] = [
    { id: 'board', title: 'Boards', subtitle: 'Free-to-earn tournament surfaces unlocked with Coins.' },
    { id: 'pieces', title: 'Piece Sets', subtitle: 'Distinctive carved silhouettes unlocked with Coins.' },
    { id: 'sound', title: 'Sound Packs', subtitle: 'Crafted WebAudio soundscapes unlocked with Gems.' },
    { id: 'animation', title: 'Animations & Reels', subtitle: 'Capture shockwaves & checkmate reels unlocked with Gems.' },
  ];

  const animSoundTimerRef = useRef<number | null>(null);
  const animClearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (animSoundTimerRef.current) window.clearTimeout(animSoundTimerRef.current);
      if (animClearTimerRef.current) window.clearTimeout(animClearTimerRef.current);
    };
  }, []);

  function triggerAnimationPreview(packId: string) {
    const isReel = packId !== 'animation:standard';
    if (animSoundTimerRef.current) window.clearTimeout(animSoundTimerRef.current);
    if (animClearTimerRef.current) window.clearTimeout(animClearTimerRef.current);
    chessSound.playCapture();
    if (isReel) {
      animSoundTimerRef.current = window.setTimeout(() => chessSound.playCheckmate(true), 120);
    }
    setAnimPreviewId(packId);
    setAnimPreviewTick((t) => t + 1);
    animClearTimerRef.current = window.setTimeout(() => {
      setAnimPreviewId((curr) => (curr === packId ? null : curr));
    }, 1250);
  }

  function handleSoundPreview(pack: SoundPackId) {
    if (!prefs.soundEnabled) {
      notify('Sound is currently muted. Unmute in Top Bar or Settings to hear audio.', 'info');
      return;
    }
    chessSound.previewSoundPack(pack);
  }

  return (
    <div data-testid="shop-page" className="space-y-6">
      {/* Header + Balances */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E2] dark:border-[#D8B24C]/14 pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#141518] dark:text-[#F4F5F7]">
            IND Chess Shop
          </h1>
          <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] mt-1">
            {SHOP_ITEMS.length} boards, pieces, sounds &amp; VFX.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto text-xs font-mono-num">
          <span className="text-[#52555E] dark:text-[#9CA3AF] font-sans">Balance</span>
          <span className="text-[#C8C6BE] dark:text-[#3A3E46]" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 font-bold text-[#8F6A00] dark:text-[#DFB247]">
            <CoinIcon size={15} />
            {formatAbbreviatedNumber(wallet.coins)}
          </span>
          <span className="text-[#C8C6BE] dark:text-[#3A3E46]" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 font-bold text-[#0284C7] dark:text-[#38BDF8]">
            <GemIcon size={15} />
            {formatAbbreviatedNumber(wallet.gems)}
          </span>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-[#E8DFCC]/78 dark:bg-[#081510]/68 backdrop-blur-lg border border-[#8C6C2A]/18 dark:border-[#E4B43B]/18 w-fit max-w-full">
        {SHOP_TABS.map((t) => {
          const active = category === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                chessSound.playUiClick();
                setCategory(t.id);
              }}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 active:scale-95 ${
                active
                  ? 'bg-gradient-to-b from-[#F3D26F] to-[#D49F24] text-[#11150F] shadow-[0_3px_10px_-3px_rgba(228,180,59,0.55)] font-bold'
                  : 'text-[#44524B] dark:text-[#A4B8AD] hover:text-[#141A17] dark:hover:text-[#F6F1E4] hover:bg-white/40 dark:hover:bg-white/[0.05]'
              }`}
            >
              {t.id === 'board' && <BoardTileGlyph className="w-3.5 h-3.5 shrink-0" />}
              {t.id === 'pieces' && <Crown size={13} className="shrink-0" />}
              {t.id === 'sound' && <SoundWaveGlyph className="w-3.5 h-3.5 shrink-0" />}
              {t.id === 'animation' && <Zap size={13} className="shrink-0" />}
              {t.id === 'all' && <Palette size={13} className="shrink-0" />}
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Interactive Full-Board Tester when browsing Animations & Reels */}
      {category === 'animation' && (
        <AnimationPreviewBoard
          boardTheme={prefs.boardTheme}
          pieceStyle={prefs.pieceStyle}
          animationStyle={prefs.pieceAnimation === 'off' ? 'slide' : prefs.pieceAnimation}
          animationPack={prefs.animationPack}
        />
      )}

      {/* Shop Catalog Grid (Grouped cleanly by section when viewing All Items) */}
      {(category === 'all' ? sectionDefs : sectionDefs.filter((s) => s.id === category)).map((sec) => {
        const sectionItems = SHOP_ITEMS.filter((item) => item.category === sec.id);
        return (
          <section key={sec.id} data-testid={`shop-section-${sec.id}`} className="space-y-3">
            {category === 'all' && (
              <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#141518] dark:text-[#F4F5F7]">
                    {sec.title}
                  </h2>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">{sec.subtitle}</p>
                </div>
                <span className="font-mono-num text-xs font-semibold text-[#717580] dark:text-[#8E93A0]">
                  {sectionItems.length} items
                </span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {sectionItems.map((item) => {
                const owned = ownedShopItems.includes(item.id) || item.price === 0;
                const equipped = isItemEquipped(item, prefs);
                const affordable = canAffordShopItem(wallet, item);

                return (
                  <article
                    key={item.id}
                    data-testid={`shop-item-${item.id}`}
                    onPointerMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                      e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
                    }}
                    className={`group ind-shop-card ind-spotlight rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 bg-white dark:bg-[#0D1C16]/90 ${
                      equipped
                        ? 'border-[#E0AF38] shadow-[0_0_0_1px_rgba(224,175,56,0.22)]'
                        : 'border-[#DFDDD5] dark:border-[#242930]'
                    }`}
                  >
              <div className="space-y-3.5">
                {/* Interactive Product Preview Stage */}
                {item.category === 'board' && (() => {
                  const theme = BOARD_THEMES[item.itemKey as BoardThemeId] ?? BOARD_THEMES.forest;
                  return (
                    <div className="h-32 rounded-xl overflow-hidden border border-black/15 dark:border-white/10 grid grid-cols-4 grid-rows-2 transition-transform duration-300 ease-out group-hover:scale-[1.03]">
                      {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
                        const r = Math.floor(idx / 4);
                        const c = idx % 4;
                        const isLight = (r + c) % 2 === 0;
                        const bg =
                          idx === 5 ? theme.lastDark : idx === 2 ? theme.lastLight : isLight ? theme.light : theme.dark;
                        return (
                          <div
                            key={idx}
                            style={{ backgroundColor: bg }}
                            className="flex items-center justify-center p-1"
                          >
                            {idx === 1 && <ChessPieceSvg type="n" color="b" pieceStyle={prefs.pieceStyle} className="w-8 h-8" />}
                            {idx === 2 && <ChessPieceSvg type="q" color="w" pieceStyle={prefs.pieceStyle} className="w-8 h-8" />}
                            {idx === 5 && <ChessPieceSvg type="k" color="w" pieceStyle={prefs.pieceStyle} className="w-8 h-8" />}
                            {idx === 6 && <ChessPieceSvg type="p" color="b" pieceStyle={prefs.pieceStyle} className="w-7 h-7" />}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {item.category === 'pieces' && (
                  <div className="h-32 rounded-xl overflow-hidden border border-black/15 dark:border-white/10 grid grid-cols-4">
                    {(['k', 'q', 'n', 'r'] as const).map((sym, idx) => {
                      const t = BOARD_THEMES[prefs.boardTheme] ?? BOARD_THEMES.forest;
                      const bg = idx % 2 === 0 ? t.light : t.dark;
                      return (
                        <div
                          key={sym}
                          style={{ backgroundColor: bg }}
                          className="flex flex-col items-center justify-center gap-1 p-1.5"
                        >
                          <ChessPieceSvg
                            type={sym}
                            color={idx % 2 === 0 ? 'w' : 'b'}
                            pieceStyle={item.itemKey as PieceStyleId}
                            className="w-11 h-11"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {item.category === 'sound' && (
                  <div className="h-32 rounded-xl bg-[#F4F4F0] dark:bg-[#111111] border border-[#E5E5E2] dark:border-[#D8B24C]/15 p-4 flex items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9E7412] dark:text-[#DFB247]">
                        <Volume2 size={14} /> Audio Pack
                      </div>
                      <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                        Tap preview to hear move + capture acoustics.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSoundPreview(item.itemKey as SoundPackId)}
                      className="shrink-0 inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#EAEAE6] dark:bg-[#132920] hover:bg-[#DFDFD9] dark:hover:bg-[#1F3F32] text-xs font-bold text-[#141518] dark:text-white transition-colors"
                    >
                      <Play size={13} /> Sample
                    </button>
                  </div>
                )}

                {item.category === 'animation' && (() => {
                  const isPlaying = animPreviewId === item.id;
                  const key = item.itemKey as AnimationPackId;
                  const isReel = key !== 'standard';
                  const vfxMap: Record<
                    AnimationPackId,
                    { label: string; flash: string; ring1: string; ring2: string; dust: string; kingRing: string; text: string }
                  > = {
                    standard: {
                      label: 'Standard',
                      flash: 'bg-[#FFF7D6]/80',
                      ring1: 'border-[#DFB247]',
                      ring2: 'border-[#FFF3B0]',
                      dust: '#DFB247',
                      kingRing: 'bg-rose-600/45 ring-rose-500',
                      text: 'text-[#DFB247]',
                    },
                    cinema_reel: {
                      label: 'Reel Impact',
                      flash: 'bg-[#FFF7D6]/80',
                      ring1: 'border-[#DFB247]',
                      ring2: 'border-[#FFF3B0]',
                      dust: '#DFB247',
                      kingRing: 'bg-rose-600/45 ring-rose-500',
                      text: 'text-[#DFB247]',
                    },
                    emerald_surge: {
                      label: 'Emerald Surge',
                      flash: 'bg-[#6EE7B7]/80',
                      ring1: 'border-[#10B981]',
                      ring2: 'border-[#6EE7B7]',
                      dust: '#10B981',
                      kingRing: 'bg-emerald-600/40 ring-emerald-400',
                      text: 'text-[#34D399]',
                    },
                    royal_lightning: {
                      label: 'Royal Lightning',
                      flash: 'bg-[#FB7185]/85',
                      ring1: 'border-[#F43F5E]',
                      ring2: 'border-[#FFD54F]',
                      dust: '#F43F5E',
                      kingRing: 'bg-rose-600/55 ring-[#FFD54F]',
                      text: 'text-[#FB7185]',
                    },
                    sapphire_nova: {
                      label: 'Sapphire Nova',
                      flash: 'bg-[#93C5FD]/85',
                      ring1: 'border-[#3B82F6]',
                      ring2: 'border-[#BAE6FD]',
                      dust: '#3B82F6',
                      kingRing: 'bg-blue-600/45 ring-[#93C5FD]',
                      text: 'text-[#60A5FA]',
                    },
                    amber_comet: {
                      label: 'Amber Comet',
                      flash: 'bg-[#FED7AA]/85',
                      ring1: 'border-[#F97316]',
                      ring2: 'border-[#FDE68A]',
                      dust: '#F97316',
                      kingRing: 'bg-orange-600/45 ring-[#FDBA74]',
                      text: 'text-[#FB923C]',
                    },
                    aurora_pulse: {
                      label: 'Aurora Pulse',
                      flash: 'bg-[#99F6E4]/85',
                      ring1: 'border-[#2DD4BF]',
                      ring2: 'border-[#C4B5FD]',
                      dust: '#2DD4BF',
                      kingRing: 'bg-teal-600/45 ring-[#C4B5FD]',
                      text: 'text-[#2DD4BF]',
                    },
                    solar_crown: {
                      label: 'Solar Crown',
                      flash: 'bg-[#FEF08A]/90',
                      ring1: 'border-[#FACC15]',
                      ring2: 'border-[#F59E0B]',
                      dust: '#FACC15',
                      kingRing: 'bg-amber-500/50 ring-[#FEF08A]',
                      text: 'text-[#FACC15]',
                    },
                    crimson_eclipse: {
                      label: 'Crimson Eclipse',
                      flash: 'bg-[#FCA5A5]/85',
                      ring1: 'border-[#DC2626]',
                      ring2: 'border-[#F59E0B]',
                      dust: '#DC2626',
                      kingRing: 'bg-red-700/55 ring-[#F59E0B]',
                      text: 'text-[#F87171]',
                    },
                    obsidian_legend: {
                      label: 'Obsidian Legend',
                      flash: 'bg-[#FDE68A]/90',
                      ring1: 'border-[#DFB247]',
                      ring2: 'border-[#A3A3A3]',
                      dust: '#DFB247',
                      kingRing: 'bg-amber-600/50 ring-[#DFB247]',
                      text: 'text-[#DFB247]',
                    },
                  };
                  const vfx = vfxMap[key] ?? vfxMap.standard;
                  const t = BOARD_THEMES[prefs.boardTheme] ?? BOARD_THEMES.forest;
                  return (
                    <div className="h-32 rounded-xl overflow-hidden border border-black/15 dark:border-white/10 relative flex items-center justify-between px-4 bg-[#091511]">
                      <div className="relative grid grid-cols-2 w-24 h-24 rounded-lg overflow-hidden shrink-0">
                        <div style={{ backgroundColor: t.light }} className="flex items-center justify-center">
                          <ChessPieceSvg type="n" color="w" pieceStyle={prefs.pieceStyle} className="w-8 h-8" />
                        </div>
                        <div
                          style={{ backgroundColor: isPlaying ? t.lastDark : t.dark }}
                          className="relative flex items-center justify-center"
                        >
                          {!isPlaying ? (
                            <ChessPieceSvg type="p" color="b" pieceStyle={prefs.pieceStyle} className="w-7 h-7 opacity-85" />
                          ) : (
                            <>
                              <span
                                key={`queen-fly-${animPreviewTick}`}
                                className="w-full h-full flex items-center justify-center z-10 transition-transform duration-300"
                                style={{
                                  animation: 'ind-banner-pop 280ms cubic-bezier(0.22, 1, 0.36, 1) forwards',
                                }}
                              >
                                <ChessPieceSvg type="q" color="w" pieceStyle={prefs.pieceStyle} className="w-9 h-9" />
                              </span>
                              <span
                                key={`fx-${animPreviewTick}`}
                                className="absolute inset-0 flex items-center justify-center pointer-events-none z-20"
                              >
                                <span
                                  className={`absolute w-9 h-9 rounded-full animate-impact-flash ${vfx.flash}`}
                                />
                                <span className="absolute inset-0 flex items-center justify-center animate-captured-shatter">
                                  <ChessPieceSvg type="p" color="b" pieceStyle={prefs.pieceStyle} className="w-7 h-7" />
                                </span>
                                {isReel && (
                                  <>
                                    <span
                                      className={`absolute w-11 h-11 rounded-full border-2 animate-reel-ring ${vfx.ring1}`}
                                    />
                                    <span
                                      className={`absolute w-11 h-11 rounded-full border animate-reel-ring-delayed ${vfx.ring2}`}
                                    />
                                  </>
                                )}
                                {PREVIEW_DUST.map((p) => (
                                  <span
                                    key={p.id}
                                    className="absolute rounded-full animate-dust-burst"
                                    style={
                                      {
                                        width: `${p.sizePx}px`,
                                        height: `${p.sizePx}px`,
                                        backgroundColor: isReel && p.id % 2 === 0 ? vfx.dust : p.color,
                                        animationDelay: `${p.delayMs}ms`,
                                        '--dust-x': `${p.dxPx}px`,
                                        '--dust-y': `${p.dyPx}px`,
                                      } as React.CSSProperties
                                    }
                                  />
                                ))}
                              </span>
                            </>
                          )}
                        </div>
                        <div
                          style={{ backgroundColor: isPlaying ? t.lastLight : t.dark }}
                          className="flex items-center justify-center"
                        >
                          {!isPlaying && (
                            <ChessPieceSvg type="q" color="w" pieceStyle={prefs.pieceStyle} className="w-8 h-8" />
                          )}
                        </div>
                        <div style={{ backgroundColor: t.light }} className="relative flex items-center justify-center">
                          <ChessPieceSvg type="k" color="b" pieceStyle={prefs.pieceStyle} className="w-8 h-8" />
                          {isPlaying && isReel && (
                            <span
                              className={`absolute inset-0 pointer-events-none ring-2 ring-inset ${vfx.kingRing}`}
                            />
                          )}
                        </div>
                      </div>

                      <div className="pl-3 flex-1 flex flex-col items-end gap-2">
                        <span className={`inline-flex items-center gap-1 text-[11px] font-bold ${vfx.text}`}>
                          <Zap size={13} />
                          {vfx.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => triggerAnimationPreview(item.id)}
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold transition-colors"
                        >
                          <Play size={12} /> Test FX
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Item Title & Description */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-[#141518] dark:text-[#F4F5F7] flex items-center gap-2 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          item.category === 'sound'
                            ? 'bg-sky-500/12 text-[#0284C7] dark:text-[#38BDF8]'
                            : item.category === 'animation'
                              ? 'bg-amber-500/15 text-[#9E7412] dark:text-[#DFB247]'
                              : 'bg-[#DFB247]/14 text-[#9E7412] dark:text-[#DFB247]'
                        }`}
                      >
                        {item.category === 'board' && <BoardTileGlyph className="w-4 h-4" />}
                        {item.category === 'pieces' && <Crown size={15} />}
                        {item.category === 'sound' && <SoundWaveGlyph className="w-4 h-4" />}
                        {item.category === 'animation' && <Zap size={15} />}
                      </span>
                      <span className="truncate">{item.name}</span>
                      {(item.badgeText === 'New' || item.badgeText === 'Rare') && (
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            item.badgeText === 'Rare'
                              ? 'text-[#4E7A45] dark:text-[#78A66C]'
                              : 'text-[#8F6A00] dark:text-[#DFB247]'
                          }`}
                        >
                          · {item.badgeText}
                        </span>
                      )}
                    </h2>
                    {equipped ? (
                      <span className="text-[11px] font-bold text-[#1F6F50] inline-flex items-center gap-1 shrink-0">
                        <Check size={12} /> Equipped
                      </span>
                    ) : owned ? (
                      <span className="text-[11px] font-semibold text-[#52555E] dark:text-[#9CA3AF] shrink-0">
                        Owned
                      </span>
                    ) : (
                      <span
                        className={`font-mono-num text-xs font-bold inline-flex items-center gap-1 shrink-0 ${
                          item.currency === 'coins'
                            ? 'text-[#8F6A00] dark:text-[#DFB247]'
                            : 'text-[#0284C7] dark:text-[#38BDF8]'
                        }`}
                      >
                        {item.currency === 'coins' ? <CoinIcon size={14} /> : <GemIcon size={14} />}
                        {item.price.toLocaleString()}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-1 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>

              {/* Action CTA */}
              {equipped ? (
                <button
                  type="button"
                  disabled
                  className="w-full min-h-[42px] rounded-xl bg-[#1F6F50]/15 text-[#1F6F50] text-xs font-bold cursor-default"
                >
                  Active on board
                </button>
              ) : owned ? (
                <button
                  type="button"
                  data-testid={`shop-equip-${item.id}`}
                  onClick={() => equipShopItem(item.id)}
                  className="w-full min-h-[42px] rounded-xl bg-[#EAEAE6] dark:bg-[#132920] hover:bg-[#DFDFD9] dark:hover:bg-[#2E2E2E] text-[#141518] dark:text-[#F4F5F7] text-xs font-bold transition-colors"
                >
                  Equip
                </button>
              ) : (
                <button
                  type="button"
                  data-testid={`shop-buy-${item.id}`}
                  disabled={!affordable}
                  onClick={() => buyShopItem(item.id)}
                  className={`w-full min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    affordable
                      ? 'bg-[#DFB247] hover:bg-[#E9C974] text-[#111610]'
                      : 'bg-[#F0F0EC] dark:bg-[#1E1E1E] text-[#6E737D] dark:text-[#A3AAB7] cursor-not-allowed'
                  }`}
                >
                  <span>{affordable ? 'Buy ·' : 'Need'}</span>
                  {item.currency === 'coins' ? <CoinIcon size={14} /> : <GemIcon size={14} />}
                  <span className="font-mono-num">
                    {item.price.toLocaleString()} {item.currency === 'coins' ? 'Coins' : 'Gems'}
                  </span>
                </button>
              )}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
    </div>
  );
}
