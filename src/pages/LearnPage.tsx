import { useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { BookOpen, CheckCircle2, ChevronRight, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from '../components/ChessBoard';
import { CHESS_LESSONS } from '../chess/lessons';
import { chessSound } from '../chess/sound';
import type { ChessLesson } from '../chess/types';

export function LearnPage() {
  const { prefs, completedLessons, completeLesson, notify } = useApp();
  const [selectedLesson, setSelectedLesson] = useState<ChessLesson>(CHESS_LESSONS[0]);
  const [chess, setChess] = useState(() => new Chess(CHESS_LESSONS[0].fen));
  const [feedback, setFeedback] = useState<{ tone: 'idle' | 'success' | 'retry'; text: string }>({
    tone: 'idle',
    text: CHESS_LESSONS[0].prompt,
  });
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  function openLesson(lesson: ChessLesson) {
    setSelectedLesson(lesson);
    setChess(new Chess(lesson.fen));
    setLastMove(null);
    setFeedback({ tone: 'idle', text: lesson.prompt });
  }

  function handleMove(from: Square, to: Square, promotion?: PieceSymbol) {
    const uci = from + to + (promotion ?? '');
    if (!selectedLesson.acceptedMoves.includes(uci)) {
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
    chessSound.playGameOver(true);
    completeLesson(selectedLesson.id);
    setFeedback({ tone: 'success', text: selectedLesson.successMessage });
    notify(`Completed lesson ${selectedLesson.number}: ${selectedLesson.title}`, 'success');
  }

  function nextLesson() {
    const idx = CHESS_LESSONS.findIndex((l) => l.id === selectedLesson.id);
    openLesson(CHESS_LESSONS[(idx + 1) % CHESS_LESSONS.length]);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#141D18] dark:text-[#F2F4EE]">
            Chess Academy
          </h1>
          <p className="text-sm text-[#55635B] dark:text-[#9AA89F] mt-1">
            Structured fundamentals, opening principles, tactical motifs, checkmates, and endgames with interactive exercises.
          </p>
        </div>
        <span className="font-mono-num text-xs text-[#55635B] dark:text-[#9AA89F]">
          {completedLessons.length} of {CHESS_LESSONS.length} lessons completed
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Curriculum List */}
        <aside className="lg:col-span-4 rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-3 space-y-1">
          {CHESS_LESSONS.map((lesson) => {
            const done = completedLessons.includes(lesson.id);
            const active = selectedLesson.id === lesson.id;
            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => openLesson(lesson)}
                className={`w-full p-3 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                  active
                    ? 'bg-[#EFF5EE] dark:bg-[#202F24] text-[#141D18] dark:text-[#F2F4EE]'
                    : 'hover:bg-[#F7F8F5] dark:hover:bg-[#1A241F]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-mono-num text-[#55635B] dark:text-[#9AA89F]">
                    {lesson.number} · {lesson.category}
                  </div>
                  <div className="text-sm font-semibold truncate">{lesson.title}</div>
                </div>
                {done ? (
                  <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                ) : (
                  <ChevronRight size={15} className="text-[#8E9B91] shrink-0" />
                )}
              </button>
            );
          })}
        </aside>

        {/* Active Lesson & Interactive Board */}
        <section className="lg:col-span-8 rounded-2xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-5 sm:p-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-6 space-y-4">
              <div className="flex items-center gap-2 text-xs text-[#1F5E3B] dark:text-[#B8E08A] font-medium">
                <BookOpen size={14} />
                <span>Lesson {selectedLesson.number} · {selectedLesson.category}</span>
              </div>
              <h2 className="font-display text-2xl font-semibold text-[#141D18] dark:text-[#F2F4EE]">
                {selectedLesson.title}
              </h2>
              <p className="text-sm text-[#55635B] dark:text-[#9AA89F] leading-relaxed">
                {selectedLesson.summary}
              </p>

              <ul className="space-y-2.5 pt-2">
                {selectedLesson.keyPoints.map((pt, i) => (
                  <li key={i} className="text-xs sm:text-sm text-[#2A3730] dark:text-[#CFD9CF] leading-relaxed flex gap-2">
                    <span className="font-mono-num text-[#1F5E3B] dark:text-[#B8E08A] font-semibold">
                      {i + 1}.
                    </span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>

              <div
                className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                  feedback.tone === 'success'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : feedback.tone === 'retry'
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-[#DCE3DA] dark:border-[#2A3730] bg-[#F7F8F5] dark:bg-[#1A241F]'
                }`}
              >
                <div className="font-semibold mb-0.5">
                  {feedback.tone === 'success' ? 'Exercise complete' : 'Interactive drill'}
                </div>
                {feedback.text}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openLesson(selectedLesson)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold"
                >
                  <RotateCcw size={14} />
                  Reset board
                </button>
                <button
                  type="button"
                  onClick={nextLesson}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold"
                >
                  Next lesson
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>

            <div className="md:col-span-6">
              <ChessBoard
                fen={chess.fen()}
                orientation={selectedLesson.orientation}
                boardTheme={prefs.boardTheme}
                showCoordinates={prefs.showCoordinates}
                interactive={feedback.tone !== 'success'}
                allowedColor={chess.turn()}
                lastMove={lastMove}
                onMove={handleMove}
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
