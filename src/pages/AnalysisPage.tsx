import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  Loader2,
  Play,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from '../components/ChessBoard';
import { EvalBar } from '../components/EvalBar';
import { MatchOverviewCard } from '../components/MatchOverviewCard';
import { engineClient } from '../chess/engineClient';
import { summarizeMoveQualities } from '../chess/analysisShare';
import { classifyReelMoveEvent } from '../chess/reelLogic';
import { validatePgnInput } from '../chess/validation';
import type { AnalysisReportSummary, MoveClassification } from '../chess/types';

const CLASS_STYLE: Record<MoveClassification, { label: string; color: string; mark: string }> = {
  brilliant: { label: 'Brilliant', color: 'text-cyan-400', mark: '!!' },
  best: { label: 'Best', color: 'text-emerald-600 dark:text-emerald-400', mark: '★' },
  excellent: { label: 'Excellent', color: 'text-[#779952]', mark: '!' },
  tricky: { label: 'Tricky', color: 'text-[#B58900] dark:text-[#E8B400]', mark: '!?' },
  good: { label: 'Good', color: 'text-[#52555E] dark:text-[#9CA3AF]', mark: '' },
  inaccuracy: { label: 'Inaccuracy', color: 'text-amber-600 dark:text-amber-400', mark: '?!' },
  mistake: { label: 'Mistake', color: 'text-orange-600 dark:text-orange-400', mark: '?' },
  blunder: { label: 'Blunder', color: 'text-red-600 dark:text-red-400', mark: '??' },
};

function extractFenHeader(pgn: string): string | null {
  const m = pgn.match(/\[FEN\s+"([^"]+)"\]/i);
  return m?.[1]?.trim() || null;
}

