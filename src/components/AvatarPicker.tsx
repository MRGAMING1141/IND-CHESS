import { useRef, useState } from 'react';
import { CheckCircle2, ImagePlus, Loader2, ShieldAlert, Trash2 } from 'lucide-react';
import { AVATAR_PRESETS, type AvatarModerationStatus } from '../chess/types';
import { processAndModerateAvatarFile } from '../lib/avatarService';
import { AvatarDisplay, isImageAvatar } from './AvatarDisplay';

interface AvatarPickerProps {
  value: string;
  onChange: (nextAvatar: string) => void;
  onModerationStatusChange?: (status: AvatarModerationStatus) => void;
  label?: string;
}

export function AvatarPicker({
  value,
  onChange,
  onModerationStatusChange,
  label = 'Profile photo or emblem',
}: AvatarPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [checking, setChecking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setChecking(true);
    setStatusMsg(null);
    try {
      const result = await processAndModerateAvatarFile(file);
      if (result.safe && result.dataUrl) {
        onChange(result.dataUrl);
        onModerationStatusChange?.(result.moderationStatus);
        setStatusMsg({
          tone: 'ok',
          text:
            result.moderationStatus === 'pending'
              ? 'Photo uploaded (<200 KB) and marked pending review.'
              : 'Photo passed automated safety check.',
        });
      } else {
        setStatusMsg({
          tone: 'err',
          text: result.reason || 'Photo rejected by safety filter.',
        });
      }
    } catch (err) {
      setStatusMsg({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to process image.',
      });
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">
          {label}
        </span>
        <span className="text-[11px] text-[#717580] dark:text-[#8E9D93]">
          Auto-screened for all-ages safety
        </span>
      </div>

      {/* Preview + Upload Photo controls */}
      <div className="flex flex-wrap items-center gap-3">
        <AvatarDisplay avatar={value} alt="Selected profile avatar" sizeClass="w-14 h-14" />
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => void handleFileSelect(e)}
          />
          <button
            type="button"
            disabled={checking}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#1D4ED8] dark:border-[#38BDF8] text-[#1D4ED8] dark:text-[#38BDF8] text-xs font-semibold hover:bg-[#EFF6FF] dark:hover:bg-[#1D212B] disabled:opacity-50"
          >
            {checking ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
            {checking ? 'Checking photo safety...' : 'Upload photo'}
          </button>

          {isImageAvatar(value) && (
            <button
              type="button"
              disabled={checking}
              onClick={() => {
                onChange(AVATAR_PRESETS[0].id);
                onModerationStatusChange?.('approved');
                setStatusMsg(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] hover:text-rose-600"
            >
              <Trash2 size={13} /> Remove photo
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div
          className={`flex items-start gap-2 p-2.5 rounded-lg text-xs border ${
            statusMsg.tone === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          {statusMsg.tone === 'ok' ? (
            <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
          ) : (
            <ShieldAlert size={14} className="mt-0.5 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Chess Emblem Presets */}
      <div className="grid grid-cols-6 gap-2">
        {AVATAR_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={checking}
            onClick={() => {
              onChange(preset.id);
              onModerationStatusChange?.('approved');
              setStatusMsg(null);
            }}
            aria-label={`Select ${preset.label} emblem`}
            className={`h-11 rounded-lg border text-xl flex items-center justify-center transition-colors ${
              value === preset.id
                ? 'border-[#E8B400] bg-[#1F1D14] text-white'
                : 'border-[#D8D8D4] dark:border-[#262626] bg-[#F5F5F3] dark:bg-[#171717] hover:border-[#9CA3AF]'
            }`}
          >
            {preset.symbol}
          </button>
        ))}
      </div>
    </div>
  );
}
