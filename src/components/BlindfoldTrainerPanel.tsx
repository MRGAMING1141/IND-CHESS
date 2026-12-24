import { useMemo, useState } from 'react';
import { Eye, EyeOff, Flame, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from './ChessBoard';
import { chessSound } from '../chess/sound';
import {
  generateBlindfoldQuestion,
  type BlindfoldDrillMode,
} from '../chess/blindfoldTrainer';

const BEST_STREAK_KEY = 'indchess_blindfold_best_streak_v1';

function loadBestStreak(): number {
  try {
    const v = Number(localStorage.getItem(BEST_STREAK_KEY) || '0');
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  } catch {
    return 0;
  }
}

export function BlindfoldTrainerPanel() {
  const { prefs } = useApp();
  const [mode, setMode] = useState<BlindfoldDrillMode>('color');
  const [seed, setSeed] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState<number>(() => loadBestStreak());
  const [correctTotal, setCorrectTotal] = useState(0);
  const [answeredTotal, setAnsweredTotal] = useState(0);
  const [showPeek, setShowPeek] = useState(false);

  const question = useMemo(() => generateBlindfoldQuestion(mode, seed), [mode, seed]);
  const isCorrect = selected !== null && selected === question.answer;

  function handleAnswer(option: string) {
    if (selected !== null) return;
    setSelected(option);
    setAnsweredTotal((a) => a + 1);
    if (option === question.answer) {
      chessSound.playMove();
      setCorrectTotal((c) => c + 1);
      setStreak((s) => {
        const next = s + 1;
        if (next > bestStreak) {
          setBestStreak(next);
          try {
            localStorage.setItem(BEST_STREAK_KEY, String(next));
          } catch {
            // Ignore quota errors
          }
        }
        return next;
      });
    } else {
      chessSound.playCapture();
      setStreak(0);
    }
  }

  function handleNext() {
    setSelected(null);
    setShowPeek(false);
    setSeed((s) => s + 1);
  }

  const accuracy = answeredTotal > 0 ? Math.round((correctTotal / answeredTotal) * 100) : 100;

  return (
    <div
      data-testid="blindfold-trainer-panel"
      className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
    >
      <section className="lg:col-span-7 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/18 bg-white dark:bg-[#0D1C16]/88 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-[#E5E5E2] dark:border-[#1F3F32] p-0.5 bg-[#F5F5F3] dark:bg-[#081611] gap-0.5">
            {(
              [
                ['color', 'Square Color'],
                ['attack', 'Piece Paths'],
                ['sequence', 'Move Vision'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id);
                  setSelected(null);
                  setShowPeek(false);
                  setSeed((s) => s + 1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  mode === id
                    ? 'bg-[#DFB247] text-[#111610]'
                    : 'text-[#52555E] dark:text-[#A9B8B0] hover:text-[#141518] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-xs font-mono-num text-[#52555E] dark:text-[#B6C2BA]">
            <span className="inline-flex items-center gap-1 text-[#9E7412] dark:text-[#DFB247] font-bold">
              <Flame size={13} />
              {streak}
            </span>
            <span>Best {bestStreak}</span>
            <span>{accuracy}%</span>
          </div>
        </div>

        <div className="py-4 space-y-4">
          <h2 className="font-display text-2xl font-semibold text-[#141518] dark:text-[#FAF5E8] leading-snug">
            {question.prompt}
          </h2>

          <div className={`grid gap-2.5 ${question.options.length === 2 ? 'grid-cols-2' : 'grid-cols-2'}`}>
            {question.options.map((opt) => {
              const picked = selected === opt;
              const isAns = opt === question.answer;
              let cls =
                'border-[#E5E5E2] dark:border-[#1F3F32] bg-[#FAF9F5] dark:bg-[#11241C] text-[#141518] dark:text-[#F4F5F7] hover:border-[#DFB247]';
              if (selected !== null) {
                if (isAns) {
                  cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
                } else if (picked) {
                  cls = 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300';
                } else {
                  cls = 'border-[#E5E5E2] dark:border-[#1B382C] opacity-55';
                }
              }
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={selected !== null}
                  onClick={() => handleAnswer(opt)}
                  className={`min-h-[48px] px-4 py-3 rounded-xl border text-sm font-bold transition-colors cursor-pointer disabled:cursor-default ${cls}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          {selected !== null && (
            <div
              className={`rounded-xl px-4 py-3 text-xs leading-relaxed border ${
                isCorrect
                  ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                  : 'border-rose-500/35 bg-rose-500/12 text-rose-800 dark:text-rose-200'
              }`}
            >
              <strong>{isCorrect ? 'Correct!' : `Answer: ${question.answer}.`}</strong>{' '}
              {question.explanation}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={handleNext}
              className="ind-cta-brass inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              <RefreshCw size={13} />
              Next Question
            </button>
            <button
              type="button"
              onClick={() => setShowPeek((p) => !p)}
              className="ind-btn-glass inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            >
              {showPeek ? <EyeOff size={13} /> : <Eye size={13} />}
              {showPeek ? 'Hide Board' : 'Peek Board'}
            </button>
          </div>
        </div>
      </section>

      <aside className="lg:col-span-5 space-y-3">
        {showPeek || selected !== null ? (
          <div className="max-w-[360px] w-full">
            <ChessBoard
              fen={question.fen}
              orientation="white"
              boardTheme={prefs.boardTheme}
              pieceStyle={prefs.pieceStyle}
              showCoordinates={true}
              highContrast={prefs.highContrastBoard}
              interactive={false}
              onMove={() => {}}
            />
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[#D8B24C]/30 bg-[#0D1C16]/45 p-8 text-center space-y-2">
            <EyeOff size={24} className="mx-auto text-[#DFB247]/70" />
            <div className="text-sm font-semibold text-[#141518] dark:text-[#FAF5E8]">
              Board Hidden
            </div>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Picture the board in your head before choosing an answer. It reveals automatically after you guess.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
