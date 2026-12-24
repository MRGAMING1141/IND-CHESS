import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkPlus,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Cpu,
  Download,
  FileDown,
  Flag,
  FlipVertical2,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Target,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from '../components/ChessBoard';
import { EvalBar } from '../components/EvalBar';
import { EvalGraph } from '../components/EvalGraph';
import { MatchOverviewCard } from '../components/MatchOverviewCard';
import { CapturedMaterialStrip } from '../components/CapturedMaterialStrip';
import { engineClient } from '../chess/engineClient';
import type { MultiPvLine } from '../chess/engine';
import { summarizeMoveQualities } from '../chess/analysisShare';
import { buildAnnotatedPgn, downloadPgnFile } from '../chess/annotatedPgn';
import {
  addAnalyzedMistakesToNotebook,
  loadMistakeNotebook,
  recordNotebookAttempt,
  saveMistakeNotebook,
} from '../chess/mistakeNotebook';
import {
  buildMoveSheetRows,
  describeCoachMove,
  findNextKeyMomentPly,
  formatEvalLabel,
} from '../chess/evalGraph';
import {
  findFirstBlunderIndex,
  getCriticalReviewMoves,
  getNextCriticalMoveIndex,
} from '../chess/blunderReview';
import { classifyReelMoveEvent } from '../chess/reelLogic';
import { computeCapturedMaterial } from '../chess/material';
import { detectOpeningFromMoves, formatOpeningLabel } from '../chess/openings';
import { MatchShareCardButton } from '../components/MatchShareCardButton';
import { chessSound } from '../chess/sound';
import { validatePgnInput } from '../chess/validation';
import type { AnalysisReportSummary, MoveClassification } from '../chess/types';

const CLASS_STYLE: Record<
  MoveClassification,
  { label: string; color: string; cellTint: string; mark: string }
> = {
  brilliant: {
    label: 'Brilliant',
    color: 'text-cyan-500 dark:text-cyan-400',
    cellTint: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-300',
    mark: '!!',
  },
  best: {
    label: 'Best',
    color: 'text-emerald-600 dark:text-emerald-400',
    cellTint: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    mark: '★',
  },
  excellent: {
    label: 'Excellent',
    color: 'text-[#668443] dark:text-[#8FB565]',
    cellTint: '',
    mark: '!',
  },
  tricky: {
    label: 'Tricky',
    color: 'text-[#8F6A00] dark:text-[#DFB247]',
    cellTint: '',
    mark: '!?',
  },
  good: {
    label: 'Good',
    color: 'text-[#52555E] dark:text-[#9CA3AF]',
    cellTint: '',
    mark: '',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    color: 'text-amber-600 dark:text-amber-400',
    cellTint: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    mark: '?!',
  },
  mistake: {
    label: 'Mistake',
    color: 'text-orange-600 dark:text-orange-400',
    cellTint: 'bg-orange-500/12 text-orange-700 dark:text-orange-300',
    mark: '?',
  },
  blunder: {
    label: 'Blunder',
    color: 'text-rose-600 dark:text-rose-400',
    cellTint: 'bg-rose-500/14 text-rose-700 dark:text-rose-300',
    mark: '??',
  },
};

function extractFenHeader(pgn: string): string | null {
  const m = pgn.match(/\[FEN\s+"([^"]+)"\]/i);
  return m?.[1]?.trim() || null;
}

