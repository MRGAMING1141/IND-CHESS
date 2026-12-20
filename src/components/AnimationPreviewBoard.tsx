import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Flame, Play, RotateCw, Sparkles, Swords } from 'lucide-react';
import { ChessBoard, type BoardGameOverBanner } from './ChessBoard';
import { chessSound } from '../chess/sound';
import type {
  AnimationPackId,
  BoardThemeId,
  PieceAnimationStyle,
  PieceStyleId,
} from '../chess/types';

export type DemoPresetId = 'slide' | 'jump' | 'capture' | 'checkmate';

interface DemoScenario {
  id: DemoPresetId;
  label: string;
  beforeFen: string;
  from: Square;
  to: Square;
}

const DEMO_SCENARIOS: Record<DemoPresetId, DemoScenario> = {
  slide: {
    id: 'slide',
    label: 'Slide Move',
    beforeFen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    from: 'f1',
    to: 'c4',
  },
  jump: {
    id: 'jump',
    label: 'Knight Jump',
    beforeFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    from: 'g1',
    to: 'f3',
  },
  capture: {
    id: 'capture',
    label: 'Capture + Dust',
    beforeFen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3',
    from: 'f3',
    to: 'e5',
  },
  checkmate: {
    id: 'checkmate',
    label: 'Checkmate Reel',
    beforeFen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    from: 'h5',
    to: 'f7',
  },
};

interface AnimationPreviewBoardProps {
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  animationStyle: PieceAnimationStyle;
  animationPack: AnimationPackId;
  reelMode?: 'auto' | 'on' | 'off';
  reelSpeed?: 'fast' | 'cinematic';
  compact?: boolean;
  autoTriggerPreset?: DemoPresetId | null;
  autoTriggerSeq?: number;
}

