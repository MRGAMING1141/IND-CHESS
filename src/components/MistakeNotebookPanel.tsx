import { useMemo, useState } from 'react';
import { type PieceSymbol, type Square } from 'chess.js';
import { Bookmark, CheckCircle2, Lightbulb, RotateCcw, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from './ChessBoard';
import { chessSound } from '../chess/sound';
import {
  loadMistakeNotebook,
  recordNotebookAttempt,
  removeNotebookEntry,
  saveMistakeNotebook,
  type NotebookEntry,
} from '../chess/mistakeNotebook';

export function MistakeNotebookPanel() {
  const { prefs, notify, setPage } = useApp();
  const [entries, setEntries] = useState<NotebookEntry[]>(() => loadMistakeNotebook());
  const [selectedId, setSelectedId] = useState<string | null>(() => entries[0]?.id ?? null);
  const [status, setStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [showHint, setShowHint] = useState(false);

  const activeEntry = useMemo(
    () => entries.find((e) => e.id === selectedId) ?? entries[0] ?? null,
    [entries, selectedId],
  );

  const masteredCount = entries.filter((e) => e.mastered).length;

  function persist(next: NotebookEntry[]) {
    setEntries(next);
    saveMistakeNotebook(next);
  }

  function handleMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (!activeEntry || status === 'correct') return;
    const played = (from + to + (promotion ?? '')).toLowerCase();
    const expected = activeEntry.bestMoveUci.toLowerCase();
    if (played === expected || (expected.length === 4 && played.startsWith(expected))) {
      chessSound.playGameOver(true);
      setStatus('correct');
      const next = recordNotebookAttempt(entries, activeEntry.id, true);
      persist(next);
      notify(`Mastered! ${activeEntry.bestMoveSan} fixes your mistake.`, 'success');
    } else {
      chessSound.playCapture();
      setStatus('wrong');
      persist(recordNotebookAttempt(entries, activeEntry.id, false));
    }
  }

  function handleDelete(id: string) {
    const next = removeNotebookEntry(entries, id);
    persist(next);
    if (selectedId === id) {
      setSelectedId(next[0]?.id ?? null);
      setStatus('idle');
      setShowHint(false);
    }
  }

  if (entries.length === 0) {
    return (
      <div
        data-testid="mistake-notebook-panel"
        className="rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/18 bg-white dark:bg-[#0D1C16]/88 p-8 text-center space-y-3"
      >
        <Bookmark size={28} className="mx-auto text-[#DFB247]/80" />
        <h2 className="font-display text-xl font-semibold text-[#141518] dark:text-[#FAF5E8]">
          Your Mistake Notebook is Empty
        </h2>
        <p className="text-xs sm:text-sm text-[#52555E] dark:text-[#B6C2BA] max-w-md mx-auto">
          Run a Game Review in Analysis and click <strong>Notebook</strong> to save blunders and mistakes here for spaced-repetition practice.
        </p>
        <button
          type="button"
          onClick={() => setPage('Analysis')}
          className="ind-cta-brass inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
        >
          Open Game Review
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="mistake-notebook-panel"
      className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
    >
      <section className="lg:col-span-7 space-y-3">
        {activeEntry && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-mono-num font-semibold text-[#9E7412] dark:text-[#DFB247]">
                  Move {activeEntry.moveNumber} · {activeEntry.sourceLabel}
                </div>
                <h2 className="font-display text-xl font-bold text-[#141518] dark:text-[#FAF5E8]">
                  You played <span className="text-rose-500">{activeEntry.playedSan}</span> — find the better move
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowHint(true)}
                  className="ind-btn-glass inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <Lightbulb size={13} />
                  Hint
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatus('idle');
                    setShowHint(false);
                  }}
                  className="ind-btn-glass inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw size={13} />
                  Reset
                </button>
              </div>
            </div>

            <div className="max-w-[520px] w-full">
              <ChessBoard
                fen={activeEntry.fenBefore}
                orientation={activeEntry.color === 'w' ? 'white' : 'black'}
                boardTheme={prefs.boardTheme}
                pieceStyle={prefs.pieceStyle}
                animationStyle={prefs.pieceAnimation}
                animationPack={prefs.animationPack}
                showCoordinates={prefs.showCoordinates}
                highContrast={prefs.highContrastBoard}
                interactive={status !== 'correct'}
                allowedColor={activeEntry.color}
                hintMove={
                  showHint || status === 'correct'
                    ? {
                        from: activeEntry.bestMoveUci.slice(0, 2),
                        to: activeEntry.bestMoveUci.slice(2, 4),
                      }
                    : null
                }
                onMove={handleMove}
              />
            </div>

            {status === 'correct' && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Solved! {activeEntry.bestMoveSan} saved ~{(activeEntry.cpLoss / 100).toFixed(1)} pawns.
              </div>
            )}
            {status === 'wrong' && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/12 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                Not the best move — try again or reveal the hint.
              </div>
            )}
          </>
        )}
      </section>

      <aside className="lg:col-span-5 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/18 bg-white dark:bg-[#0D1C16]/88 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#141518] dark:text-[#FAF5E8]">
            Saved Mistakes ({masteredCount}/{entries.length} mastered)
          </h3>
        </div>
        <div className="max-h-[420px] overflow-y-auto divide-y divide-[#ECECE8] dark:divide-[#1B382C] pr-1">
          {entries.map((entry) => {
            const active = entry.id === activeEntry?.id;
            return (
              <div
                key={entry.id}
                className={`py-2.5 px-2 rounded-lg flex items-center justify-between gap-2 transition-colors ${
                  active ? 'bg-[#DFB247]/14' : 'hover:bg-[#F5F5F3] dark:hover:bg-[#142A20]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(entry.id);
                    setStatus('idle');
                    setShowHint(false);
                  }}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141518] dark:text-[#FAF5E8]">
                    {entry.mastered && <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />}
                    <span className="font-mono-num">
                      {entry.moveNumber}. {entry.playedSan}
                    </span>
                    <span className="text-[10px] text-rose-500 uppercase font-bold">
                      {entry.classification}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#52555E] dark:text-[#9CA3AF] truncate">
                    {entry.sourceLabel} · {entry.attempts} {entry.attempts === 1 ? 'try' : 'tries'}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label="Remove mistake from notebook"
                  onClick={() => handleDelete(entry.id)}
                  className="p-1.5 rounded-lg text-[#6B7280] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