export function AnalysisPage() {
  const { analysisPgn, setAnalysisPgn, prefs, notify, setPage, profile, recordQuestEvent } =
    useApp();
  const [pgnDraft, setPgnDraft] = useState(analysisPgn);
  const [loadedPgn, setLoadedPgn] = useState(analysisPgn);
  const [plyIndex, setPlyIndex] = useState(0);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [exploreFen, setExploreFen] = useState<string | null>(null);
  const [exploreLastMove, setExploreLastMove] = useState<{ from: string; to: string } | null>(null);
  const [exploreHistory, setExploreHistory] = useState<string[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisDepth, setAnalysisDepth] = useState<3 | 4>(3);
  const [report, setReport] = useState<AnalysisReportSummary | null>(null);
  const [pgnError, setPgnError] = useState<string | null>(null);
  const [topLines, setTopLines] = useState<MultiPvLine[]>([]);
  const [loadingLines, setLoadingLines] = useState(false);
  const [liveExploreEvalCp, setLiveExploreEvalCp] = useState<number | null>(null);
  const [quizActive, setQuizActive] = useState(false);
  const [quizQueue, setQuizQueue] = useState<number[]>([]);
  const [quizCursor, setQuizCursor] = useState(0);
  const [quizFeedback, setQuizFeedback] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [quizSolvedCount, setQuizSolvedCount] = useState(0);
  const autoAnalyzedRef = useRef<string | null>(null);
  const moveListRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  const analysisReqIdRef = useRef(0);
  const linesReqIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      analysisReqIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (analysisPgn && analysisPgn !== loadedPgn) {
      setPgnDraft(analysisPgn);
      setLoadedPgn(analysisPgn);
      setReport(null);
      setPlyIndex(0);
      setExploreFen(null);
      setExploreLastMove(null);
      setExploreHistory([]);
      setIsAutoPlaying(false);
    }
  }, [analysisPgn, loadedPgn]);

  const positions = useMemo(() => {
    const headerFen = extractFenHeader(loadedPgn);
    const fallbackFen = (() => {
      if (headerFen) {
        try {
          return new Chess(headerFen).fen();
        } catch {
          return headerFen;
        }
      }
      return new Chess().fen();
    })();
    try {
      const parser = new Chess();
      parser.loadPgn(loadedPgn, { strict: false });
      const verbose = parser.history({ verbose: true });
      const initialFen =
        parser.header().FEN || headerFen || (verbose[0] ? verbose[0].before : fallbackFen);
      const list: { fen: string; san: string; from?: string; to?: string }[] = [
        { fen: initialFen, san: 'Start' },
      ];
      for (const mv of verbose) {
        list.push({
          fen: mv.after || initialFen,
          san: mv.san,
          from: mv.from,
          to: mv.to,
        });
      }
      return list;
    } catch {
      return [{ fen: fallbackFen, san: 'Start' }];
    }
  }, [loadedPgn]);

  const gameMeta = useMemo(() => {
    try {
      const g = new Chess();
      g.loadPgn(loadedPgn, { strict: false });
      const headers = g.header();
      const result =
        headers.Result ||
        (g.isCheckmate()
          ? g.turn() === 'w'
            ? '0-1'
            : '1-0'
          : g.isDraw()
            ? '1/2-1/2'
            : '*');
      return {
        whiteName: headers.White && headers.White !== '?' ? headers.White : 'White',
        blackName: headers.Black && headers.Black !== '?' ? headers.Black : 'Black',
        result,
        timeControl:
          headers.TimeControl && headers.TimeControl !== '?' ? headers.TimeControl : undefined,
      };
    } catch {
      return { whiteName: 'White', blackName: 'Black', result: '*', timeControl: undefined };
    }
  }, [loadedPgn]);

  const safePly = Math.min(plyIndex, positions.length - 1);
  const currentPos = positions[safePly] ?? positions[0];
  const activeFen = exploreFen ?? currentPos.fen;
  const activeLastMove = exploreFen
    ? exploreLastMove
    : currentPos.from && currentPos.to
      ? { from: currentPos.from, to: currentPos.to }
      : null;
  const currentAnalysis = exploreFen ? null : report?.moves[safePly - 1] ?? null;

  const isExploring = exploreFen !== null;

  const capturedMaterial = useMemo(() => computeCapturedMaterial(activeFen), [activeFen]);
  const openingMatch = useMemo(
    () => detectOpeningFromMoves(positions.slice(1, Math.max(1, safePly + 1)).map((p) => p.san)),
    [positions, safePly],
  );
  const moveRows = useMemo(
    () => buildMoveSheetRows(positions, report?.moves ?? null),
    [positions, report],
  );
  const coachVerdict = useMemo(
    () => (currentAnalysis ? describeCoachMove(currentAnalysis) : null),
    [currentAnalysis],
  );

  // Stop auto-play if exploring or at end of game
  useEffect(() => {
    if (!isAutoPlaying) return;
    if (isExploring || safePly >= positions.length - 1) {
      setIsAutoPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const next = Math.min(positions.length - 1, safePly + 1);
      const nextSan = positions[next]?.san ?? '';
      if (nextSan.includes('#')) chessSound.playCheck();
      else if (nextSan.includes('+')) chessSound.playCheck();
      else if (nextSan.includes('x')) chessSound.playCapture();
      else if (nextSan.includes('O-O')) chessSound.playCastle();
      else chessSound.playMove();
      setPlyIndex(next);
    }, 820);
    return () => window.clearTimeout(timer);
  }, [isAutoPlaying, isExploring, safePly, positions]);

  // Keep active move visible inside the move sheet without scrolling the whole page
  useEffect(() => {
    const container = moveListRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[data-active-ply="true"]');
    if (!activeEl) return;
    const cRect = container.getBoundingClientRect();
    const elRect = activeEl.getBoundingClientRect();
    if (elRect.top < cRect.top) {
      container.scrollTop -= cRect.top - elRect.top + 8;
    } else if (elRect.bottom > cRect.bottom) {
      container.scrollTop += elRect.bottom - cRect.bottom + 8;
    }
  }, [safePly]);

  // Keyboard shortcuts matching Chess.com Analysis
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setExploreFen(null);
        setExploreHistory([]);
        setPlyIndex((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setExploreFen(null);
        setExploreHistory([]);
        setPlyIndex((p) => Math.min(positions.length - 1, p + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setExploreFen(null);
        setExploreHistory([]);
        setPlyIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setExploreFen(null);
        setExploreHistory([]);
        setPlyIndex(positions.length - 1);
      } else if (e.key === ' ') {
        e.preventDefault();
        if (isExploring) return;
        setIsAutoPlaying((playing) => {
          if (!playing && safePly >= positions.length - 1) {
            setPlyIndex(0);
          }
          return !playing;
        });
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [positions.length, safePly, isExploring]);

  // Live Multi-PV top 3 candidate lines + live eval bar during exploration
  useEffect(() => {
    if (quizActive) return;
    if (!activeFen) return;
    const reqId = ++linesReqIdRef.current;
    const timer = window.setTimeout(() => {
      if (!mountedRef.current || linesReqIdRef.current !== reqId) return;
      setLoadingLines(true);
      void engineClient
        .getTopLines(activeFen, 3, 2, 1500)
        .then((lines) => {
          if (!mountedRef.current || linesReqIdRef.current !== reqId) return;
          setTopLines(lines);
          if (isExploring && lines.length > 0) {
            setLiveExploreEvalCp(lines[0].evalCpWhite);
          }
        })
        .catch(() => {
          if (!mountedRef.current || linesReqIdRef.current !== reqId) return;
          setTopLines([]);
        })
        .finally(() => {
          if (mountedRef.current && linesReqIdRef.current === reqId) {
            setLoadingLines(false);
          }
        });
    }, isExploring ? 200 : 280);
    return () => window.clearTimeout(timer);
  }, [activeFen, isExploring, quizActive]);

  const activeQuizMove =
    quizActive && report && quizQueue[quizCursor] !== undefined
      ? report.moves[quizQueue[quizCursor]] ?? null
      : null;

  function startBlunderQuiz() {
    if (!report) return;
    const indices = report.moves
      .map((m, idx) => ({ idx, cls: m.classification, hasAlt: Boolean(m.bestMoveUci && m.bestMoveUci !== m.uci) }))
      .filter((x) => (x.cls === 'blunder' || x.cls === 'mistake') && x.hasAlt)
      .map((x) => x.idx);
    if (indices.length === 0) {
      notify('No mistakes or blunders to quiz in this game!', 'success');
      return;
    }
    setIsAutoPlaying(false);
    setExploreFen(null);
    setExploreHistory([]);
    setQuizQueue(indices);
    setQuizCursor(0);
    setQuizSolvedCount(0);
    setQuizFeedback('idle');
    setQuizActive(true);
    const firstMove = report.moves[indices[0]];
    if (firstMove) {
      setOrientation(firstMove.color === 'w' ? 'white' : 'black');
    }
  }

  function exitBlunderQuiz() {
    setQuizActive(false);
    setQuizFeedback('idle');
  }

  function advanceBlunderQuiz() {
    if (!report) return;
    const nextIdx = quizCursor + 1;
    if (nextIdx >= quizQueue.length) {
      notify(`Blunder quiz complete! Solved ${quizSolvedCount}/${quizQueue.length}.`, 'success');
      setQuizActive(false);
      setQuizFeedback('idle');
      return;
    }
    setQuizCursor(nextIdx);
    setQuizFeedback('idle');
    const nextMv = report.moves[quizQueue[nextIdx]];
    if (nextMv) {
      setOrientation(nextMv.color === 'w' ? 'white' : 'black');
    }
  }

  function handleSaveMistakesToNotebook() {
    if (!report) return;
    const existing = loadMistakeNotebook();
    const { next, addedCount } = addAnalyzedMistakesToNotebook(
      existing,
      report.moves,
      `${gameMeta.whiteName} vs ${gameMeta.blackName}`,
    );
    saveMistakeNotebook(next);
    if (addedCount > 0) {
      notify(`Saved ${addedCount} mistake${addedCount === 1 ? '' : 's'} to your Learn Notebook.`, 'success');
    } else {
      notify('All mistakes from this review are already in your notebook.', 'info');
    }
  }

  function handleDownloadAnnotatedPgn() {
    if (!report) return;
    const annotated = buildAnnotatedPgn(loadedPgn, report.moves, {
      whiteName: gameMeta.whiteName,
      blackName: gameMeta.blackName,
      result: gameMeta.result,
      whiteAccuracy: report.whiteAccuracy,
      blackAccuracy: report.blackAccuracy,
    });
    const ok = downloadPgnFile(annotated, `indchess-${gameMeta.whiteName}-vs-${gameMeta.blackName}.pgn`.replace(/\s+/g, '-').toLowerCase());
    if (ok) {
      notify('Downloaded annotated PGN with NAG marks & eval comments.', 'success');
    } else {
      void navigator.clipboard?.writeText(annotated);
      notify('Annotated PGN copied to clipboard.', 'success');
    }
  }

  function selectPly(nextPly: number) {
    setIsAutoPlaying(false);
    setExploreFen(null);
    setExploreLastMove(null);
    setExploreHistory([]);
    setLiveExploreEvalCp(null);
    setQuizActive(false);
    setPlyIndex(Math.max(0, Math.min(positions.length - 1, nextPly)));
  }

  function handleExploreMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (quizActive && activeQuizMove) {
      const playedUci = (from + to + (promotion ?? '')).toLowerCase();
      const targetUci = activeQuizMove.bestMoveUci.toLowerCase();
      if (playedUci === targetUci || (targetUci.length === 4 && playedUci.startsWith(targetUci))) {
        chessSound.playGameOver(true);
        setQuizFeedback('correct');
        setQuizSolvedCount((s) => s + 1);
        const nb = loadMistakeNotebook();
        const keyId = `${activeQuizMove.fenBefore.split(' ').slice(0, 4).join(' ')}::${activeQuizMove.uci.toLowerCase()}`;
        saveMistakeNotebook(recordNotebookAttempt(nb, keyId, true));
      } else {
        chessSound.playCapture();
        setQuizFeedback('wrong');
      }
      return;
    }
    try {
      const g = new Chess(activeFen);
      const mv = g.move({ from, to, promotion: promotion ?? 'q' });
      if (!mv) return;
      setIsAutoPlaying(false);
      setExploreFen(g.fen());
      setExploreLastMove({ from: mv.from, to: mv.to });
      setExploreHistory((h) => [...h, mv.san]);
      if (mv.captured) chessSound.playCapture();
      else if (mv.san.includes('O-O')) chessSound.playCastle();
      else if (mv.san.includes('+')) chessSound.playCheck();
      else chessSound.playMove();
    } catch {
      // Ignore invalid sandbox moves
    }
  }

  function handleResetExplore() {
    setExploreFen(null);
    setExploreLastMove(null);
    setExploreHistory([]);
    setLiveExploreEvalCp(null);
  }

  function handleJumpKeyMoment(direction: 'next' | 'prev', filter: 'errors' | 'all' = 'errors') {
    if (!report?.moves.length) return;
    const nextPly = findNextKeyMomentPly(report.moves, safePly, direction, filter);
    if (nextPly !== null) {
      selectPly(nextPly);
    } else {
      notify('No key moments of that type found in this game.', 'info');
    }
  }

  function handleImportPgn(e: React.FormEvent) {
    e.preventDefault();
    const check = validatePgnInput(pgnDraft);
    if (!check.valid) {
      setPgnError(check.error || 'Invalid PGN');
      return;
    }
    setPgnError(null);
    setLoadedPgn(pgnDraft.trim());
    setAnalysisPgn(pgnDraft.trim());
    setReport(null);
    setPlyIndex(0);
    setExploreFen(null);
    setExploreHistory([]);
    setIsAutoPlaying(false);
    notify(`Loaded ${check.moves.length} half-moves for review.`, 'success');
  }

  async function handleRunEngineAnalysis(silent = false, overrideDepth?: 3 | 4) {
    const check = validatePgnInput(loadedPgn);
    if (!check.valid) {
      if (!silent) setPgnError(check.error || 'Load a valid PGN first.');
      return;
    }
    const targetDepth = overrideDepth ?? analysisDepth;
    const reqId = ++analysisReqIdRef.current;
    const targetPgn = loadedPgn;
    setAnalyzing(true);
    setPgnError(null);
    try {
      const res = await engineClient.analyzePgn(targetPgn, targetDepth);
      if (!mountedRef.current || analysisReqIdRef.current !== reqId) return;
      const counts = summarizeMoveQualities(res.moves);
      const fullSummary: AnalysisReportSummary = {
        moves: res.moves,
        whiteAccuracy: res.whiteAccuracy,
        blackAccuracy: res.blackAccuracy,
        countsWhite: res.countsWhite ?? counts.countsWhite,
        countsBlack: res.countsBlack ?? counts.countsBlack,
        countsTotal: res.countsTotal ?? counts.countsTotal,
        bestMoment: res.bestMoment ?? null,
        biggestBlunder: res.biggestBlunder ?? null,
        analysisMs: res.analysisMs,
      };
      setReport(fullSummary);
      const shouldJumpBlunder = (() => {
        try {
          if (sessionStorage.getItem('indchess_auto_jump_blunder') === '1') {
            sessionStorage.removeItem('indchess_auto_jump_blunder');
            return true;
          }
          return false;
        } catch {
          return false;
        }
      })();
      if (shouldJumpBlunder) {
        const firstBlunderIdx = findFirstBlunderIndex(
          res.moves.map((m, idx) => ({ plyIndex: idx, quality: m.classification })),
        );
        if (firstBlunderIdx !== null) {
          setPlyIndex(Math.min(res.moves.length, firstBlunderIdx + 1));
          notify(
            `Jumped to key mistake at move ${Math.floor(firstBlunderIdx / 2) + 1}`,
            'info',
          );
        } else {
          setPlyIndex(res.moves.length);
          notify('Clean game! No blunders or mistakes detected.', 'success');
        }
      } else if (!silent) {
        setPlyIndex(res.moves.length);
        recordQuestEvent('analysis_run');
        notify(
          `Analysis complete in ${res.analysisMs ?? 200}ms · W ${res.whiteAccuracy}% / B ${res.blackAccuracy}%`,
          'success',
        );
      }
    } catch (err) {
      if (!mountedRef.current || analysisReqIdRef.current !== reqId) return;
      if (!silent) {
        const raw = err instanceof Error ? err.message : 'Engine analysis failed.';
        const cleanMsg =
          raw.includes('Invalid move') || raw.includes('{')
            ? 'Analysis is only available for standard-king boards.'
            : raw;
        notify(cleanMsg, 'info');
      }
    } finally {
      if (mountedRef.current && analysisReqIdRef.current === reqId) {
        setAnalyzing(false);
      }
    }
  }

  useEffect(() => {
    if (!loadedPgn || autoAnalyzedRef.current === loadedPgn) return;
    const check = validatePgnInput(loadedPgn);
    if (!check.valid || check.moves.length === 0) return;
    autoAnalyzedRef.current = loadedPgn;
    void handleRunEngineAnalysis(true);
  }, [loadedPgn]);

  function handleExportPgn() {
    void navigator.clipboard?.writeText(loadedPgn);
    notify('PGN copied to clipboard.', 'success');
  }

  function handleCopyFen() {
    void navigator.clipboard?.writeText(activeFen);
    notify('Current position FEN copied.', 'success');
  }

  const topPlayer = orientation === 'white'
    ? { name: gameMeta.blackName, captured: capturedMaterial.blackCaptured, lead: capturedMaterial.blackLead, color: 'w' as const, testId: 'analysis-black-material' }
    : { name: gameMeta.whiteName, captured: capturedMaterial.whiteCaptured, lead: capturedMaterial.whiteLead, color: 'b' as const, testId: 'analysis-white-material' };
  const bottomPlayer = orientation === 'white'
    ? { name: gameMeta.whiteName, captured: capturedMaterial.whiteCaptured, lead: capturedMaterial.whiteLead, color: 'b' as const, testId: 'analysis-white-material' }
    : { name: gameMeta.blackName, captured: capturedMaterial.blackCaptured, lead: capturedMaterial.blackLead, color: 'w' as const, testId: 'analysis-black-material' };

  const boardFen = activeQuizMove ? activeQuizMove.fenBefore : activeFen;
  const currentEvalCp =
    isExploring && liveExploreEvalCp !== null
      ? liveExploreEvalCp
      : activeQuizMove
        ? activeQuizMove.evalBeforeCp
        : currentAnalysis
          ? currentAnalysis.evalAfterCp
          : report?.moves[safePly - 1]?.evalAfterCp ?? 0;

  const moveBtnClass =
    'px-2 py-1.5 rounded-md font-mono-num text-xs text-left truncate transition-colors flex items-center justify-between gap-1';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#141518] dark:text-[#F4F5F7]">
            Game Review
          </h1>
          <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] mt-1">
            Review every swing with the advantage graph, coach feedback, and a live what-if board.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPage('Play')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#1F3F32] bg-white dark:bg-[#0D1C16] text-xs font-semibold hover:border-[#DFB247]"
          >
            <ArrowLeft size={14} />
            Play
          </button>
          <button
            type="button"
            onClick={handleCopyFen}
            className="ind-btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
          >
            <Copy size={13} />
            Copy FEN
          </button>
          <button
            type="button"
            onClick={handleExportPgn}
            className="ind-btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
          >
            <Download size={13} />
            Copy PGN
          </button>
          <div
            role="group"
            aria-label="Analysis depth"
            className="inline-flex items-center rounded-xl border border-[#E5E5E2] dark:border-[#1F3F32] bg-[#F5F5F3] dark:bg-[#0D1C16] p-0.5 text-[11px] font-semibold"
          >
            {([3, 4] as const).map((d) => {
              const active = analysisDepth === d;
              return (
                <button
                  key={d}
                  type="button"
                  data-testid={d === 3 ? 'analysis-depth-standard' : 'analysis-depth-deep'}
                  disabled={analyzing}
                  onClick={() => {
                    if (analysisDepth === d) return;
                    setAnalysisDepth(d);
                    if (report) void handleRunEngineAnalysis(false, d);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                    active
                      ? 'bg-white dark:bg-[#193529] text-[#141518] dark:text-[#DFB247] shadow-sm'
                      : 'text-[#52555E] dark:text-[#9CA3AF] hover:text-[#141518] dark:hover:text-[#F4F5F7]'
                  }`}
                >
                  {d === 3 ? 'Standard' : 'Deep'}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            data-testid="run-engine-analysis-btn"
            onClick={() => void handleRunEngineAnalysis()}
            disabled={analyzing}
            className="ind-cta-brass inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {analyzing ? <Loader2 size={14} className="animate-spin" /> : <Cpu size={14} />}
            {analyzing
              ? analysisDepth === 4
                ? 'Deep Analyzing...'
                : 'Analyzing...'
              : 'Run Review'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Board + EvalBar + Player Bars + Replay Controls */}
        <div className="lg:col-span-7 max-w-[640px] w-full mx-auto lg:mx-0 space-y-2.5">
          {/* Top Player Bar + Opening */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 min-h-[24px]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-[#141518] dark:text-[#F4F5F7] truncate">
                {topPlayer.name}
              </span>
              <CapturedMaterialStrip
                testId={topPlayer.testId}
                captured={topPlayer.captured}
                advantage={topPlayer.lead}
                capturedColor={topPlayer.color}
              />
            </div>
            {openingMatch && (
              <div
                data-testid="analysis-opening-badge"
                className="flex items-center gap-1.5 text-[11px] text-[#52555E] dark:text-[#9CA3AF] truncate max-w-full"
              >
                <span className="font-mono-num font-bold text-[#9E7412] dark:text-[#DFB247]">
                  {openingMatch.eco}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate font-medium">{formatOpeningLabel(openingMatch)}</span>
              </div>
            )}
          </div>

          <div className="flex items-stretch gap-2.5">
            <EvalBar evalCpWhite={currentEvalCp} orientation={orientation} />
            <div className="flex-1 min-w-0">
              {(() => {
                const meme = currentAnalysis
                  ? classifyReelMoveEvent({
                      san: currentAnalysis.san,
                      classification: currentAnalysis.classification,
                      isCheck: currentAnalysis.san.includes('+'),
                      isCheckmate: currentAnalysis.san.includes('#'),
                    })
                  : null;
                return (
                  <ChessBoard
                    fen={boardFen}
                    orientation={orientation}
                    boardTheme={prefs.boardTheme}
                    pieceStyle={prefs.pieceStyle}
                    animationStyle={prefs.pieceAnimation}
                    animationPack={prefs.animationPack}
                    reelContext="analysis"
                    reelMode={prefs.reelMode}
                    reelSpeed={prefs.reelSpeed}
                    reelMoveBadge={
                      !quizActive && currentAnalysis && activeLastMove?.to && meme?.badge
                        ? {
                            square: activeLastMove.to,
                            badge: meme.badge,
                            key: `ana-${safePly}-${meme.badge}`,
                          }
                        : null
                    }
                    reelTextPop={
                      !quizActive && meme?.text ? { text: meme.text, key: `ana-txt-${safePly}` } : null
                    }
                    showCoordinates={prefs.showCoordinates}
                    highContrast={prefs.highContrastBoard}
                    interactive={true}
                    allowedColor={activeQuizMove ? activeQuizMove.color : 'both'}
                    lastMove={activeQuizMove ? null : activeLastMove}
                    hintMove={
                      activeQuizMove
                        ? quizFeedback === 'wrong' || quizFeedback === 'correct'
                          ? {
                              from: activeQuizMove.bestMoveUci.slice(0, 2),
                              to: activeQuizMove.bestMoveUci.slice(2, 4),
                            }
                          : null
                        : !isExploring &&
                            currentAnalysis &&
                            currentAnalysis.classification !== 'best' &&
                            currentAnalysis.classification !== 'brilliant' &&
                            currentAnalysis.bestMoveUci &&
                            currentAnalysis.bestMoveUci !== currentAnalysis.uci
                          ? {
                              from: currentAnalysis.bestMoveUci.slice(0, 2),
                              to: currentAnalysis.bestMoveUci.slice(2, 4),
                            }
                          : null
                    }
                    onMove={handleExploreMove}
                  />
                );
              })()}
            </div>
          </div>

          {/* Bottom Player Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 min-h-[20px]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-[#141518] dark:text-[#F4F5F7] truncate">
                {bottomPlayer.name}
              </span>
              <CapturedMaterialStrip
                testId={bottomPlayer.testId}
                captured={bottomPlayer.captured}
                advantage={bottomPlayer.lead}
                capturedColor={bottomPlayer.color}
              />
            </div>
            <span className="text-[11px] text-[#6B7280] hidden sm:inline">
              Right-click squares to highlight · Drag pieces to explore
            </span>
          </div>

          {/* Sandbox Explore Banner */}
          {isExploring && (
            <div
              data-testid="analysis-explore-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Compass size={15} className="text-amber-500 shrink-0" />
                <span className="font-semibold text-[#141518] dark:text-[#F4F5F7]">
                  Exploring variation
                </span>
                <span className="font-mono-num text-[#52555E] dark:text-[#D1D5DB] truncate">
                  {exploreHistory.join(' ')}
                </span>
              </div>
              <button
                type="button"
                onClick={handleResetExplore}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#DFB247] text-[#111610] font-bold hover:bg-[#E9C974]"
              >
                <RotateCcw size={12} />
                Back to game
              </button>
            </div>
          )}

          {/* Replay Navigation Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E5E2] dark:border-[#1B382C] bg-white dark:bg-[#0D1C16] px-2.5 py-2">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                aria-label="First move"
                title="First move (Home)"
                onClick={() => selectPly(0)}
                disabled={safePly === 0 && !isExploring}
                className="p-2 rounded-lg hover:bg-[#F5F5F3] dark:hover:bg-[#1E2922] disabled:opacity-35"
              >
                <ChevronFirst size={17} />
              </button>
              <button
                type="button"
                aria-label="Previous move"
                title="Previous move (←)"
                onClick={() => selectPly(safePly - 1)}
                disabled={safePly === 0 && !isExploring}
                className="p-2 rounded-lg hover:bg-[#F5F5F3] dark:hover:bg-[#1E2922] disabled:opacity-35"
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                data-testid="analysis-autoplay-btn"
                aria-label={isAutoPlaying ? 'Pause replay' : 'Auto-play replay'}
                title={isAutoPlaying ? 'Pause (Space)' : 'Auto-play (Space)'}
                onClick={() => {
                  if (isExploring) handleResetExplore();
                  setIsAutoPlaying((playing) => {
                    if (!playing && safePly >= positions.length - 1) setPlyIndex(0);
                    return !playing;
                  });
                }}
                disabled={positions.length <= 1}
                className="p-2 rounded-lg bg-[#DFB247]/15 text-[#9E7412] dark:text-[#DFB247] hover:bg-[#DFB247]/25 disabled:opacity-35"
              >
                {isAutoPlaying ? <Pause size={17} /> : <Play size={17} />}
              </button>
              <button
                type="button"
                aria-label="Next move"
                title="Next move (→)"
                onClick={() => selectPly(safePly + 1)}
                disabled={safePly >= positions.length - 1 && !isExploring}
                className="p-2 rounded-lg hover:bg-[#F5F5F3] dark:hover:bg-[#1E2922] disabled:opacity-35"
              >
                <ChevronRight size={17} />
              </button>
              <button
                type="button"
                aria-label="Last move"
                title="Last move (End)"
                onClick={() => selectPly(positions.length - 1)}
                disabled={safePly >= positions.length - 1 && !isExploring}
                className="p-2 rounded-lg hover:bg-[#F5F5F3] dark:hover:bg-[#1E2922] disabled:opacity-35"
              >
                <ChevronLast size={17} />
              </button>
              <div className="w-px h-5 bg-[#E5E5E2] dark:bg-[#1F3F32] mx-1" aria-hidden="true" />
              <button
                type="button"
                data-testid="analysis-flip-btn"
                aria-label="Flip board"
                title="Flip board (F)"
                onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="p-2 rounded-lg hover:bg-[#F5F5F3] dark:hover:bg-[#1E2922]"
              >
                <FlipVertical2 size={16} />
              </button>
              {report &&
                getCriticalReviewMoves(
                  report.moves.map((m, idx) => ({ plyIndex: idx, quality: m.classification })),
                ).length > 0 && (
                  <button
                    type="button"
                    data-testid="review-blunders-btn"
                    title="Jump to next mistake or blunder"
                    onClick={() => {
                      const nextIdx = getNextCriticalMoveIndex(
                        report.moves.map((m, idx) => ({ plyIndex: idx, quality: m.classification })),
                        Math.max(-1, safePly - 1),
                      );
                      if (nextIdx !== null) selectPly(nextIdx + 1);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] font-bold cursor-pointer"
                  >
                    <AlertTriangle size={13} />
                    Next mistake
                  </button>
                )}
            </div>
            <span className="font-mono-num text-xs text-[#52555E] dark:text-[#9CA3AF] pr-1">
              {isExploring
                ? 'Variation'
                : `Move ${safePly} / ${positions.length - 1} · ${currentPos.san}`}
            </span>
          </div>

          {/* Interactive Advantage Graph */}
          {report && report.moves.length > 0 && (
            <EvalGraph
              moves={report.moves}
              activePly={safePly}
              onSelectPly={selectPly}
            />
          )}

          {/* Top 3 Candidate Lines (Multi-PV + Live Variation Eval) */}
          <div
            data-testid="analysis-top-lines"
            className="rounded-xl border border-[#E5E5E2] dark:border-[#1B382C] bg-white dark:bg-[#0D1C16] p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#141518] dark:text-[#F4F5F7]">
                {isExploring ? 'Live Variation Lines' : 'Top 3 Candidate Lines'}
              </div>
              {loadingLines && (
                <Loader2 size={12} className="animate-spin text-[#DFB247]" aria-label="Calculating lines" />
              )}
            </div>
            {topLines.length === 0 ? (
              <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                {loadingLines ? 'Scanning candidate lines…' : 'No legal moves available.'}
              </p>
            ) : (
              <div className="divide-y divide-[#F0F0EC] dark:divide-[#1B382C]">
                {topLines.map((line) => (
                  <button
                    key={`${line.rank}-${line.bestMoveUci}`}
                    type="button"
                    onClick={() =>
                      handleExploreMove(
                        line.bestMoveUci.slice(0, 2) as Square,
                        line.bestMoveUci.slice(2, 4) as Square,
                        (line.bestMoveUci[4] as PieceSymbol) || undefined,
                      )
                    }
                    className="w-full py-1.5 flex items-center gap-2.5 text-left hover:bg-[#F5F5F3] dark:hover:bg-[#162C22] rounded-md px-1.5 transition-colors cursor-pointer"
                  >
                    <span className="font-mono-num text-[11px] font-bold w-11 shrink-0 text-[#9E7412] dark:text-[#DFB247]">
                      {formatEvalLabel(line.evalCpWhite)}
                    </span>
                    <span className="text-xs font-mono-num text-[#141518] dark:text-[#E5E7EB] truncate">
                      {line.pvSan.join(' ')}
                    </span>
                    <span className="ml-auto text-[10px] font-mono-num text-[#6B7280] shrink-0">
                      #{line.rank}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Blunder Quiz / Coach Verdict + Key Moments + 2-Col Move Sheet + Summary Card + PGN */}
        <aside className="lg:col-span-5 space-y-4">
          {/* Interactive Retry Your Blunders Quiz Card */}
          {quizActive && activeQuizMove && (
            <div
              data-testid="blunder-quiz-panel"
              className="rounded-xl border border-[#DFB247]/45 bg-[#12261D] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#DFB247]">
                  <Target size={14} />
                  Retry Blunders · {quizCursor + 1}/{quizQueue.length}
                </div>
                <button
                  type="button"
                  onClick={exitBlunderQuiz}
                  className="text-[11px] font-semibold text-[#A9B8B0] hover:text-white cursor-pointer"
                >
                  Exit
                </button>
              </div>
              <p className="text-xs text-[#E8EEEA] leading-relaxed">
                Move {activeQuizMove.moveNumber}.{' '}
                {activeQuizMove.color === 'w' ? 'White' : 'Black'} played{' '}
                <strong className="text-rose-400">{activeQuizMove.san}</strong> (
                {activeQuizMove.classification}). Find the stronger move on the board!
              </p>
              {quizFeedback === 'correct' && (
                <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-3 py-2 text-xs text-emerald-300 font-semibold">
                  Nailed it! {activeQuizMove.bestMoveSan} is the best move.
                </div>
              )}
              {quizFeedback === 'wrong' && (
                <div className="rounded-lg bg-amber-500/15 border border-amber-500/35 px-3 py-2 text-xs text-amber-200">
                  Not quite — try the highlighted move or keep testing.
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={advanceBlunderQuiz}
                  className="flex-1 min-h-[38px] rounded-lg bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold cursor-pointer"
                >
                  {quizCursor + 1 >= quizQueue.length ? 'Finish Quiz' : 'Next Mistake →'}
                </button>
              </div>
            </div>
          )}

          {/* Coach Verdict & Key Moments Navigator */}
          {report && (
            <div className="rounded-xl border border-[#E5E5E2] dark:border-[#1B382C] bg-white dark:bg-[#0D1C16] p-4 space-y-3">
              {coachVerdict && currentAnalysis ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono-num text-[#52555E] dark:text-[#9CA3AF]">
                      {currentAnalysis.moveNumber}.{currentAnalysis.color === 'b' ? '..' : ''}{' '}
                      {currentAnalysis.san}
                    </span>
                    <span
                      className={`text-xs font-bold ${CLASS_STYLE[currentAnalysis.classification].color}`}
                    >
                      {CLASS_STYLE[currentAnalysis.classification].label}{' '}
                      {CLASS_STYLE[currentAnalysis.classification].mark}
                    </span>
                  </div>
                  <h2 className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
                    {coachVerdict.headline}
                  </h2>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] leading-relaxed">
                    {coachVerdict.detail}
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
                    {isExploring ? 'Free Exploration Mode' : 'Starting Position'}
                  </h2>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                    Click any move, scrub the advantage graph, or jump straight to key moments below.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1 border-t border-[#ECECE8] dark:border-[#1B382C]">
                <button
                  type="button"
                  data-testid="analysis-prev-mistake-btn"
                  onClick={() => handleJumpKeyMoment('prev', 'errors')}
                  className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-[#E5E5E2] dark:border-[#1F3F32] text-xs font-semibold hover:border-[#DFB247]"
                >
                  <ChevronLeft size={13} />
                  Prev mistake
                </button>
                <button
                  type="button"
                  data-testid="analysis-next-mistake-btn"
                  onClick={() => handleJumpKeyMoment('next', 'errors')}
                  className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-[#E5E5E2] dark:border-[#1F3F32] text-xs font-semibold hover:border-[#DFB247]"
                >
                  Next mistake
                  <ChevronRight size={13} />
                </button>
                <button
                  type="button"
                  data-testid="analysis-key-moment-btn"
                  onClick={() => handleJumpKeyMoment('next', 'all')}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#DFB247]/12 text-[#9E7500] dark:text-[#DFB247] text-xs font-semibold hover:bg-[#DFB247]/20"
                >
                  <Flag size={13} />
                  Jump to next key moment
                </button>
                <div className="w-full grid grid-cols-3 gap-1.5 pt-1">
                  <button
                    type="button"
                    data-testid="retry-blunders-quiz-btn"
                    onClick={startBlunderQuiz}
                    className="inline-flex items-center justify-center gap-1 min-h-[36px] px-2 py-1.5 rounded-lg border border-[#E5E5E2] dark:border-[#1F3F32] text-[11px] font-semibold hover:border-[#DFB247] cursor-pointer"
                  >
                    <Target size={12} />
                    Retry Quiz
                  </button>
                  <button
                    type="button"
                    data-testid="save-mistakes-notebook-btn"
                    onClick={handleSaveMistakesToNotebook}
                    className="inline-flex items-center justify-center gap-1 min-h-[36px] px-2 py-1.5 rounded-lg border border-[#E5E5E2] dark:border-[#1F3F32] text-[11px] font-semibold hover:border-[#DFB247] cursor-pointer"
                  >
                    <BookmarkPlus size={12} />
                    Notebook
                  </button>
                  <button
                    type="button"
                    data-testid="download-annotated-pgn-btn"
                    onClick={handleDownloadAnnotatedPgn}
                    className="inline-flex items-center justify-center gap-1 min-h-[36px] px-2 py-1.5 rounded-lg border border-[#E5E5E2] dark:border-[#1F3F32] text-[11px] font-semibold hover:border-[#DFB247] cursor-pointer"
                  >
                    <FileDown size={12} />
                    PGN Marks
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Classic Two-Column Move Sheet */}
          <div className="rounded-xl border border-[#E5E5E2] dark:border-[#1B382C] bg-white dark:bg-[#0D1C16] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Move Sheet</h2>
              <span className="text-[11px] font-mono-num text-[#6B7280]">
                {moveRows.length} moves
              </span>
            </div>
            <div
              ref={moveListRef}
              data-testid="analysis-move-sheet"
              className="max-h-80 overflow-y-auto scroll-py-1 divide-y divide-[#F0F0EC] dark:divide-[#20232B] pr-1"
            >
              {moveRows.length === 0 ? (
                <p className="text-xs text-[#6B7280] py-3">Load a PGN below to inspect moves.</p>
              ) : (
                moveRows.map((row) => {
                  const wActive = !isExploring && row.white?.ply === safePly;
                  const bActive = !isExploring && row.black?.ply === safePly;
                  const wCls = row.white?.classification
                    ? CLASS_STYLE[row.white.classification].cellTint
                    : '';
                  const bCls = row.black?.classification
                    ? CLASS_STYLE[row.black.classification].cellTint
                    : '';

                  return (
                    <div
                      key={row.moveNumber}
                      className="grid grid-cols-[32px_1fr_1fr] items-center gap-1 py-0.5 text-xs"
                    >
                      <span className="font-mono-num text-[#8A8F98] text-[11px] pl-1">
                        {row.moveNumber}.
                      </span>
                      {row.white ? (
                        <button
                          type="button"
                          data-active-ply={wActive ? 'true' : undefined}
                          onClick={() => selectPly(row.white!.ply)}
                          className={`${moveBtnClass} ${
                            wActive
                              ? 'bg-[#DFB247] text-[#111610] font-bold'
                              : `${wCls} hover:bg-[#F3F4F6] dark:hover:bg-[#232630]`
                          }`}
                        >
                          <span className="truncate">{row.white.san}</span>
                          {row.white.mark && (
                            <span className="text-[10px] font-bold shrink-0 opacity-90">
                              {row.white.mark}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span />
                      )}
                      {row.black ? (
                        <button
                          type="button"
                          data-active-ply={bActive ? 'true' : undefined}
                          onClick={() => selectPly(row.black!.ply)}
                          className={`${moveBtnClass} ${
                            bActive
                              ? 'bg-[#DFB247] text-[#111610] font-bold'
                              : `${bCls} hover:bg-[#F3F4F6] dark:hover:bg-[#232630]`
                          }`}
                        >
                          <span className="truncate">{row.black.san}</span>
                          {row.black.mark && (
                            <span className="text-[10px] font-bold shrink-0 opacity-90">
                              {row.black.mark}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Shareable Engine Match Overview Card */}
          {report && (
            <div className="space-y-3">
              <MatchOverviewCard
                whiteName={gameMeta.whiteName}
                blackName={gameMeta.blackName}
                whiteCreatorVerified={Boolean(
                  profile?.creatorTick && gameMeta.whiteName === profile.username,
                )}
                blackCreatorVerified={Boolean(
                  profile?.creatorTick && gameMeta.blackName === profile.username,
                )}
                result={gameMeta.result}
                timeControl={gameMeta.timeControl}
                summary={report}
                onNotify={notify}
              />

              <div className="flex flex-wrap items-center gap-2">
                <MatchShareCardButton
                  whiteName={gameMeta.whiteName}
                  blackName={gameMeta.blackName}
                  result={
                    gameMeta.result === '1-0' ||
                    gameMeta.result === '0-1' ||
                    gameMeta.result === '1/2-1/2'
                      ? gameMeta.result
                      : '*'
                  }
                  timeControl={gameMeta.timeControl}
                  openingName={openingMatch ? formatOpeningLabel(openingMatch) : undefined}
                  whiteAccuracy={report.whiteAccuracy}
                  blackAccuracy={report.blackAccuracy}
                  whiteBlunders={report.countsWhite.blunder}
                  blackBlunders={report.countsBlack.blunder}
                  moveCount={report.moves.length}
                  onNotify={notify}
                />
                <button
                  type="button"
                  onClick={() => setPage('Play')}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold shadow-[0_2px_0_#8A6512]"
                >
                  <Play size={13} />
                  Play New Match
                </button>
              </div>
            </div>
          )}

          {/* PGN Importer */}
          <form
            onSubmit={handleImportPgn}
            className="rounded-xl border border-[#E5E5E2] dark:border-[#1B382C] bg-white dark:bg-[#0D1C16] p-4 space-y-2.5"
          >
            <label htmlFor="pgn-import" className="block text-sm font-semibold">
              Import PGN
            </label>
            <textarea
              id="pgn-import"
              rows={3}
              value={pgnDraft}
              onChange={(e) => setPgnDraft(e.target.value)}
              placeholder="Paste standard PGN move notation..."
              className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2E3C34] bg-[#F8F8F6] dark:bg-[#1B2520] text-xs font-mono-num resize-none"
            />
            {pgnError && <p className="text-xs text-red-600 dark:text-red-400">{pgnError}</p>}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#1F3F32] text-xs font-semibold hover:border-[#DFB247]"
            >
              <Upload size={14} />
              Load &amp; validate PGN
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