export function AnimationPreviewBoard({
  boardTheme,
  pieceStyle,
  animationStyle,
  animationPack,
  reelMode = 'auto',
  reelSpeed = 'fast',
  compact = false,
  autoTriggerPreset = null,
  autoTriggerSeq = 0,
}: AnimationPreviewBoardProps) {
  const [fen, setFen] = useState(DEMO_SCENARIOS.slide.beforeFen);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [banner, setBanner] = useState<BoardGameOverBanner | null>(null);
  const [isCheck, setIsCheck] = useState(false);
  const [activePreset, setActivePreset] = useState<DemoPresetId>('slide');
  const [demoRunId, setDemoRunId] = useState(0);
  const [statusNote, setStatusNote] = useState('Click any button below to test animations and sound.');

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const runScenario = useCallback(
    (id: DemoPresetId, forceStyle?: PieceAnimationStyle) => {
      const scenario = DEMO_SCENARIOS[id];
      if (!scenario) return;

      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }

      setActivePreset(id);
      setDemoRunId((r) => r + 1);
      setBanner(null);
      setIsCheck(false);
      setLastMove(null);
      setFen(scenario.beforeFen);

      const usedStyle = forceStyle ?? animationStyle;
      const packLabel =
        animationPack === 'cinema_reel'
          ? 'Checkmate Reel FX'
          : animationPack === 'emerald_surge'
            ? 'Emerald Surge FX'
            : animationPack === 'royal_lightning'
              ? 'Royal Lightning FX'
              : animationPack === 'sapphire_nova'
                ? 'Sapphire Nova FX'
                : animationPack === 'amber_comet'
                  ? 'Amber Comet FX'
                  : animationPack === 'aurora_pulse'
                    ? 'Aurora Pulse FX'
                    : animationPack === 'solar_crown'
                      ? 'Solar Crown FX'
                      : animationPack === 'crimson_eclipse'
                        ? 'Crimson Eclipse FX'
                        : animationPack === 'obsidian_legend'
                          ? 'Obsidian Legend FX'
                          : 'Standard FX';
      setStatusNote(
        usedStyle === 'off'
          ? `Running "${scenario.label}" with Piece Animation Off`
          : `Running "${scenario.label}" (${usedStyle.toUpperCase()} · ${packLabel})`,
      );

      timerRef.current = window.setTimeout(() => {
        const g = new Chess(scenario.beforeFen);
        const move = g.move({ from: scenario.from, to: scenario.to });
        if (!move) return;

        setFen(g.fen());
        setLastMove({ from: move.from, to: move.to });

        if (g.isCheckmate()) {
          setIsCheck(false);
          chessSound.playCapture();
          window.setTimeout(() => chessSound.playCheckmate(true), 90);
          setBanner({
            result: '1-0',
            badge: 'Checkmate',
            title: 'White Wins',
            subtitle: 'Preview: Checkmate Reel Showcase',
          });
        } else {
          if (move.captured) {
            chessSound.playCapture();
          } else {
            chessSound.playMove();
          }
          if (g.inCheck()) {
            setIsCheck(true);
            window.setTimeout(() => chessSound.playCheck(), 80);
          }
        }
      }, 170);
    },
    [animationPack, animationStyle],
  );

  // Trigger a live preview whenever Settings switches animation style or Shop clicks Preview
  useEffect(() => {
    if (autoTriggerSeq > 0 && autoTriggerPreset) {
      runScenario(autoTriggerPreset);
    }
  }, [autoTriggerSeq, autoTriggerPreset, runScenario]);

  return (
    <div
      data-testid="animation-preview-sandbox"
      className={`rounded-xl border border-[#E5E5E2] dark:border-[#262626] bg-[#F8F8F6] dark:bg-[#111111] ${
        compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex flex-col sm:flex-row gap-4 items-center">
        <div className={compact ? 'w-44 shrink-0' : 'w-56 sm:w-60 shrink-0'}>
          <ChessBoard
            fen={fen}
            boardTheme={boardTheme}
            pieceStyle={pieceStyle}
            animationStyle={animationStyle}
            animationPack={animationPack}
            reelContext="analysis"
            reelMode={reelMode}
            reelSpeed={reelSpeed}
            reelTextPop={
              activePreset === 'checkmate' && banner
                ? { text: '*CHECKMATE #*', key: `preview-mate-${demoRunId}` }
                : activePreset === 'capture' && lastMove
                  ? { text: '*knight sac*', key: `preview-sac-${demoRunId}` }
                  : null
            }
            interactive={false}
            showCoordinates={!compact}
            lastMove={lastMove}
            isCheck={isCheck}
            gameOverBanner={banner}
            onPlayAgain={() => runScenario(activePreset)}
            onMove={() => {}}
          />
        </div>

        <div className="flex-1 min-w-0 space-y-2.5 w-full">
          <div>
            <div className="text-xs font-bold text-[#141518] dark:text-[#F4F5F7]">
              Live Animation &amp; Sound Tester
            </div>
            <p className="text-[11px] text-[#52555E] dark:text-[#9CA3AF] mt-0.5 leading-relaxed">
              {statusNote}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="preview-anim-slide"
              onClick={() => runScenario('slide')}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors ${
                activePreset === 'slide'
                  ? 'border-[#E8B400] bg-[#E8B400]/15 text-[#B58900] dark:text-[#E8B400]'
                  : 'border-[#E5E5E2] dark:border-[#2A2A2A] bg-white dark:bg-[#181818] hover:border-[#E8B400]'
              }`}
            >
              <Play size={12} /> Slide Move
            </button>

            <button
              type="button"
              data-testid="preview-anim-jump"
              onClick={() => runScenario('jump')}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors ${
                activePreset === 'jump'
                  ? 'border-[#E8B400] bg-[#E8B400]/15 text-[#B58900] dark:text-[#E8B400]'
                  : 'border-[#E5E5E2] dark:border-[#2A2A2A] bg-white dark:bg-[#181818] hover:border-[#E8B400]'
              }`}
            >
              <RotateCw size={12} /> Knight Jump
            </button>

            <button
              type="button"
              data-testid="preview-anim-capture"
              onClick={() => runScenario('capture')}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors ${
                activePreset === 'capture'
                  ? 'border-[#E8B400] bg-[#E8B400]/15 text-[#B58900] dark:text-[#E8B400]'
                  : 'border-[#E5E5E2] dark:border-[#2A2A2A] bg-white dark:bg-[#181818] hover:border-[#E8B400]'
              }`}
            >
              <Swords size={12} /> Capture + Dust
            </button>

            <button
              type="button"
              data-testid="preview-anim-checkmate"
              onClick={() => runScenario('checkmate')}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              {animationPack !== 'standard' ? (
                <Flame size={12} />
              ) : (
                <Sparkles size={12} />
              )}
              Checkmate Reel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
