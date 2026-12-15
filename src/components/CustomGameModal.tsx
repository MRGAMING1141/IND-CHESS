import { useMemo } from 'react';
import type { PieceSymbol } from 'chess.js';
import { Copy, Infinity as InfinityIcon, Minus, Plus, RotateCcw, X } from 'lucide-react';
import {
  buildCustomBoard,
  CUSTOM_ARMY_PRESETS,
  isStandardArmyConfig,
  STANDARD_ARMY,
  totalArmyPieces,
  type CustomArmyCounts,
} from '../chess/customRules';
import { BOARD_THEMES, type AiDifficulty, type BoardThemeId } from '../chess/types';
import { ChessPieceSvg } from './ChessPieceSvg';

const PIECE_ROWS: { key: keyof CustomArmyCounts; label: string; min: number; max: number }[] = [
  { key: 'k', label: 'King', min: 1, max: 8 },
  { key: 'q', label: 'Queen', min: 0, max: 15 },
  { key: 'r', label: 'Rook', min: 0, max: 15 },
  { key: 'b', label: 'Bishop', min: 0, max: 15 },
  { key: 'n', label: 'Knight', min: 0, max: 15 },
  { key: 'p', label: 'Pawn', min: 0, max: 16 },
];

const QUICK_TC = [
  { id: '∞', label: 'Infinity' },
  { id: '1+0', label: '1+0' },
  { id: '3+0', label: '3+0' },
  { id: '5+0', label: '5+0' },
  { id: '10+0', label: '10+0' },
  { id: '15+10', label: '15+10' },
];

interface CustomGameModalProps {
  timeControl: string;
  onChangeTimeControl: (tc: string) => void;
  colorChoice: 'white' | 'black' | 'random';
  onChangeColorChoice: (c: 'white' | 'black' | 'random') => void;
  roomVisibility: 'public' | 'private';
  onChangeRoomVisibility: (v: 'public' | 'private') => void;
  rated: boolean;
  onChangeRated: (r: boolean) => void;
  aiDifficulty: AiDifficulty;
  onChangeAiDifficulty: (d: AiDifficulty) => void;
  whiteArmy: CustomArmyCounts;
  blackArmy: CustomArmyCounts;
  onChangeWhiteArmy: (next: CustomArmyCounts) => void;
  onChangeBlackArmy: (next: CustomArmyCounts) => void;
  boardTheme: BoardThemeId;
  onClose: () => void;
  onStartOffline: (mode: 'ai' | 'local' | 'ai_vs_ai') => void;
  onCreateOnlineRoom: () => void;
}

