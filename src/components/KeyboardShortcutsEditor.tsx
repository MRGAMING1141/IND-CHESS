import { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_SHORTCUTS,
  SHORTCUT_META,
  eventToShortcutBinding,
  findShortcutConflict,
  formatShortcutLabel,
  type KeyboardShortcutsMap,
  type ShortcutActionId,
} from '../chess/shortcuts';
import { chessSound } from '../chess/sound';

interface KeyboardShortcutsEditorProps {
  shortcuts: KeyboardShortcutsMap;
  enabled: boolean;
  onChangeEnabled: (enabled: boolean) => void;
  onChangeShortcuts: (next: KeyboardShortcutsMap) => void;
  onCaptureStateChange?: (isCapturing: boolean) => void;
  compact?: boolean;
}

export function KeyboardShortcutsEditor({
  shortcuts,
  enabled,
  onChangeEnabled,
  onChangeShortcuts,
  onCaptureStateChange,
  compact = false,
}: KeyboardShortcutsEditorProps) {
  const [capturingId, setCapturingId] = useState<ShortcutActionId | null>(null);
  const [conflict, setConflict] = useState<{
    targetId: ShortcutActionId;
    otherId: ShortcutActionId;
    binding: string;
  } | null>(null);
  const [hintNotice, setHintNotice] = useState<string | null>(null);

  useEffect(() => {
    onCaptureStateChange?.(Boolean(capturingId));
  }, [capturingId, onCaptureStateChange]);

  useEffect(() => {
    if (!capturingId) return;

    const handleCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setCapturingId(null);
        setHintNotice(null);
        return;
      }

      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        onChangeShortcuts({ ...shortcuts, [capturingId]: '' });
        setConflict(null);
        setHintNotice('Binding cleared.');
        setCapturingId(null);
        chessSound.playUiClick();
        return;
      }

      const binding = eventToShortcutBinding(e);
      if (!binding) {
        setHintNotice('Choose a letter, number, arrow, or Space key (no Cmd/Meta or Tab).');
        return;
      }

      const otherId = findShortcutConflict(shortcuts, capturingId, binding);
      if (otherId) {
        setConflict({ targetId: capturingId, otherId, binding });
        setHintNotice(null);
        setCapturingId(null);
        return;
      }

      onChangeShortcuts({ ...shortcuts, [capturingId]: binding });
      setConflict(null);
      setHintNotice(null);
      setCapturingId(null);
      chessSound.playUiClick();
    };

    window.addEventListener('keydown', handleCapture, true);
    return () => window.removeEventListener('keydown', handleCapture, true);
  }, [capturingId, onChangeShortcuts, shortcuts]);

  const handleSwapConflict = () => {
    if (!conflict) return;
    const prevTargetBinding = shortcuts[conflict.targetId];
    onChangeShortcuts({
      ...shortcuts,
      [conflict.targetId]: conflict.binding,
      [conflict.otherId]: prevTargetBinding,
    });
    setConflict(null);
    setHintNotice(null);
    chessSound.playUiClick();
  };

  const handleUnbindOtherConflict = () => {
    if (!conflict) return;
    onChangeShortcuts({
      ...shortcuts,
      [conflict.targetId]: conflict.binding,
      [conflict.otherId]: '',
    });
    setConflict(null);
    setHintNotice(null);
    chessSound.playUiClick();
  };

  const handleReset = () => {
    onChangeShortcuts({ ...DEFAULT_SHORTCUTS });
    setConflict(null);
    setCapturingId(null);
    setHintNotice('Defaults restored.');
    chessSound.playUiClick();
  };

  const labelFor = (id: ShortcutActionId) => SHORTCUT_META.find((m) => m.id === id)?.label ?? id;

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
        {!compact && (
          <div className="flex items-center gap-2.5 min-w-0">
            <Keyboard size={18} className="text-[#DFB247] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#141518] dark:text-[#F4F5F7]">
                Keyboard Shortcuts
              </h2>
              <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                Click any keycap to rebind. Press Escape to cancel or Backspace to clear.
              </p>
            </div>
          </div>
        )}
        <div className={`flex items-center gap-2 shrink-0 ${compact ? 'w-full justify-between' : ''}`}>
          <button
            type="button"
            data-testid="shortcuts-enable-toggle"
            onClick={() => {
              chessSound.playUiClick();
              onChangeEnabled(!enabled);
            }}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              enabled
                ? 'border-[#DFB247] bg-[#DFB247]/10 text-[#B58900] dark:text-[#DFB247]'
                : 'border-[#D8D8D4] dark:border-[#1F3F32] text-[#52555E] dark:text-[#9CA3AF]'
            }`}
          >
            {enabled ? 'Shortcuts On' : 'Shortcuts Off'}
          </button>
          <button
            type="button"
            data-testid="shortcuts-reset-btn"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E5E5E2] dark:border-[#2A2A2A] hover:border-[#9CA3AF] text-xs font-semibold text-[#52555E] dark:text-[#CBD5E1] transition-colors"
          >
            <RotateCcw size={12} />
            Reset
          </button>
        </div>
      </div>

      {capturingId && (
        <div
          data-testid="shortcut-capture-banner"
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#DFB247] bg-[#DFB247]/10 text-xs font-medium text-[#141518] dark:text-[#F4F5F7]"
        >
          <span>
            Press a key for <strong>{labelFor(capturingId)}</strong> (Esc to cancel, Backspace to clear).
          </span>
          <button
            type="button"
            onClick={() => setCapturingId(null)}
            className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10"
            aria-label="Cancel key capture"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {conflict && (
        <div
          data-testid="shortcut-conflict-banner"
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-[#141518] dark:text-[#F4F5F7]"
        >
          <span>
            <strong className="font-mono-num">{formatShortcutLabel(conflict.binding)}</strong> is already used by{' '}
            <strong>{labelFor(conflict.otherId)}</strong>.
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="shortcut-conflict-swap"
              onClick={handleSwapConflict}
              className="px-2.5 py-1 rounded-md bg-[#DFB247] text-[#0A1712] font-bold"
            >
              Swap
            </button>
            <button
              type="button"
              onClick={handleUnbindOtherConflict}
              className="px-2.5 py-1 rounded-md border border-[#D8D8D4] dark:border-[#343434] font-semibold"
            >
              Replace
            </button>
            <button
              type="button"
              onClick={() => setConflict(null)}
              className="px-2 py-1 text-[#52555E] dark:text-[#9CA3AF] hover:underline"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {hintNotice && !capturingId && !conflict && (
        <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">{hintNotice}</div>
      )}

      <div
        className={`grid grid-cols-1 ${
          compact ? 'sm:grid-cols-2 gap-2' : 'sm:grid-cols-2 gap-2.5'
        } ${enabled ? '' : 'opacity-60'}`}
      >
        {SHORTCUT_META.map((item) => {
          const isCapturing = capturingId === item.id;
          const binding = shortcuts[item.id] ?? '';
          return (
            <div
              key={item.id}
              className={`flex items-center justify-between gap-2 rounded-xl border ${
                isCapturing
                  ? 'border-[#DFB247] bg-[#DFB247]/10'
                  : 'border-[#E5E5E2] dark:border-[#242424] bg-[#FAFAF8] dark:bg-[#111111]'
              } ${compact ? 'px-3 py-2' : 'px-3.5 py-2.5'} transition-colors`}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#141518] dark:text-[#F4F5F7] truncate">
                  {item.label}
                </div>
                {!compact && (
                  <div className="text-[11px] text-[#52555E] dark:text-[#9CA3AF] truncate">
                    {item.description}
                  </div>
                )}
              </div>
              <button
                type="button"
                data-testid={`shortcut-key-${item.id}`}
                onClick={() => {
                  setConflict(null);
                  setHintNotice(null);
                  setCapturingId((curr) => (curr === item.id ? null : item.id));
                }}
                aria-label={`Set shortcut for ${item.label}`}
                className={`shrink-0 min-w-[68px] px-2.5 py-1 rounded-md font-mono-num text-[11px] font-bold border text-center transition-colors ${
                  isCapturing
                    ? 'border-[#DFB247] bg-[#DFB247] text-[#0A1712]'
                    : binding
                      ? 'border-[#D8D8D4] dark:border-[#323232] bg-white dark:bg-[#1B1B1B] text-[#141518] dark:text-[#F4F5F7] hover:border-[#DFB247]'
                      : 'border-dashed border-[#D8D8D4] dark:border-[#323232] text-[#717580] hover:border-[#9CA3AF]'
                }`}
              >
                {isCapturing ? 'Press…' : formatShortcutLabel(binding)}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
