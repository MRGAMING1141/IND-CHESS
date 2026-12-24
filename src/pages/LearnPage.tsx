import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { CheckCircle2, ChevronRight, RotateCcw, BookOpen, GraduationCap, Crown, Crosshair, Bookmark, EyeOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from '../components/ChessBoard';
import { OpeningTrainerPanel } from '../components/OpeningTrainerPanel';
import { EndgameTrainerPanel } from '../components/EndgameTrainerPanel';
import { CoordinateTrainerPanel } from '../components/CoordinateTrainerPanel';
import { MistakeNotebookPanel } from '../components/MistakeNotebookPanel';
import { BlindfoldTrainerPanel } from '../components/BlindfoldTrainerPanel';
import { loadCachedLessons } from '../lib/localStore';
import { getReelSpeedTiming } from '../chess/reelLogic';
import { chessSound } from '../chess/sound';
import type { ChessLesson } from '../chess/types';
import academyBanner from '../assets/images/academy_banner_1797851709767.jpg';

export function LearnPage() {
  const { prefs, completedLessons, completeLesson, notify, recordQuestEvent } = useApp();
  const lessons = useMemo(() => loadCachedLessons(), []);

  const nextRecommended = useMemo(
    () => lessons.find((l) => !completedLessons.includes(l.id)) ?? lessons[0],
    [lessons, completedLessons],
  );

  const [learnTab, setLearnTab] = useState<'lessons' | 'openings' | 'endgames' | 'coordinates' | 'notebook' | 'blindfold'>('lessons');
  const [selectedLesson, setSelectedLesson] = useState<ChessLesson>(() => nextRecommended);
  const [chess, setChess] = useState(() => new Chess(selectedLesson.fen));
  const [feedback, setFeedback] = useState<{ tone: 'idle' | 'success' | 'retry'; text: string }>({
    tone: 'idle',
    text: selectedLesson.prompt,
  });
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [reelMoveBadge, setReelMoveBadge] = useState<{
    square: string;
    badge: '!!' | '??';
    key: string;
  } | null>(null);
  const [reelTextPop, setReelTextPop] = useState<{ text: string; key: number } | null>(null);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const reelClearTimerRef = useRef<number | null>(null);

  function clearReelFeedbackTimers() {
    if (reelClearTimerRef.current) {
      window.clearTimeout(reelClearTimerRef.current);
      reelClearTimerRef.current = null;
    }
  }

  function scheduleReelFeedbackClear() {
    clearReelFeedbackTimers();
    const timing = getReelSpeedTiming(prefs.reelSpeed);
    reelClearTimerRef.current = window.setTimeout(() => {
      setReelMoveBadge(null);
      setReelTextPop(null);
    }, Math.max(timing.badgeMs, timing.textPopMs) + 250);
  }

  useEffect(() => {
    return () => clearReelFeedbackTimers();
  }, []);

  function openLesson(lesson: ChessLesson) {
    clearReelFeedbackTimers();
    setSelectedLesson(lesson);
    setChess(new Chess(lesson.fen));
    setLastMove(null);
    setReelMoveBadge(null);
    setReelTextPop(null);
    setFeedback({ tone: 'idle', text: lesson.prompt });
  }

  function handleMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (feedback.tone === 'success') return;
    const uci = from + to + (promotion ?? '');
    if (!selectedLesson.acceptedMoves.includes(uci)) {
      setReelMoveBadge({ square: to, badge: '??', key: `lesson-wrong-${Date.now()}` });
      setReelTextPop({ text: 'Try again ??', key: Date.now() });
      scheduleReelFeedbackClear();
      chessSound.playCapture();
      setFeedback({
        tone: 'retry',
        text: `Not quite. ${selectedLesson.prompt}`,
      });
      return;
    }

    const next = new Chess(chess.fen());
    const mv = next.move({ from, to, promotion });
    if (!mv) return;
    setChess(next);
    setLastMove({ from, to });
    setReelMoveBadge({ square: to, badge: '!!', key: `lesson-ok-${Date.now()}` });
    setReelTextPop({
      text: next.isCheckmate() ? 'CHECKMATE #' : mv.piece === 'n' ? 'Knight Sac!' : 'Clean!',
      key: Date.now(),
    });
    scheduleReelFeedbackClear();
    chessSound.playGameOver(true);
    completeLesson(selectedLesson.id);
    recordQuestEvent('lesson_completed');
    setFeedback({ tone: 'success', text: selectedLesson.successMessage });
    notify(`Completed lesson ${selectedLesson.number}: ${selectedLesson.title}`, 'success');
  }

  function nextLesson() {
    const idx = lessons.findIndex((l) => l.id === selectedLesson.id);
    openLesson(lessons[(idx + 1) % lessons.length]);
  }

  const progressPct = Math.round((completedLessons.length / lessons.length) * 100);

  return (
    <div className="space-y-6 ind-stagger">
      {/* Framed Heritage Academy Banner — crops cleanly to the right chess-desk scene so zero diptych seam shows */}
      <section className="ind-photo-banner rounded-2xl p-6 sm:p-7">
        {!bannerImgFailed && (
          <img
            src={academyBanner}
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setBannerImgFailed(true)}
            className="absolute inset-y-0 right-0 w-[60%] h-full object-cover object-[92%_50%] scale-105 ind-hero-photo pointer-events-none select-none [mask-image:linear-gradient(90deg,transparent_0%,rgba(0,0,0,0.45)_24%,black_52%)] [-webkit-mask-image:linear-gradient(90deg,transparent_0%,rgba(0,0,0,0.45)_24%,black_52%)]"
          />
        )}
        <div className="absolute inset-0 ind-academy-banner-scrim pointer-events-none" />

        <div className="relative z-10 flex flex-wrap items-end justify-between gap-5">
          <div className="space-y-2 max-w-xl">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#FAF5E8] leading-tight">
              Beginner Chess Academy
            </h1>
            <div className="ind-brass-rule w-28" aria-hidden="true" />
            <p className="text-xs sm:text-sm text-[#DFD8C1]/90">
              Interactive curriculum guided step-by-step from Lesson 01 (Basics) to Lesson 09 (Endgames).
            </p>
          </div>
          <div className="rounded-xl border border-[#E8C563]/28 bg-[#081611]/72 backdrop-blur-md px-4 py-3 text-right min-w-[180px]">
            <span className="font-mono-num text-xs font-semibold text-[#F2CF6C] block">
              {completedLessons.length} / {lessons.length} completed
            </span>
            <div className="w-40 h-2 rounded-full bg-white/10 mt-2 overflow-hidden">
              <div
                className="h-full rounded-full ind-progress-bar transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          data-testid="learn-tab-lessons"
          onClick={() => setLearnTab('lessons')}
          className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            learnTab === 'lessons'
              ? 'bg-[#DFB247] text-[#111610] shadow-xs'
              : 'ind-btn-glass text-[#52555E] dark:text-[#A9B8B0]'
          }`}
        >
          <GraduationCap size={14} />
          Lessons ({completedLessons.length}/{lessons.length})
        </button>
        <button
          type="button"
          data-testid="learn-tab-openings"
          onClick={() => setLearnTab('openings')}
          className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            learnTab === 'openings'
              ? 'bg-[#DFB247] text-[#111610] shadow-xs'
              : 'ind-btn-glass text-[#52555E] dark:text-[#A9B8B0]'
          }`}
        >
          <BookOpen size={14} />
          Opening Trainer
        </button>
        <button
          type="button"
          data-testid="learn-tab-endgames"
          onClick={() => setLearnTab('endgames')}
          className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            learnTab === 'endgames'
              ? 'bg-[#DFB247] text-[#111610] shadow-xs'
              : 'ind-btn-glass text-[#52555E] dark:text-[#A9B8B0]'
          }`}
        >
          <Crown size={14} />
          Endgame Drills
        </button>
        <button
          type="button"
          data-testid="learn-tab-coordinates"
          onClick={() => setLearnTab('coordinates')}
          className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            learnTab === 'coordinates'
              ? 'bg-[#DFB247] text-[#111610] shadow-xs'
              : 'ind-btn-glass text-[#52555E] dark:text-[#A9B8B0]'
          }`}
        >
          <Crosshair size={14} />
          Coordinate Vision
        </button>
        <button
          type="button"
          data-testid="learn-tab-notebook"
          onClick={() => setLearnTab('notebook')}
          className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            learnTab === 'notebook'
              ? 'bg-[#DFB247] text-[#111610] shadow-xs'
              : 'ind-btn-glass text-[#52555E] dark:text-[#A9B8B0]'
          }`}
        >
          <Bookmark size={14} />
          Mistake Notebook
        </button>
        <button
          type="button"
          data-testid="learn-tab-blindfold"
          onClick={() => setLearnTab('blindfold')}
          className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            learnTab === 'blindfold'
              ? 'bg-[#DFB247] text-[#111610] shadow-xs'
              : 'ind-btn-glass text-[#52555E] dark:text-[#A9B8B0]'
          }`}
        >
          <EyeOff size={14} />
          Blindfold Drill
        </button>
      </div>

      {learnTab === 'openings' ? (
        <OpeningTrainerPanel />
      ) : learnTab === 'endgames' ? (
        <EndgameTrainerPanel />
      ) : learnTab === 'coordinates' ? (
        <CoordinateTrainerPanel />
      ) : learnTab === 'notebook' ? (
        <MistakeNotebookPanel />
      ) : learnTab === 'blindfold' ? (
        <BlindfoldTrainerPanel />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Interactive Board & Guidance (Primary Focal Area) */}
        <section className="lg:col-span-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          <div className="-mx-2 sm:mx-0 md:col-span-7 max-w-[520px] w-full mx-auto md:mx-0">
            <ChessBoard
              fen={chess.fen()}
              orientation={selectedLesson.orientation}
              boardTheme={prefs.boardTheme}
              pieceStyle={prefs.pieceStyle}
              animationStyle={prefs.pieceAnimation}
              animationPack={prefs.animationPack}
              reelContext="lessons"
              reelMode={prefs.reelMode}
              reelSpeed={prefs.reelSpeed}
              reelMoveBadge={reelMoveBadge}
              reelTextPop={reelTextPop}
              expectedMoveUci={feedback.tone !== 'success' ? selectedLesson.acceptedMoves[0] : null}
              showHintArrows={prefs.showHintArrows}
              showCoordinates={prefs.showCoordinates}
              highContrast={prefs.highContrastBoard}
              interactive={feedback.tone !== 'success'}
              allowedColor={chess.turn()}
              lastMove={lastMove}
              onMove={handleMove}
            />
          </div>

          <div className="md:col-span-5 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card ind-spotlight p-5 space-y-4">
            <div className="text-xs font-mono-num text-[#9B7210] dark:text-[#F2CF6C] font-semibold">
              Lesson {selectedLesson.number} · {selectedLesson.category}
            </div>
            <h2 className="font-display text-2xl font-bold text-[#141518] dark:text-[#F6F1E4] leading-tight">
              {selectedLesson.title}
            </h2>
            <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] leading-relaxed">
              {selectedLesson.summary}
            </p>

            <ul className="space-y-2.5 pt-1 border-t border-[#E5E5E2] dark:border-[#1E2128]">
              {selectedLesson.keyPoints.map((pt, i) => (
                <li
                  key={i}
                  className="text-xs sm:text-[13px] text-[#272930] dark:text-[#D1D5DB] leading-relaxed flex gap-2.5 pt-2"
                >
                  <span className="font-mono-num text-[#9E7412] dark:text-[#DFB247] font-semibold shrink-0">
                    {i + 1}.
                  </span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>

            <div
              className={`p-3.5 rounded-xl text-xs leading-relaxed ${
                feedback.tone === 'success'
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                  : feedback.tone === 'retry'
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                    : 'bg-white dark:bg-[#0D1C16]/88 border border-[#E5E5E2] dark:border-[#D8B24C]/15'
              }`}
            >
              <div className="font-bold mb-0.5">
                {feedback.tone === 'success' ? 'Exercise complete' : 'Try it on the board'}
              </div>
              {feedback.text}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => openLesson(selectedLesson)}
                className="ind-btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <RotateCcw size={13} />
                Reset
              </button>
              <button
                type="button"
                onClick={nextLesson}
                className="ind-cta-brass inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Next lesson
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </section>

        {/* Frosted Glass Curriculum Index */}
        <aside className="lg:col-span-4 rounded-2xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 ind-glass-card ind-spotlight p-4 space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#60656E] dark:text-[#C8B98B] px-2 pt-1">
            Curriculum (01 → 09)
          </div>
          <div className="ind-brass-rule" aria-hidden="true" />
          <div className="divide-y divide-[#8E7742]/14">
            {lessons.map((lesson) => {
              const done = completedLessons.includes(lesson.id);
              const active = selectedLesson.id === lesson.id;
              const isNextUp = nextRecommended.id === lesson.id && !done;
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => openLesson(lesson)}
                  className={`w-full py-3 px-2.5 text-left flex items-center justify-between gap-2.5 rounded-xl ind-row-glide cursor-pointer ${
                    active
                      ? 'bg-[#E4B43B]/[0.14] text-[#141518] dark:text-[#FAF5E8] ring-1 ring-[#E4B43B]/42'
                      : 'hover:bg-[#E4B43B]/[0.07]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono-num text-[#52555E] dark:text-[#A9B5AE] flex items-center gap-1.5">
                      <span>
                        {lesson.number} · {lesson.category}
                      </span>
                      {isNextUp && (
                        <span className="font-sans font-semibold text-[#9B7210] dark:text-[#F2CF6C]">
                          · Next up
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-semibold truncate">{lesson.title}</div>
                  </div>
                  {done ? (
                    <CheckCircle2 size={16} className="text-[#176849] dark:text-[#4EC290] shrink-0" />
                  ) : (
                    <ChevronRight size={15} className="text-[#8E93A0] ind-row-arrow shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </aside>
      </div>
      )}
    </div>
  );
}