export function AnalysisPage() {
  const { analysisPgn, setAnalysisPgn, prefs, notify, setPage, profile, recordQuestEvent } = useApp();
  const [pgnDraft, setPgnDraft] = useState(analysisPgn);
  const [loadedPgn, setLoadedPgn] = useState(analysisPgn);
  const [plyIndex, setPlyIndex] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [report, setReport] = useState<AnalysisReportSummary | null>(null);
  const [pgnError, setPgnError] = useState<string | null>(null);
  const autoAnalyzedRef = useRef<string | null>(null);

  useEffect(() => {
    if (analysisPgn && analysisPgn !== loadedPgn) {
      setPgnDraft(analysisPgn);
      setLoadedPgn(analysisPgn);
      setReport(null);
      setPlyIndex(0);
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
        (g.isCheckmate() ? (g.turn() === 'w' ? '0-1' : '1-0') : g.isDraw() ? '1/2-1/2' : '*');
      return {
        whiteName: headers.White && headers.White !== '?' ? headers.White : 'White',
        blackName: headers.Black && headers.Black !== '?' ? headers.Black : 'Black',
        result,
        timeControl: headers.TimeControl && headers.TimeControl !== '?' ? headers.TimeControl : undefined,
      };
    } catch {
      return { whiteName: 'White', blackName: 'Black', result: '*', timeControl: undefined };
    }
  }, [loadedPgn]);

  const safePly = Math.min(plyIndex, positions.length - 1);
  const currentPos = positions[safePly] ?? positions[0];
  const currentAnalysis = report?.moves[safePly - 1] ?? null;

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
    notify(`Loaded ${check.moves.length} half-moves for review.`, 'success');
  }

  async function handleRunEngineAnalysis(silent = false) {
    const check = validatePgnInput(loadedPgn);
    if (!check.valid) {
      if (!silent) setPgnError(check.error || 'Load a valid PGN first.');
      return;
    }
    setAnalyzing(true);
    setPgnError(null);
    try {
      const res = await engineClient.analyzePgn(loadedPgn, 2);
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
      setPlyIndex(res.moves.length);
      recordQuestEvent('analysis_run');
      if (!silent) {
        notify(
          `Analysis complete in ${res.analysisMs ?? 200}ms · W ${res.whiteAccuracy}% / B ${res.blackAccuracy}%`,
          'success',
        );
      }
    } catch (err) {
      if (!silent) {
        const raw = err instanceof Error ? err.message : 'Engine analysis failed.';
        const cleanMsg =
          raw.includes('Invalid move') || raw.includes('{')
            ? 'Analysis is only available for standard-king boards.'
            : raw;
        notify(cleanMsg, 'info');
      }
    } finally {
      setAnalyzing(false);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#141518] dark:text-[#F4F5F7]">
            Game Analysis
          </h1>
          <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] mt-1">
            Fast tactical engine review with Best, Excellent, Tricky, Blunder breakdown and 1-tap shareable match cards.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPage('Play')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] bg-white dark:bg-[#17191F] text-xs font-semibold hover:border-[#E8B400]"
          >
            <ArrowLeft size={14} />
            Leave to Play
          </button>
          <button
            type="button"
            onClick={handleExportPgn}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] bg-white dark:bg-[#17191F] text-xs font-semibold"
          >
            <Download size={14} />
            Export PGN
          </button>
          <button
            type="button"
            data-testid="run-engine-analysis-btn"
            onClick={() => void handleRunEngineAnalysis()}
            disabled={analyzing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00] disabled:opacity-50"
          >
            {analyzing ? <Loader2 size={14} className="animate-spin" /> : <Cpu size={14} />}
            {analyzing ? 'Analyzing...' : 'Run fast analysis'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 max-w-[630px] w-full mx-auto lg:mx-0 space-y-3">
          <div className="flex items-stretch gap-2.5">
            <EvalBar evalCpWhite={currentAnalysis ? currentAnalysis.evalAfterCp : 0} />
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
                    fen={currentPos.fen}
                    boardTheme={prefs.boardTheme}
                    pieceStyle={prefs.pieceStyle}
                    animationStyle={prefs.pieceAnimation}
                    animationPack={prefs.animationPack}
                    reelContext="analysis"
                    reelMode={prefs.reelMode}
                    reelSpeed={prefs.reelSpeed}
                    showHintArrows={prefs.showHintArrows}
                    reelMoveBadge={
                      currentAnalysis && currentPos.to && meme?.badge
                        ? {
                            square: currentPos.to,
                            badge: meme.badge,
                            key: `ana-${safePly}-${meme.badge}`,
                          }
                        : null
                    }
                    reelTextPop={
                      meme?.text ? { text: meme.text, key: `ana-txt-${safePly}` } : null
                    }
                    showCoordinates={prefs.showCoordinates}
                    interactive={false}
                    lastMove={
                      currentPos.from && currentPos.to
                        ? { from: currentPos.from, to: currentPos.to }
                        : null
                    }
                    hintMove={
                      currentAnalysis &&
                      currentAnalysis.classification !== 'best' &&
                      currentAnalysis.classification !== 'brilliant'
                        ? {
                            from: currentAnalysis.bestMoveUci.slice(0, 2),
                            to: currentAnalysis.bestMoveUci.slice(2, 4),
                          }
                        : null
                    }
                    onMove={() => {}}
                  />
                );
              })()}
            </div>
          </div>

          {/* Replay Navigation Bar */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E5E2] dark:border-[#242731] bg-white dark:bg-[#17191F] px-3 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="First move"
                onClick={() => setPlyIndex(0)}
                disabled={safePly === 0}
                className="p-2 rounded-lg hover:bg-[#F5F5F3] dark:hover:bg-[#1E2922] disabled:opacity-35"
              >
                <ChevronFirst size={17} />
              </button>
              <button
                type="button"
                aria-label="Previous move"
                onClick={() => setPlyIndex((p) => Math.max(0, p - 1))}
                disabled={safePly === 0}
                className="p-2 rounded-lg hover:bg-[#F5F5F3] dark:hover:bg-[#1E2922] disabled:opacity-35"
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                aria-label="Next move"
                onClick={() => setPlyIndex((p) => Math.min(positions.length - 1, p + 1))}
                disabled={safePly >= positions.length - 1}
                className="p-2 rounded-lg hover:bg-[#F5F5F3] dark:hover:bg-[#1E2922] disabled:opacity-35"
              >
                <ChevronRight size={17} />
              </button>
              <button
                type="button"
                aria-label="Last move"
                onClick={() => setPlyIndex(positions.length - 1)}
                disabled={safePly >= positions.length - 1}
                className="p-2 rounded-lg hover:bg-[#F5F5F3] dark:hover:bg-[#1E2922] disabled:opacity-35"
              >
                <ChevronLast size={17} />
              </button>
            </div>
            <span className="font-mono-num text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Move {safePly} / {positions.length - 1} · {currentPos.san}
            </span>
          </div>
        </div>

        <aside className="lg:col-span-5 space-y-4">
          {/* Shareable Engine Match Overview Card */}
          {report && (
            <div className="space-y-3">
              <MatchOverviewCard
                whiteName={gameMeta.whiteName}
                blackName={gameMeta.blackName}
                whiteCreatorVerified={Boolean(profile?.creatorTick && gameMeta.whiteName === profile.username)}
                blackCreatorVerified={Boolean(profile?.creatorTick && gameMeta.blackName === profile.username)}
                result={gameMeta.result}
                timeControl={gameMeta.timeControl}
                summary={report}
                onNotify={notify}
              />

              {currentAnalysis && (
                <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242731] bg-white dark:bg-[#17191F] p-3.5 text-xs space-y-1">
                  <div>
                    <span className="font-semibold">
                      {currentAnalysis.moveNumber}.{currentAnalysis.color === 'b' ? '..' : ''}{' '}
                      {currentAnalysis.san}
                    </span>
                    <span className="mx-1.5">·</span>
                    <span className={`font-bold ${CLASS_STYLE[currentAnalysis.classification].color}`}>
                      {CLASS_STYLE[currentAnalysis.classification].label}{' '}
                      {CLASS_STYLE[currentAnalysis.classification].mark}
                    </span>
                    <span className="text-[#52555E] dark:text-[#9CA3AF] ml-1.5 font-mono-num">
                      ({currentAnalysis.cpLoss} cp loss)
                    </span>
                  </div>
                  <div className="text-[#52555E] dark:text-[#9CA3AF]">
                    Best move:{' '}
                    <strong className="font-mono-num text-[#141518] dark:text-[#F4F5F7]">
                      {currentAnalysis.bestMoveSan}
                    </strong>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPage('Play')}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00]"
                >
                  <Play size={13} />
                  Play New Match
                </button>
                <button
                  type="button"
                  onClick={() => setPage('Play')}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D8D8D4] dark:border-[#2C303C] text-xs font-semibold hover:border-[#E8B400]"
                >
                  Leave
                </button>
              </div>
            </div>
          )}

          {/* Clickable Move List */}
          <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242731] bg-white dark:bg-[#17191F] p-4">
            <h2 className="text-sm font-semibold mb-2">Move Timeline</h2>
            <div className="max-h-52 overflow-y-auto flex flex-wrap gap-1.5">
              {positions.slice(1).map((pos, idx) => {
                const ply = idx + 1;
                const ann = report?.moves[idx];
                const isSelected = ply === safePly;
                const badge = ann ? CLASS_STYLE[ann.classification].mark : '';
                return (
                  <button
                    key={ply}
                    type="button"
                    onClick={() => setPlyIndex(ply)}
                    className={`px-2 py-1 rounded-md font-mono-num text-xs transition-colors ${
                      isSelected
                        ? 'bg-[#E8B400] text-[#0F0F0F] font-bold'
                        : 'bg-[#F8F8F6] dark:bg-[#1E1E1E] hover:bg-[#EAEFE8] dark:hover:bg-[#262626]'
                    }`}
                  >
                    {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                    {pos.san}
                    {badge}
                  </button>
                );
              })}
            </div>
          </div>

          {/* PGN Importer */}
          <form
            onSubmit={handleImportPgn}
            className="rounded-xl border border-[#E5E5E2] dark:border-[#242731] bg-white dark:bg-[#17191F] p-4 space-y-2.5"
          >
            <label htmlFor="pgn-import" className="block text-sm font-semibold">
              Import PGN
            </label>
            <textarea
              id="pgn-import"
              rows={4}
              value={pgnDraft}
              onChange={(e) => setPgnDraft(e.target.value)}
              placeholder="Paste standard PGN move notation..."
              className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2E3C34] bg-[#F8F8F6] dark:bg-[#1B2520] text-xs font-mono-num resize-none"
            />
            {pgnError && <p className="text-xs text-red-600 dark:text-red-400">{pgnError}</p>}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] text-xs font-semibold hover:border-[#E8B400]"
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

