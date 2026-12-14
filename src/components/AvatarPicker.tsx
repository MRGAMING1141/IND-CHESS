import { useRef, useState } from 'react';
import { CheckCircle2, ImagePlus, Loader2, ShieldAlert, Trash2 } from 'lucide-react';
import { AVATAR_PRESETS } from '../chess/types';
import { processAndModerateAvatarFile } from '../lib/avatarService';
import { AvatarDisplay, isImageAvatar } from './AvatarDisplay';

interface AvatarPickerProps {
  value: string;
  onChange: (nextAvatar: string) => void;
  label?: string;
}

export function AvatarPicker({ value, onChange, label = 'Profile photo or emblem' }: AvatarPickerProps) {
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
        setStatusMsg({
          tone: 'ok',
          text: 'Photo passed automated safety check.',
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
        <span className="block text-xs font-semibold text-[#55635B] dark:text-[#9AA89F]">
          {label}
        </span>
        <span className="text-[11px] text-[#6B7A71] dark:text-[#8E9D93]">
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#1F5E3B] dark:border-[#B8E08A] text-[#1F5E3B] dark:text-[#B8E08A] text-xs font-semibold hover:bg-[#EFF4EE] dark:hover:bg-[#1E2B23] disabled:opacity-50"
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
                setStatusMsg(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold text-[#55635B] dark:text-[#9AA89F] hover:text-rose-600"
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
              setStatusMsg(null);
            }}
            aria-label={`Select ${preset.label} emblem`}
            className={`h-11 rounded-lg border text-xl flex items-center justify-center transition-colors ${
              value === preset.id
                ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#E8F1E7] dark:bg-[#243628]'
                : 'border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F6F7F4] dark:bg-[#1B2520] hover:border-[#9EB0A2]'
            }`}
          >
            {preset.symbol}
          </button>
        ))}
      </div>
    </div>
  );
}