export function CustomGameModal({
  timeControl,
  onChangeTimeControl,
  colorChoice,
  onChangeColorChoice,
  roomVisibility,
  onChangeRoomVisibility,
  rated,
  onChangeRated,
  aiDifficulty,
  onChangeAiDifficulty,
  whiteArmy,
  blackArmy,
  onChangeWhiteArmy,
  onChangeBlackArmy,
  boardTheme,
  onClose,
  onStartOffline,
  onCreateOnlineRoom,
}: CustomGameModalProps) {
  const previewBoard = useMemo(() => buildCustomBoard(whiteArmy, blackArmy), [whiteArmy, blackArmy]);
  const theme = BOARD_THEMES[boardTheme] ?? BOARD_THEMES.forest;
  const whiteTotal = totalArmyPieces(whiteArmy);
  const blackTotal = totalArmyPieces(blackArmy);
  const isStandard = isStandardArmyConfig(whiteArmy, blackArmy);
  const isMultiKing = whiteArmy.k > 1 || blackArmy.k > 1;

  function adjustCount(
    team: 'white' | 'black',
    key: keyof CustomArmyCounts,
    delta: number,
  ) {
    const current = team === 'white' ? whiteArmy : blackArmy;
    const total = totalArmyPieces(current);
    const meta = PIECE_ROWS.find((r) => r.key === key)!;
    const nextVal = Math.max(meta.min, Math.min(meta.max, current[key] + delta));
    if (delta > 0 && total >= 32) return;
    if (nextVal === current[key]) return;
    const updated = { ...current, [key]: nextVal };
    if (team === 'white') onChangeWhiteArmy(updated);
    else onChangeBlackArmy(updated);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050811]/90 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Custom game setup"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-2xl border border-[#E5E5E2] dark:border-[#262A34] bg-white dark:bg-[#17191F] p-4 sm:p-6 space-y-5 my-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#141518] dark:text-[#F8F8F6]">
              Custom Game Builder
            </h2>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
              Choose kings &amp; pieces for both teams, plus any clock including Infinity.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom game builder"
            className="p-2 rounded-lg border border-[#E5E5E2] dark:border-[#262A34] text-[#52555E] dark:text-[#9CA3AF] hover:text-[#141518] dark:hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        {/* Quick Presets */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">
              Army Presets
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeBlackArmy({ ...whiteArmy })}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E5E5E2] dark:border-[#262A34] text-[11px] font-semibold hover:border-[#1D4ED8] dark:hover:border-[#38BDF8]"
              >
                <Copy size={12} />
                Mirror White → Black
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeWhiteArmy({ ...STANDARD_ARMY });
                  onChangeBlackArmy({ ...STANDARD_ARMY });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E5E5E2] dark:border-[#262A34] text-[11px] font-semibold hover:border-[#1D4ED8] dark:hover:border-[#38BDF8]"
              >
                <RotateCcw size={12} />
                Reset
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CUSTOM_ARMY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onChangeWhiteArmy({ ...preset.white });
                  onChangeBlackArmy({ ...preset.black });
                }}
                className="px-3 py-1.5 rounded-lg border border-[#E5E5E2] dark:border-[#262A34] bg-[#F8F8F6] dark:bg-[#1C1F27] hover:border-[#1D4ED8] dark:hover:border-[#38BDF8] text-xs font-semibold"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Team Builders + Live Mini Board Preview */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          {/* Your Team (White) */}
          <div className="md:col-span-4 rounded-xl border border-[#E5E5E2] dark:border-[#22252E] bg-[#F8F8F6] dark:bg-[#0C0D10] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#141518] dark:text-[#F8F8F6]">
                White Team (You)
              </span>
              <span className="font-mono-num text-[11px] text-[#52555E] dark:text-[#9CA3AF]">
                {whiteTotal}/32
              </span>
            </div>
            <div className="space-y-1.5">
              {PIECE_ROWS.map((row) => (
                <div key={`w-${row.key}`} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ChessPieceSvg type={row.key as PieceSymbol} color="w" className="w-6 h-6 shrink-0" />
                    <span className="text-xs font-medium">{row.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Decrease White ${row.label}`}
                      onClick={() => adjustCount('white', row.key, -1)}
                      disabled={whiteArmy[row.key] <= row.min}
                      className="w-7 h-7 rounded-md border border-[#E5E5E2] dark:border-[#262A34] bg-white dark:bg-[#17191F] flex items-center justify-center disabled:opacity-35 hover:border-[#1D4ED8] dark:hover:border-[#38BDF8]"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="w-6 text-center font-mono-num text-xs font-semibold">
                      {whiteArmy[row.key]}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase White ${row.label}`}
                      onClick={() => adjustCount('white', row.key, 1)}
                      disabled={whiteArmy[row.key] >= row.max || whiteTotal >= 32}
                      className="w-7 h-7 rounded-md border border-[#E5E5E2] dark:border-[#262A34] bg-white dark:bg-[#17191F] flex items-center justify-center disabled:opacity-35 hover:border-[#1D4ED8] dark:hover:border-[#38BDF8]"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Enemy Team (Black) */}
          <div className="md:col-span-4 rounded-xl border border-[#E5E5E2] dark:border-[#22252E] bg-[#F8F8F6] dark:bg-[#0C0D10] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#141518] dark:text-[#F8F8F6]">
                Black Team (Enemy)
              </span>
              <span className="font-mono-num text-[11px] text-[#52555E] dark:text-[#9CA3AF]">
                {blackTotal}/32
              </span>
            </div>
            <div className="space-y-1.5">
              {PIECE_ROWS.map((row) => (
                <div key={`b-${row.key}`} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ChessPieceSvg type={row.key as PieceSymbol} color="b" className="w-6 h-6 shrink-0" />
                    <span className="text-xs font-medium">{row.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Decrease Black ${row.label}`}
                      onClick={() => adjustCount('black', row.key, -1)}
                      disabled={blackArmy[row.key] <= row.min}
                      className="w-7 h-7 rounded-md border border-[#E5E5E2] dark:border-[#262A34] bg-white dark:bg-[#17191F] flex items-center justify-center disabled:opacity-35 hover:border-[#1D4ED8] dark:hover:border-[#38BDF8]"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="w-6 text-center font-mono-num text-xs font-semibold">
                      {blackArmy[row.key]}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase Black ${row.label}`}
                      onClick={() => adjustCount('black', row.key, 1)}
                      disabled={blackArmy[row.key] >= row.max || blackTotal >= 32}
                      className="w-7 h-7 rounded-md border border-[#E5E5E2] dark:border-[#262A34] bg-white dark:bg-[#17191F] flex items-center justify-center disabled:opacity-35 hover:border-[#1D4ED8] dark:hover:border-[#38BDF8]"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Live Board Preview */}
          <div className="md:col-span-4 space-y-2">
            <div className="text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">
              Board Preview
            </div>
            <div className="w-full max-w-[240px] mx-auto aspect-square rounded-lg overflow-hidden border border-[#E5E5E2] dark:border-[#262A34] grid grid-cols-8 grid-rows-8">
              {previewBoard.flatMap((row, r) =>
                row.map((cell, c) => {
                  const isLight = (r + c) % 2 === 0;
                  return (
                    <div
                      key={`${r}-${c}`}
                      style={{ backgroundColor: isLight ? theme.light : theme.dark }}
                      className="flex items-center justify-center"
                    >
                      {cell && <ChessPieceSvg type={cell.type} color={cell.color} className="w-full h-full" />}
                    </div>
                  );
                }),
              )}
            </div>
            {isMultiKing && (
              <p className="text-[11px] text-[#1D4ED8] dark:text-[#38BDF8] text-center font-medium">
                Multi-King mode: capture all enemy kings to win!
              </p>
            )}
          </div>
        </div>

        {/* Clock & Options Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#ECECE8] dark:border-[#1F222A]">
          <div className="space-y-2">
            <label htmlFor="custom-tc" className="block text-xs font-semibold">
              Time Control
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TC.map((tc) => (
                <button
                  key={tc.id}
                  type="button"
                  onClick={() => onChangeTimeControl(tc.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-mono-num font-semibold ${
                    timeControl === tc.id
                      ? 'border-[#1D4ED8] dark:border-[#38BDF8] bg-[#EFF6FF] dark:bg-[#1E222D] text-[#1D4ED8] dark:text-[#60A5FA]'
                      : 'border-[#E5E5E2] dark:border-[#262A34]'
                  }`}
                >
                  {tc.id === '∞' && <InfinityIcon size={13} />}
                  {tc.label}
                </button>
              ))}
            </div>
            <input
              id="custom-tc"
              type="text"
              value={timeControl}
              onChange={(e) => onChangeTimeControl(e.target.value)}
              placeholder="e.g. ∞, 10+5, 25+0"
              className="w-full px-3 py-2 rounded-lg border border-[#E5E5E2] dark:border-[#262A34] bg-[#F8F8F6] dark:bg-[#1C1F27] text-base sm:text-sm font-mono-num"
            />
          </div>

          <div className="space-y-2.5">
            <div>
              <span className="block text-xs font-semibold mb-1.5">Your Side (vs AI)</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['white', 'random', 'black'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onChangeColorChoice(c)}
                    className={`py-1.5 rounded-lg border text-xs font-semibold capitalize ${
                      colorChoice === c
                        ? 'border-[#1D4ED8] dark:border-[#38BDF8] bg-[#EFF6FF] dark:bg-[#1E222D] text-[#1D4ED8] dark:text-[#60A5FA]'
                        : 'border-[#E5E5E2] dark:border-[#262A34]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="custom-ai-lvl" className="block text-xs font-semibold mb-1">
                  Computer Level
                </label>
                <select
                  id="custom-ai-lvl"
                  value={aiDifficulty}
                  onChange={(e) => onChangeAiDifficulty(e.target.value as AiDifficulty)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5E5E2] dark:border-[#262A34] bg-[#F8F8F6] dark:bg-[#1C1F27] text-xs font-medium"
                >
                  {(['Beginner', 'Easy', 'Medium', 'Hard', 'Expert', 'Max'] as AiDifficulty[]).map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              {isStandard && (
                <div>
                  <span className="block text-xs font-semibold mb-1">Online Room</span>
                  <div className="grid grid-cols-2 gap-1">
                    {(['public', 'private'] as const).map((vis) => (
                      <button
                        key={vis}
                        type="button"
                        onClick={() => onChangeRoomVisibility(vis)}
                        className={`py-1.5 rounded-lg border text-[11px] font-semibold capitalize ${
                          roomVisibility === vis
                            ? 'border-[#1D4ED8] dark:border-[#38BDF8] bg-[#EFF6FF] dark:bg-[#1E222D] text-[#1D4ED8] dark:text-[#60A5FA]'
                            : 'border-[#E5E5E2] dark:border-[#262A34]'
                        }`}
                      >
                        {vis}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {isStandard && (
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={rated}
                  onChange={(e) => onChangeRated(e.target.checked)}
                  className="accent-[#1D4ED8]"
                />
                <span>Rated online room</span>
              </label>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          <button
            type="button"
            onClick={() => onStartOffline('ai')}
            className="py-2.5 px-3 rounded-lg bg-[#1D4ED8] dark:bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1E40AF] dark:hover:bg-[#3B82F6]"
          >
            Play vs Computer
          </button>
          <button
            type="button"
            onClick={() => onStartOffline('local')}
            className="py-2.5 px-3 rounded-lg border border-[#1D4ED8] dark:border-[#38BDF8] text-[#1D4ED8] dark:text-[#38BDF8] text-xs font-semibold hover:bg-[#EFF6FF] dark:hover:bg-[#1E222D]"
          >
            2 Players (Local)
          </button>
          <button
            type="button"
            onClick={() => onStartOffline('ai_vs_ai')}
            className="py-2.5 px-3 rounded-lg border border-[#E5E5E2] dark:border-[#262A34] text-xs font-semibold hover:border-[#1D4ED8] dark:hover:border-[#38BDF8]"
          >
            Watch AI vs AI
          </button>
          <button
            type="button"
            disabled={!isStandard}
            onClick={onCreateOnlineRoom}
            title={isStandard ? 'Create an online room with these clock settings' : 'Online rooms use standard pieces'}
            className="py-2.5 px-3 rounded-lg border border-[#E5E5E2] dark:border-[#262A34] text-xs font-semibold hover:border-[#1D4ED8] dark:hover:border-[#38BDF8] disabled:opacity-40"
          >
            {isStandard ? 'Online Room' : 'Offline Only'}
          </button>
        </div>
      </div>
    </div>
  );
}
