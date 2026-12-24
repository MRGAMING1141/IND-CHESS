import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  ArrowLeft,
  ArrowLeftRight,
  Bot,
  Bug,
  Check,
  Copy,
  Cpu,
  Download,
  Eye,
  Flag,
  Handshake,
  Keyboard,
  Lightbulb,
  Loader2,
  LogOut,
  Maximize,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  Settings2,
  Share2,
  ShieldAlert,
  Sparkles,
  Swords,
  TrendingUp,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard, type BoardGameOverBanner, type BoardPostMatchSummary } from '../components/ChessBoard';
import { Clock } from '../components/Clock';
import { FullScreenPassAndPlay } from '../components/FullScreenPassAndPlay';
import { CustomGameModal } from '../components/CustomGameModal';
import { EvalBar } from '../components/EvalBar';
import { MatchOverviewCard } from '../components/MatchOverviewCard';
import { CreatorBadge } from '../components/CreatorBadge';
import { CapturedMaterialStrip } from '../components/CapturedMaterialStrip';
import { KeyboardShortcutsEditor } from '../components/KeyboardShortcutsEditor';
import {
  formatShortcutLabel,
  matchesShortcut,
  resolvePlayShortcutAction,
  type ShortcutActionId,
} from '../chess/shortcuts';
import { engineClient } from '../chess/engineClient';
import { DIFFICULTY_CONFIG, evaluatePositionWhiteCp } from '../chess/engine';
import {
  BOT_PERSONALITIES,
  getBotPersonalityById,
  getDefaultBotForDifficulty,
  type BotPersonalityId,
} from '../chess/bots';
import { computeCapturedMaterial } from '../chess/material';
import { detectOpeningFromMoves, formatOpeningLabel } from '../chess/openings';
import {
  buildLiveReelFeedbackForMove,
  getReelSpeedTiming,
  isReelModeActiveForContext,
} from '../chess/reelLogic';
import { buildMatchOverviewShareText } from '../chess/analysisShare';
import { HINT_COST_GEMS } from '../chess/hints';
import { tryValidatePremoveExecution, type PremoveMove } from '../chess/premoves';
import {
  applyCustomMove,
  countKingsOnBoard,
  createCustomGame,
  customGameToPgn,
  customStateToFen,
  evaluateCustomPositionWhiteCp,
  getAttackedKingSquares,
  isStandardArmyConfig,
  STANDARD_ARMY,
  undoCustomMove,
  type CustomArmyCounts,
  type CustomGameState,
} from '../chess/customRules';
import {
  canOfferDrawNow,
  computeServerClockRemaining,
  DISCONNECT_TIMEOUT_MS,
  evaluateDisconnectWithLocalObservation,
  resolveAbandonClaimAttemptResult,
  shouldAttemptAbandonClaim,
} from '../chess/hardening';
import { chessSound } from '../chess/sound';
import {
  formatRematchSeriesLabel,
  recordRematchSeriesOutcome,
  type RematchSeriesEntry,
} from '../chess/rematchSeries';
import { recordBotMasteryOutcome } from '../chess/playerStats';
import { BOT_MASTERY_KEY, loadBotMasteryMap } from '../components/PlayerStatsPanel';
import { MatchShareCardButton } from '../components/MatchShareCardButton';
import { AlertTriangle } from 'lucide-react';
import { formatClock, isUnlimitedTimeControl, parseTimeControl } from '../chess/validation';
import { clearActiveOnlineGameSession } from '../lib/localStore';
import {
  abortWaitingGame,
  acceptOnlineDraw,
  applyOwnCompletedGameStats,
  archiveFinishedSoloGame,
  cancelMatchmakingTicket,
  claimOnlineAbandonment,
  claimOnlineTimeout,
  createOnlineRoom,
  createRematchRoom,
  declineOnlineDraw,
  enterMatchmaking,
  fetchLivePublicGames,
  fetchOpenWaitingRooms,
  findUserOpenWaitingRoom,
  getClientFingerprint,
  getEstimatedServerNowMs,
  joinRoomByCode,
  joinWaitingGame,
  offerOnlineDraw,
  pollMatchmakingTicket,
  resignOnlineGame,
  sendGameChatMessage,
  sendOnlineHeartbeat,
  submitOnlineMove,
  subscribeToGame,
  subscribeToGameMessages,
  timestampToMs,
} from '../lib/multiplayerService';
import { isValidNormalizedRoomCode, normalizeRoomCode, RoomJoinError } from '../utils/roomCode';
import { sendFriendRequest, submitAbuseReport } from '../lib/socialService';
import { fetchUserProfile } from '../lib/authService';
import {
  TIME_CONTROLS,
  type AiDifficulty,
  type AnalysisReportSummary,
  type ChessGameDoc,
  type GameChatMessage,
  type GameMode,
  type PieceColor,
  type UserPublicProfile,
} from '../chess/types';

export interface PlayLaunchConfig {
  mode: GameMode;
  timeControl?: string;
  openCustom?: boolean;
  spectateGameId?: string;
  joinCode?: string;
  autoStart?: boolean;
  initialMove?: { from: Square; to: Square; promotion?: PieceSymbol };
}

interface PlayPageProps {
  launchConfig: PlayLaunchConfig | null;
  onClearLaunch: () => void;
}

const AI_LEVELS: AiDifficulty[] = ['Beginner', 'Easy', 'Medium', 'Hard', 'Expert', 'Max'];
const QUICK_CHAT_CHIPS = [
  'Good luck!',
  'Nice move!',
  'Oops!',
  'Thinking…',
  'Well played!',
  'Rematch?',
];

interface LocalChatEntry {
  id: string;
  senderName: string;
  text: string;
  isBot?: boolean;
}

const BOT_REPLIES = [
  'Focusing on the center!',
  'Sharp move — calculating my reply.',
  'Good game so far, keep pushing!',
  'Watch your king safety on that diagonal.',
];

// Beginner-sorted time controls: Unlimited & Rapid first, down to fast Bullet
const BEGINNER_SORTED_TIME_CONTROLS = [...TIME_CONTROLS].sort((a, b) => {
  if (a.initialSeconds === 0) return -1;
  if (b.initialSeconds === 0) return 1;
  return b.initialSeconds - a.initialSeconds;
});

export function PlayPage({ launchConfig, onClearLaunch }: PlayPageProps) {
  const {
    profile,
    authReady,
    prefs,
    ownedShopItems,
    botStats,
    adaptiveBot,
    updatePreferences,
    notify,
    handleGoogleLogin,
    saveLocalGame,
    recordBotResult,
    openGameInAnalysis,
    activeOnlineGameId,
    setActiveOnlineGameId,
    refreshProfile,
    grantReward,
    isNetworkOnline,
    navigateTicket,
    dailyHintsStatus,
    requestPaidHint,
    notifications,
    recordQuestEvent,
  } = useApp();
  const authLoading = !authReady;

  // Lobby vs Active Game
  const [view, setView] = useState<'lobby' | 'playing'>('lobby');
  const [mode, setMode] = useState<GameMode>('ai');
  const [timeControl, setTimeControl] = useState('10+0');
  const [colorChoice, setColorChoice] = useState<'white' | 'black' | 'random'>('white');
  const [rated, setRated] = useState(true);
  const [roomVisibility, setRoomVisibility] = useState<'public' | 'private'>('private');

  // AI settings: Adaptive 400-ELO+ Bot ON by default (never 1400 default!)
  const [adaptiveBotEnabled, setAdaptiveBotEnabled] = useState(true);
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>('Beginner');
  const [selectedBotId, setSelectedBotId] = useState<BotPersonalityId>('rohan');
  const [aiThinkMs, setAiThinkMs] = useState(DIFFICULTY_CONFIG.Beginner.defaultTimeMs);
  const [aiWhiteLevel, setAiWhiteLevel] = useState<AiDifficulty>('Beginner');
  const [aiBlackLevel, setAiBlackLevel] = useState<AiDifficulty>('Easy');
  const [aiVsAiRunning, setAiVsAiRunning] = useState(false);

  // Local / AI game state
  const [chess, setChess] = useState(() => new Chess());
  const [customGame, setCustomGame] = useState<CustomGameState | null>(null);
  const [whiteArmy, setWhiteArmy] = useState<CustomArmyCounts>(() => ({ ...STANDARD_ARMY }));
  const [blackArmy, setBlackArmy] = useState<CustomArmyCounts>(() => ({ ...STANDARD_ARMY }));
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [playerFlipSlot, setPlayerFlipSlot] = useState<'a' | 'b' | null>(null);
  const prevOrientationRef = useRef<'white' | 'black'>('white');
  const playerFlipSlotRef = useRef<'a' | 'b'>('a');
  const playerFlipTimerRef = useRef<number | null>(null);
  const [humanColor, setHumanColor] = useState<PieceColor>('w');

  useEffect(() => {
    return () => {
      if (playerFlipTimerRef.current) {
        window.clearTimeout(playerFlipTimerRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (prevOrientationRef.current === orientation) return;
    prevOrientationRef.current = orientation;
    const nextSlot: 'a' | 'b' = playerFlipSlotRef.current === 'a' ? 'b' : 'a';
    playerFlipSlotRef.current = nextSlot;
    setPlayerFlipSlot(nextSlot);
    if (playerFlipTimerRef.current) {
      window.clearTimeout(playerFlipTimerRef.current);
    }
    playerFlipTimerRef.current = window.setTimeout(() => {
      setPlayerFlipSlot(null);
      playerFlipTimerRef.current = null;
    }, 280);
  }, [orientation]);
  const [whiteTimeMs, setWhiteTimeMs] = useState(600000);
  const [blackTimeMs, setBlackTimeMs] = useState(600000);
  const [manualResult, setManualResult] = useState<{ result: '1-0' | '0-1' | '1/2-1/2'; reason: string } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [evalCp, setEvalCp] = useState(0);
  const [mateIn, setMateIn] = useState<number | null>(null);
  const [hintMove, setHintMove] = useState<{ from: string; to: string } | null>(null);
  const [rematchSeries, setRematchSeries] = useState<RematchSeriesEntry | null>(() => {
    try {
      const raw = localStorage.getItem('indchess_rematch_series_v1');
      return raw ? (JSON.parse(raw) as RematchSeriesEntry) : null;
    } catch {
      return null;
    }
  });
  const recordedSeriesGameIdRef = useRef<string | null>(null);
  const [autoFlipLocal, setAutoFlipLocal] = useState(false);
  const [isFullScreenPassAndPlay, setIsFullScreenPassAndPlay] = useState(false);
  const [offlineClockPaused, setOfflineClockPaused] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [zenMode, setZenMode] = useState(false);

  useEffect(() => {
    if (!zenMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZenMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zenMode]);
  const [capturingShortcutKey, setCapturingShortcutKey] = useState(false);
  const [confirmResignOpen, setConfirmResignOpen] = useState(false);
  const shortcutHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  const [redoStack, setRedoStack] = useState<Array<{ from: Square; to: Square; promotion?: PieceSymbol }>>([]);
  const [reelMoveBadge, setReelMoveBadge] = useState<{
    square: string;
    badge: '!!' | '??';
    key: string;
  } | null>(null);
  const [reelTextPop, setReelTextPop] = useState<{ text: string; key: string } | null>(null);
  const reelClearTimerRef = useRef<number | null>(null);
  const [postMatchReport, setPostMatchReport] = useState<AnalysisReportSummary | null>(null);
  const postMatchAnalyzedKeyRef = useRef<string | null>(null);
  const postMatchCardRef = useRef<HTMLDivElement | null>(null);

  // Online / Friend Multiplayer State
  const [onlineGame, setOnlineGame] = useState<ChessGameDoc | null>(null);
  const [matchTicketId, setMatchTicketId] = useState<string | null>(null);
  const [searchingOnline, setSearchingOnline] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [chatMessages, setChatMessages] = useState<GameChatMessage[]>([]);
  const [pendingChatMessages, setPendingChatMessages] = useState<GameChatMessage[]>([]);
  const [localChatMessages, setLocalChatMessages] = useState<LocalChatEntry[]>([
    { id: 'init', senderName: 'IND Bot', text: 'Ready for a match! Send a quick message anytime.', isBot: true },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [optimisticOnlineMove, setOptimisticOnlineMove] = useState<{
    gameId: string;
    baseMoveCount: number;
    fen: string;
    pgn: string;
    from: Square;
    to: Square;
  } | null>(null);
  const [queuedPremove, setQueuedPremove] = useState<PremoveMove | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState<'cheating' | 'chat_abuse' | 'harassment' | 'other'>('cheating');
  const [reportDetails, setReportDetails] = useState('');
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [clockNowMs, setClockNowMs] = useState(() => Date.now());
  const [actionBusy, setActionBusy] = useState(false);
  const [roomActionBusy, setRoomActionBusy] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [joiningByCode, setJoiningByCode] = useState(false);
  const [joiningRoomCode, setJoiningRoomCode] = useState<string | null>(null);
  const [joinPromptState, setJoinPromptState] = useState<{
    type: 'open_other_room' | 'already_in_room' | 'own_room';
    message: string;
    targetCode: string;
    targetGameId?: string;
    existingGameId: string;
    existingRoomCode: string;
  } | null>(null);
  const [pendingAutoJoinCode, setPendingAutoJoinCode] = useState<string | null>(null);
  const [openPublicRooms, setOpenPublicRooms] = useState<ChessGameDoc[]>([]);
  const [livePublicGames, setLivePublicGames] = useState<ChessGameDoc[]>([]);
  const [loadingPublicRooms, setLoadingPublicRooms] = useState(false);
  const [addedOppUids, setAddedOppUids] = useState<Record<string, 'busy' | 'sent' | 'friends'>>({});

  const savedGameIdsRef = useRef<Set<string>>(new Set());
  const onlineStatsAppliedRef = useRef<Set<string>>(new Set());
  const timeoutClaimedRef = useRef<Set<string>>(new Set());
  const abandonClaimedRef = useRef<Set<string>>(new Set());
  const timeoutRetryAfterRef = useRef<number>(0);
  const abandonRetryAfterRef = useRef<number>(0);
  const abandonAttemptCountRef = useRef<number>(0);
  const abandonClaimInFlightRef = useRef<boolean>(false);
  const heartbeatWarnedRef = useRef<Set<string>>(new Set());
  const [abandonTerminalFailed, setAbandonTerminalFailed] = useState<boolean>(false);
  const actionBusyRef = useRef(false);
  const matchPollUnsubRef = useRef<(() => void) | null>(null);
  const matchTicketIdRef = useRef<string | null>(null);
  const hintFenRef = useRef<string>('');
  const currentSessionIdRef = useRef(`local_${Date.now()}`);
  const onlineGameRef = useRef<ChessGameDoc | null>(null);
  const profileRef = useRef<UserPublicProfile | null>(null);
  onlineGameRef.current = onlineGame;
  profileRef.current = profile;
  const prevOnlineMoveRef = useRef<{ gameId: string | null; moveCount: number }>({
    gameId: null,
    moveCount: 0,
  });

  const onlineMovePendingRef = useRef(false);
  const matchActivatedAtRef = useRef<{ gameId: string | null; atMs: number }>({
    gameId: null,
    atMs: 0,
  });
  const lastOppSeenObservedRef = useRef<{
    gameId: string | null;
    oppSeenTs: number;
    observedAtMs: number;
  }>({
    gameId: null,
    oppSeenTs: 0,
    observedAtMs: 0,
  });
  matchTicketIdRef.current = matchTicketId;

  const isOnlineSession = Boolean(onlineGame);
  const isUnlimitedTime = onlineGame
    ? onlineGame.initialSeconds === 0 || isUnlimitedTimeControl(onlineGame.timeControl)
    : isUnlimitedTimeControl(timeControl);

  // Prime salted client fingerprint & cancel any live matchmaking ticket on unmount or tab close
  // (Created waiting rooms stay open across host page refresh and auto-expire via 15m TTL or Cancel button.)
  useEffect(() => {
    void getClientFingerprint();
    const cancelOnLeave = () => {
      if (matchTicketIdRef.current) {
        void cancelMatchmakingTicket(matchTicketIdRef.current);
      }
    };
    window.addEventListener('pagehide', cancelOnLeave);
    return () => {
      window.removeEventListener('pagehide', cancelOnLeave);
      matchPollUnsubRef.current?.();
      matchPollUnsubRef.current = null;
      if (reelClearTimerRef.current) {
        window.clearTimeout(reelClearTimerRef.current);
        reelClearTimerRef.current = null;
      }
      cancelOnLeave();
    };
  }, []);

  const lastCustomFenRef = useRef<string | null>(null);
  const turnClockStartRef = useRef<number>(Date.now());
  const evalDelayTimerRef = useRef<number | null>(null);
  const handleBoardMoveRef = useRef<
    (from: Square, to: Square, promotion?: PieceSymbol, isRedo?: boolean) => Promise<void>
  >(async () => {});

  // Initialize a local/AI/AI-vs-AI match (with optional custom army composition or custom FEN position)
  const startOfflineMatch = useCallback(
    (
      nextMode: GameMode,
      tcStr: string,
      chosenColor: 'white' | 'black' | 'random' = 'white',
      customArmies?: { white: CustomArmyCounts; black: CustomArmyCounts } | null,
      initialMove?: { from: Square; to: Square; promotion?: PieceSymbol },
      customFen?: string,
    ) => {
      lastCustomFenRef.current = customFen ?? null;
      const tc = parseTimeControl(tcStr);
      const resolved: PieceColor = initialMove
        ? 'w'
        : chosenColor === 'random'
          ? Math.random() < 0.5
            ? 'w'
            : 'b'
          : chosenColor === 'white'
            ? 'w'
            : 'b';
      setOnlineGame(null);
      setActiveOnlineGameId(null);
      setMode(nextMode);
      setTimeControl(tc.label);

      if (customFen) {
        setCustomGame(null);
        const fresh = new Chess();
        try {
          fresh.load(customFen);
        } catch (err) {
          console.warn('Failed to load custom FEN:', err);
        }
        setChess(fresh);
        setEvalCp(evaluatePositionWhiteCp(fresh));
        const activeSide: PieceColor =
          chosenColor === 'random'
            ? fresh.turn()
            : chosenColor === 'black'
              ? 'b'
              : 'w';
        setHumanColor(activeSide);
        setOrientation(activeSide === 'w' ? 'white' : 'black');
      } else if (customArmies && !isStandardArmyConfig(customArmies.white, customArmies.black)) {
        setHumanColor(resolved);
        setOrientation(resolved === 'w' ? 'white' : 'black');
        const nextCustom = createCustomGame(customArmies.white, customArmies.black);
        setCustomGame(nextCustom);
        setChess(new Chess());
        setEvalCp(evaluateCustomPositionWhiteCp(nextCustom));
      } else {
        setHumanColor(resolved);
        setOrientation(resolved === 'w' ? 'white' : 'black');
        setCustomGame(null);
        const fresh = new Chess();
        if (initialMove) {
          try {
            const mv = fresh.move({
              from: initialMove.from,
              to: initialMove.to,
              promotion: initialMove.promotion,
            });
            if (mv) {
              if (mv.captured) chessSound.playCapture();
              else chessSound.playMove();
            }
          } catch {
            // Ignore invalid initial move
          }
        }
        setChess(fresh);
        setEvalCp(evaluatePositionWhiteCp(fresh));
      }

      setWhiteTimeMs(tc.initialSeconds * 1000);
      setBlackTimeMs(tc.initialSeconds * 1000);
      turnClockStartRef.current = Date.now();
      setManualResult(null);
      setThinking(false);
      setMateIn(null);
      setHintMove(null);
      setQueuedPremove(null);
      setRedoStack([]);
      setReelMoveBadge(null);
      setReelTextPop(null);
      setPostMatchReport(null);
      postMatchAnalyzedKeyRef.current = null;
      if (reelClearTimerRef.current) {
        window.clearTimeout(reelClearTimerRef.current);
        reelClearTimerRef.current = null;
      }
      setOfflineClockPaused(false);
      setAiVsAiRunning(nextMode === 'ai_vs_ai');
      setLocalChatMessages([
        {
          id: `start_${Date.now()}`,
          senderName: nextMode === 'ai' ? 'IND Bot' : nextMode === 'ai_vs_ai' ? 'Exhibition' : 'Match Room',
          text:
            nextMode === 'ai'
              ? 'Good luck! Use Takeback to rewind your move and mine.'
              : nextMode === 'ai_vs_ai'
                ? 'Engines warmed up — live commentary enabled.'
                : 'Two-player match ready. Share notes or quick GG reactions here.',
          isBot: nextMode !== 'local',
        },
      ]);
      currentSessionIdRef.current = `local_${Date.now()}`;
      setView('playing');
    },
    [setActiveOnlineGameId],
  );

  const currentReelContext = useMemo(
    () =>
      onlineGame?.rated
        ? ('online_rated' as const)
        : mode === 'online' || mode === 'friend'
          ? ('online_casual' as const)
          : mode === 'ai'
            ? ('computer' as const)
            : ('local' as const),
    [onlineGame?.rated, mode],
  );
  const isReelActiveNow = isReelModeActiveForContext(prefs.reelMode, currentReelContext);

  const triggerLiveReelFeedback = useCallback(
    (input: {
      san: string;
      to: string;
      pieceMoved: string;
      capturedPiece?: string;
      isCheck?: boolean;
      isCheckmate?: boolean;
      moveKey: string;
    }) => {
      if (!isReelActiveNow) return;
      const fx = buildLiveReelFeedbackForMove(input);
      if (!fx.moveBadge && !fx.textPop) return;
      if (reelClearTimerRef.current) {
        window.clearTimeout(reelClearTimerRef.current);
      }
      setReelMoveBadge(fx.moveBadge);
      setReelTextPop(fx.textPop);
      const timing = getReelSpeedTiming(prefs.reelSpeed);
      reelClearTimerRef.current = window.setTimeout(() => {
        setReelMoveBadge(null);
        setReelTextPop(null);
        reelClearTimerRef.current = null;
      }, timing.textPopMs + 260);
    },
    [isReelActiveNow, prefs.reelSpeed],
  );

  const handleEnterFullScreenPassAndPlay = useCallback(() => {
    setIsFullScreenPassAndPlay(true);
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {
      // Ignored - fallback via fixed overlay
    }
  }, []);

  const handleExitFullScreenPassAndPlay = useCallback(() => {
    setIsFullScreenPassAndPlay(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {
      // Ignored
    }
  }, []);

  // Track 1v1 rematch series score & win streak per opponent across completed online games
  useEffect(() => {
    if (!onlineGame || onlineGame.status !== 'completed' || !profile) return;
    if (onlineGame.result !== '1-0' && onlineGame.result !== '0-1' && onlineGame.result !== '1/2-1/2') return;
    const isWhite = onlineGame.whiteUid === profile.uid;
    const isBlack = onlineGame.blackUid === profile.uid;
    if (!isWhite && !isBlack) return;
    const oppUid = isWhite ? onlineGame.blackUid : onlineGame.whiteUid;
    if (!oppUid || oppUid === profile.uid) return;
    if (recordedSeriesGameIdRef.current === onlineGame.id) return;
    recordedSeriesGameIdRef.current = onlineGame.id;

    const outcome: 'win' | 'loss' | 'draw' =
      onlineGame.result === '1/2-1/2'
        ? 'draw'
        : (isWhite && onlineGame.result === '1-0') || (isBlack && onlineGame.result === '0-1')
          ? 'win'
          : 'loss';

    setRematchSeries((prev) => {
      const next = recordRematchSeriesOutcome(prev, oppUid, outcome);
      try {
        localStorage.setItem('indchess_rematch_series_v1', JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, [onlineGame, profile]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && isFullScreenPassAndPlay) {
        setIsFullScreenPassAndPlay(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isFullScreenPassAndPlay]);

  // Handle launch shortcuts from HomePage or URL ?join=CODE / /join/CODE / #join=CODE
  useEffect(() => {
    if (!launchConfig) return;
    if (launchConfig.timeControl) {
      setTimeControl(launchConfig.timeControl);
    }
    if (launchConfig.joinCode) {
      const code = normalizeRoomCode(launchConfig.joinCode);
      setMode('friend');
      setView('lobby');
      setJoinCodeInput(code);
      setPendingAutoJoinCode(code);
      if (!authLoading && !profile) {
        notify(`Room code ${code} ready — sign in with Google to join.`, 'info');
      }
    } else if (launchConfig.spectateGameId) {
      setActiveOnlineGameId(launchConfig.spectateGameId);
      setMode('online');
      setView('playing');
    } else if (launchConfig.openCustom) {
      setCustomModalOpen(true);
      setView('lobby');
    } else if (launchConfig.mode === 'ai' || launchConfig.mode === 'local' || launchConfig.mode === 'ai_vs_ai') {
      startOfflineMatch(
        launchConfig.mode,
        launchConfig.timeControl ?? timeControl,
        colorChoice,
        null,
        launchConfig.initialMove,
      );
    } else {
      setMode(launchConfig.mode);
      setView('lobby');
    }
    onClearLaunch();
  }, [
    launchConfig,
    onClearLaunch,
    startOfflineMatch,
    timeControl,
    colorChoice,
    setActiveOnlineGameId,
    authLoading,
    profile,
    notify,
  ]);

  // Auto-join pending room code once auth & profile are ready
  useEffect(() => {
    if (authLoading || !profile || !pendingAutoJoinCode) return;
    const code = normalizeRoomCode(pendingAutoJoinCode);
    setPendingAutoJoinCode(null);
    try {
      window.sessionStorage.removeItem('ind_pending_join_code');
    } catch {
      // Ignore storage errors
    }
    setRoomActionBusy(true);
    setJoiningByCode(true);
    setJoiningRoomCode(code);
    void joinRoomByCode(code, profile)
      .then((gid) => {
        setJoinCodeInput('');
        setJoinPromptState(null);
        setActiveOnlineGameId(gid);
        notify(`Joined room ${code}!`, 'success');
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Unable to join room.';
        const isOwnRoom = err instanceof RoomJoinError && err.code === 'OWN_ROOM';
        notify(msg, isOwnRoom ? 'info' : 'error');
        if (
          err instanceof RoomJoinError &&
          err.gameId &&
          (err.code === 'ALREADY_IN_ROOM' || err.code === 'OWN_ROOM')
        ) {
          setJoinPromptState({
            type: err.code === 'OWN_ROOM' ? 'own_room' : 'already_in_room',
            message: msg,
            targetCode: code,
            existingGameId: err.gameId,
            existingRoomCode: err.roomCode || code,
          });
        }
      })
      .finally(() => {
        setJoiningByCode(false);
        setJoiningRoomCode(null);
        setRoomActionBusy(false);
      });
  }, [authLoading, profile, pendingAutoJoinCode, setActiveOnlineGameId, notify]);

  // Subscribe to active online Firestore game (only active game room uses realtime onSnapshot)
  useEffect(() => {
    setPostMatchReport(null);
    postMatchAnalyzedKeyRef.current = null;
    setAbandonTerminalFailed(false);
    abandonAttemptCountRef.current = 0;
    abandonRetryAfterRef.current = 0;
    abandonClaimInFlightRef.current = false;
    if (!activeOnlineGameId) {
      setOnlineGame(null);
      setChatMessages([]);
      return;
    }
    setView('playing');
    void getClientFingerprint();
    const unsubGame = subscribeToGame(
      activeOnlineGameId,
      (docData) => {
        setOnlineGame(docData);
        if (docData) {
          setMode(docData.mode);
          const nowLocal = Date.now();
          if (docData.status === 'active') {
            if (matchActivatedAtRef.current.gameId !== docData.id) {
              matchActivatedAtRef.current = { gameId: docData.id, atMs: nowLocal };
            }
            const mySideNow = profile
              ? docData.whiteUid === profile.uid
                ? 'w'
                : docData.blackUid === profile.uid
                  ? 'b'
                  : null
              : null;
            if (mySideNow) {
              const oppSeenTs = timestampToMs(
                mySideNow === 'w' ? docData.blackLastSeenAt : docData.whiteLastSeenAt,
              );
              const prevObs = lastOppSeenObservedRef.current;
              if (prevObs.gameId !== docData.id || oppSeenTs !== prevObs.oppSeenTs) {
                lastOppSeenObservedRef.current = {
                  gameId: docData.id,
                  oppSeenTs,
                  observedAtMs: nowLocal,
                };
              }
            }
          }
          const nowServer = getEstimatedServerNowMs();
          const computed = computeServerClockRemaining({
            whiteTimeMs: docData.whiteTimeMs,
            blackTimeMs: docData.blackTimeMs,
            turn: docData.turn,
            turnStartedAtMs: timestampToMs(docData.turnStartedAt || docData.updatedAt),
            nowMs: nowServer,
            isActive: docData.status === 'active',
            moveCount: docData.moveCount,
            isUnlimited: docData.initialSeconds === 0,
          });
          setWhiteTimeMs(computed.whiteMs);
          setBlackTimeMs(computed.blackMs);
          setClockNowMs(nowServer);
          const currentMe = profileRef.current;
          if (currentMe && docData.blackUid === currentMe.uid) {
            setOrientation('black');
          } else if (currentMe && docData.whiteUid === currentMe.uid) {
            setOrientation('white');
          }
        }
      },
      (err) => {
        notify(
          err instanceof Error ? err.message : 'Unable to sync live room state.',
          'error',
        );
      },
    );
    return () => {
      unsubGame();
    };
  }, [activeOnlineGameId, profile?.uid, notify]);

  // Subscribe to match chat ONLY after game doc confirms caller is participant or room is public
  const canReadOnlineChat = Boolean(
    onlineGame &&
      (onlineGame.visibility === 'public' ||
        (profile?.uid && onlineGame.participantUids.includes(profile.uid))),
  );
  useEffect(() => {
    if (!onlineGame?.id || !canReadOnlineChat) {
      setChatMessages([]);
      setPendingChatMessages([]);
      return;
    }
    const unsubMsg = subscribeToGameMessages(
      onlineGame.id,
      (msgs) => {
        setChatMessages(msgs);
        setPendingChatMessages((prev) =>
          prev.filter(
            (p) => !msgs.some((m) => m.senderUid === p.senderUid && m.text === p.text),
          ),
        );
      },
      (err) => {
        notify(
          err instanceof Error ? err.message : 'Unable to sync match chat.',
          'error',
        );
      },
    );
    return () => {
      unsubMsg();
    };
  }, [onlineGame?.id, canReadOnlineChat, notify]);

  // Clear optimistic online move once server state catches up or match changes
  useEffect(() => {
    if (!optimisticOnlineMove) return;
    if (
      !onlineGame ||
      onlineGame.id !== optimisticOnlineMove.gameId ||
      onlineGame.status !== 'active' ||
      onlineGame.moveCount > optimisticOnlineMove.baseMoveCount
    ) {
      setOptimisticOnlineMove(null);
    }
  }, [onlineGame, optimisticOnlineMove]);

  const displayedOnlineChat = useMemo(() => {
    if (!onlineGame) return [];
    return pendingChatMessages.length > 0
      ? [...chatMessages, ...pendingChatMessages]
      : chatMessages;
  }, [onlineGame, chatMessages, pendingChatMessages]);

  // Always keep newest chat message visible
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [displayedOnlineChat.length, localChatMessages.length]);

  // 5-second serverTimestamp heartbeat while participating in an active online game (paused while offline)
  useEffect(() => {
    if (!onlineGame || !profile || onlineGame.status !== 'active' || !isNetworkOnline) return;
    const mySide: PieceColor | null =
      onlineGame.whiteUid === profile.uid
        ? 'w'
        : onlineGame.blackUid === profile.uid
          ? 'b'
          : null;
    if (!mySide) return;

    const gameId = onlineGame.id;
    const sendHeartbeat = () => {
      void sendOnlineHeartbeat(gameId, mySide).then((status) => {
        if (status === 'permission_denied' && !heartbeatWarnedRef.current.has(gameId)) {
          heartbeatWarnedRef.current.add(gameId);
          console.warn('[PlayPage] Presence heartbeat permission denied for room:', gameId);
        }
      });
    };

    sendHeartbeat();
    const beat = window.setInterval(() => {
      if (navigator.onLine) {
        sendHeartbeat();
      }
    }, 5000);
    return () => window.clearInterval(beat);
  }, [
    onlineGame?.id,
    onlineGame?.status,
    onlineGame?.whiteUid,
    onlineGame?.blackUid,
    profile?.uid,
    isNetworkOnline,
  ]);

  // Apply ELO update strictly ONCE via Firestore transaction when an online game finishes
  useEffect(() => {
    if (!onlineGame || !profile) return;
    if (onlineGame.status !== 'completed' || onlineGame.result === '*') return;
    if (!onlineGame.participantUids.includes(profile.uid)) return;
    if (onlineStatsAppliedRef.current.has(onlineGame.id)) return;
    onlineStatsAppliedRef.current.add(onlineGame.id);
    clearActiveOnlineGameSession();

    const amWhite = onlineGame.whiteUid === profile.uid;
    const outcome: 'win' | 'loss' | 'draw' =
      onlineGame.result === '1/2-1/2'
        ? 'draw'
        : (onlineGame.result === '1-0' && amWhite) || (onlineGame.result === '0-1' && !amWhite)
          ? 'win'
          : 'loss';
    const delta = onlineGame.rated ? (amWhite ? onlineGame.ratingDeltaWhite : onlineGame.ratingDeltaBlack) : 0;

    chessSound.playGameOver(outcome === 'win', onlineGame.resultReason);
    grantReward(
      outcome === 'win'
        ? { coins: 30, gems: 5, exp: 55 }
        : outcome === 'draw'
          ? { coins: 14, gems: 2, exp: 35 }
          : { coins: 6, gems: 1, exp: 20 },
    );
    recordQuestEvent('match_played');
    saveLocalGame({
      id: onlineGame.id,
      mode: onlineGame.mode,
      whiteName: onlineGame.whiteName,
      blackName: onlineGame.blackName,
      timeControl: onlineGame.timeControl,
      result: onlineGame.result,
      resultReason: onlineGame.resultReason,
      pgn: onlineGame.pgn,
      fen: onlineGame.fen,
      moveCount: onlineGame.moveCount,
      ratingDelta: delta,
      dateIso: new Date().toISOString(),
    });

    if (onlineGame.rated) {
      void applyOwnCompletedGameStats(onlineGame, profile.uid)
        .then((res) => {
          if (res.applied) {
            return refreshProfile();
          }
          return undefined;
        })
        .catch(() => {});
    }
  }, [onlineGame, profile, saveLocalGame, refreshProfile, grantReward, recordQuestEvent]);

  // Active board instance (either synced online game with instant optimistic move or local chess state)
  const displayChess = useMemo(() => {
    if (!onlineGame) return chess;
    const g = new Chess();
    const useOptimistic =
      optimisticOnlineMove &&
      optimisticOnlineMove.gameId === onlineGame.id &&
      optimisticOnlineMove.baseMoveCount === onlineGame.moveCount;
    const pgnSource = useOptimistic ? optimisticOnlineMove.pgn : onlineGame.pgn;
    const fenSource = useOptimistic ? optimisticOnlineMove.fen : onlineGame.fen;
    if (pgnSource) {
      try {
        g.loadPgn(pgnSource);
        return g;
      } catch {
        // Fallback to FEN
      }
    }
    g.load(fenSource);
    return g;
  }, [onlineGame, optimisticOnlineMove, chess]);

  // Play crisp move/capture/castle/check sound + Reel pop when online moveCount advances
  useEffect(() => {
    if (!onlineGame) {
      prevOnlineMoveRef.current = { gameId: null, moveCount: 0 };
      return;
    }
    const prev = prevOnlineMoveRef.current;
    if (prev.gameId !== onlineGame.id) {
      prevOnlineMoveRef.current = { gameId: onlineGame.id, moveCount: onlineGame.moveCount };
      return;
    }
    if (onlineGame.moveCount > prev.moveCount) {
      prevOnlineMoveRef.current = { gameId: onlineGame.id, moveCount: onlineGame.moveCount };
      const lastMv = displayChess.history({ verbose: true }).at(-1);
      if (onlineGame.status !== 'completed') {
        if (displayChess.inCheck()) chessSound.playCheck();
        else if (lastMv?.captured) chessSound.playCapture();
        else if (lastMv?.san.startsWith('O-O')) chessSound.playCastle();
        else chessSound.playMove();
      } else if (lastMv?.captured) {
        chessSound.playCapture();
      }
      if (lastMv) {
        triggerLiveReelFeedback({
          san: lastMv.san,
          to: lastMv.to,
          pieceMoved: lastMv.piece,
          capturedPiece: lastMv.captured,
          isCheck: displayChess.inCheck(),
          isCheckmate: displayChess.isCheckmate(),
          moveKey: `online-${onlineGame.id}-${onlineGame.moveCount}`,
        });
      }
    }
  }, [onlineGame?.id, onlineGame?.moveCount, onlineGame?.status, displayChess, triggerLiveReelFeedback]);

  // Load open public waiting rooms & live public games when visiting Play a Friend lobby
  const loadPublicWaitingRooms = useCallback(async () => {
    setLoadingPublicRooms(true);
    try {
      const [rooms, live] = await Promise.all([
        fetchOpenWaitingRooms(profile?.uid),
        fetchLivePublicGames().catch(() => []),
      ]);
      setOpenPublicRooms(rooms);
      setLivePublicGames(live);
    } finally {
      setLoadingPublicRooms(false);
    }
  }, [profile?.uid]);

  useEffect(() => {
    if (view === 'lobby' && mode === 'friend') {
      void loadPublicWaitingRooms();
    }
  }, [view, mode, loadPublicWaitingRooms]);

  const activeTurn: PieceColor = customGame ? customGame.turn : displayChess.turn();

  const moveHistory = useMemo(
    () => (customGame ? customGame.history.map((m) => m.san) : displayChess.history()),
    [customGame, displayChess],
  );
  const verboseHistory = displayChess.history({ verbose: true });
  const lastVerbose = verboseHistory.at(-1);
  const lastCustomMove = customGame?.history.at(-1);
  const lastMove = useMemo(() => {
    if (customGame) {
      return lastCustomMove ? { from: lastCustomMove.from, to: lastCustomMove.to } : null;
    }
    if (
      optimisticOnlineMove &&
      onlineGame &&
      optimisticOnlineMove.gameId === onlineGame.id &&
      optimisticOnlineMove.baseMoveCount === onlineGame.moveCount
    ) {
      return { from: optimisticOnlineMove.from, to: optimisticOnlineMove.to };
    }
    if (lastVerbose) {
      return { from: lastVerbose.from, to: lastVerbose.to };
    }
    if (onlineGame?.lastMoveUci) {
      return {
        from: onlineGame.lastMoveUci.slice(0, 2),
        to: onlineGame.lastMoveUci.slice(2, 4),
      };
    }
    return null;
  }, [customGame, lastCustomMove, optimisticOnlineMove, onlineGame, lastVerbose]);

  const isGameOver = onlineGame
    ? onlineGame.status === 'completed' || onlineGame.status === 'aborted'
    : customGame
      ? Boolean(manualResult) || customGame.result !== '*'
      : Boolean(manualResult) || chess.isGameOver();

  // Compute human-readable status and result
  const gameResult = useMemo((): { result: '*' | '1-0' | '0-1' | '1/2-1/2'; label: string; reason: string } => {
    if (onlineGame) {
      if (onlineGame.status === 'waiting') {
        return { result: '*', label: 'Waiting for opponent to join', reason: '' };
      }
      if (onlineGame.status === 'completed') {
        const who =
          onlineGame.result === '1-0'
            ? `${onlineGame.whiteName} won`
            : onlineGame.result === '0-1'
              ? `${onlineGame.blackName} won`
              : 'Draw';
        return {
          result: onlineGame.result,
          label: `${who} · ${onlineGame.resultReason.replace('_', ' ')}`,
          reason: onlineGame.resultReason,
        };
      }
      if (onlineGame.status === 'aborted') {
        return { result: '*', label: 'Game aborted', reason: 'aborted' };
      }
      return {
        result: '*',
        label: displayChess.inCheck()
          ? `${displayChess.turn() === 'w' ? 'White' : 'Black'} in check`
          : `${displayChess.turn() === 'w' ? 'White' : 'Black'} to move`,
        reason: '',
      };
    }

    if (manualResult) {
      const winner = manualResult.result === '1-0' ? 'White wins' : manualResult.result === '0-1' ? 'Black wins' : 'Draw';
      return { result: manualResult.result, label: `${winner} · ${manualResult.reason}`, reason: manualResult.reason };
    }

    if (customGame) {
      if (customGame.result !== '*') {
        const who = customGame.result === '1-0' ? 'White wins' : customGame.result === '0-1' ? 'Black wins' : 'Draw';
        const reasonLabel =
          customGame.resultReason === 'all_kings_captured'
            ? 'all enemy kings captured'
            : customGame.resultReason === 'king_captured'
              ? 'king captured'
              : customGame.resultReason.replace('_', ' ');
        return {
          result: customGame.result,
          label: `${who} · ${reasonLabel}`,
          reason: customGame.resultReason,
        };
      }
      const wKings = countKingsOnBoard(customGame.board, 'w');
      const bKings = countKingsOnBoard(customGame.board, 'b');
      const attacked = getAttackedKingSquares(customGame, customGame.turn);
      const turnText = customGame.turn === 'w' ? 'White' : 'Black';
      const kingStatus = customGame.startingMultiKing ? ` · ♔${wKings} vs ♚${bKings}` : '';
      return {
        result: '*',
        label:
          attacked.length > 0
            ? `${turnText} king under attack${kingStatus}`
            : `${turnText} to move${kingStatus}`,
        reason: '',
      };
    }

    if (chess.isCheckmate()) {
      const w = chess.turn() === 'w' ? 'Black' : 'White';
      return {
        result: chess.turn() === 'w' ? '0-1' : '1-0',
        label: `Checkmate · ${w} wins`,
        reason: 'checkmate',
      };
    }
    if (chess.isStalemate()) return { result: '1/2-1/2', label: 'Draw · stalemate', reason: 'stalemate' };
    if (chess.isThreefoldRepetition()) return { result: '1/2-1/2', label: 'Draw · threefold repetition', reason: 'repetition' };
    if (chess.isInsufficientMaterial()) return { result: '1/2-1/2', label: 'Draw · insufficient material', reason: 'insufficient' };
    if (chess.isDraw()) return { result: '1/2-1/2', label: 'Draw · 50-move rule', reason: 'fifty_move' };
    if (chess.inCheck()) {
      return { result: '*', label: `${chess.turn() === 'w' ? 'White' : 'Black'} is in check`, reason: '' };
    }
    return { result: '*', label: `${chess.turn() === 'w' ? 'White' : 'Black'} to move`, reason: '' };
  }, [onlineGame, manualResult, customGame, chess, displayChess]);

  // Active bot ELO, personality, and label (adaptive by default, or named bot override)
  const selectedBot = useMemo(() => getBotPersonalityById(selectedBotId), [selectedBotId]);
  const activeBotPersonality = adaptiveBotEnabled
    ? getDefaultBotForDifficulty(adaptiveBot.difficulty)
    : selectedBot;
  const activeBotElo = adaptiveBotEnabled ? adaptiveBot.targetElo : selectedBot.elo;
  const activeBotDifficulty: AiDifficulty = adaptiveBotEnabled
    ? adaptiveBot.difficulty
    : selectedBot.difficulty;
  const activeBotName = adaptiveBotEnabled
    ? `${activeBotPersonality.name} (${adaptiveBot.targetElo})`
    : `${selectedBot.name} · ${selectedBot.title}`;

  const boardIsCheck = useMemo(() => {
    if (isGameOver) return false;
    if (customGame) return getAttackedKingSquares(customGame, customGame.turn).length > 0;
    return displayChess.inCheck();
  }, [isGameOver, customGame, displayChess]);

  const boardResultBanner = useMemo<BoardGameOverBanner | null>(() => {
    if (!isGameOver || gameResult.result === '*') return null;
    const reason = gameResult.reason;
    const badge =
      reason === 'checkmate'
        ? 'Checkmate'
        : reason === 'stalemate'
          ? 'Stalemate'
          : reason === 'repetition' || reason === 'insufficient' || reason === 'fifty_move' || reason === 'draw'
            ? 'Draw'
            : reason === 'timeout'
              ? 'Time Out'
              : reason === 'resignation'
                ? 'Resigned'
                : reason === 'abandoned'
                  ? 'Opponent Left'
                  : reason === 'all_kings_captured' || reason === 'king_captured'
                    ? 'King Captured'
                    : 'Match Over';

    const title =
      gameResult.result === '1/2-1/2'
        ? 'Game Drawn'
        : onlineGame
          ? gameResult.result === '1-0'
            ? `${onlineGame.whiteName} Wins`
            : `${onlineGame.blackName} Wins`
          : gameResult.result === '1-0'
            ? 'White Wins'
            : 'Black Wins';

    return {
      result: gameResult.result,
      badge,
      title,
      subtitle: `${gameResult.result} · ${gameResult.label}`,
    };
  }, [isGameOver, gameResult, onlineGame]);

  // Persist completed offline games automatically & update adaptive bot win/loss streak
  useEffect(() => {
    if (isOnlineSession || !isGameOver || gameResult.result === '*') return;
    const sid = currentSessionIdRef.current;
    if (savedGameIdsRef.current.has(sid)) return;
    savedGameIdsRef.current.add(sid);

    const whiteName =
      mode === 'ai'
        ? humanColor === 'w'
          ? profile?.username || 'You'
          : activeBotName
        : mode === 'ai_vs_ai'
          ? `Engine (${aiWhiteLevel})`
          : 'White';
    const blackName =
      mode === 'ai'
        ? humanColor === 'b'
          ? profile?.username || 'You'
          : activeBotName
        : mode === 'ai_vs_ai'
          ? `Engine (${aiBlackLevel})`
          : 'Black';

    const recordFen = customGame ? customStateToFen(customGame) : chess.fen();
    const recordPgn = customGame ? customGameToPgn(customGame) : chess.pgn();
    const recordMoves = customGame ? customGame.history.length : chess.history().length;

    const rec = {
      id: sid,
      mode: customGame ? ('custom' as GameMode) : mode,
      whiteName,
      blackName,
      timeControl,
      result: gameResult.result,
      resultReason: gameResult.reason,
      pgn: recordPgn,
      fen: recordFen,
      moveCount: recordMoves,
      ratingDelta: 0,
      dateIso: new Date().toISOString(),
    };
    const isSubstantiveMatch = recordMoves >= 2;
    if (isSubstantiveMatch) {
      saveLocalGame(rec);
    }

    const userWon =
      (humanColor === 'w' && gameResult.result === '1-0') ||
      (humanColor === 'b' && gameResult.result === '0-1');
    const isDraw = gameResult.result === '1/2-1/2';
    chessSound.playGameOver(userWon, gameResult.reason);

    if (mode !== 'ai_vs_ai' && isSubstantiveMatch) {
      grantReward(
        userWon
          ? { coins: 22, gems: 3, exp: 45 }
          : isDraw
            ? { coins: 10, gems: 1, exp: 25 }
            : { coins: 4, gems: 0, exp: 15 },
      );
      recordQuestEvent('match_played');
    }

    // Update adaptive bot win/loss streak & bot ladder mastery after substantive standard AI games
    if (mode === 'ai' && !customGame && isSubstantiveMatch) {
      const outcome = isDraw ? 'draw' : userWon ? 'win' : 'loss';
      recordBotResult(outcome, activeBotElo);
      try {
        const nextMastery = recordBotMasteryOutcome(
          loadBotMasteryMap(),
          activeBotPersonality.id,
          outcome,
        );
        localStorage.setItem(BOT_MASTERY_KEY, JSON.stringify(nextMastery));
      } catch {
        // Ignore storage quota errors
      }
    }

    if (profile && !customGame && isSubstantiveMatch) {
      const tc = parseTimeControl(timeControl);
      void archiveFinishedSoloGame(profile, {
        mode,
        whiteName,
        blackName,
        timeControl: tc.label,
        initialSeconds: tc.initialSeconds,
        incrementSeconds: tc.incrementSeconds,
        fen: chess.fen(),
        pgn: chess.pgn(),
        moveCount: chess.history().length,
        result: gameResult.result,
        resultReason: gameResult.reason,
        playerIsWhite: humanColor === 'w',
      });
    }
  }, [
    isOnlineSession,
    isGameOver,
    gameResult,
    mode,
    humanColor,
    profile,
    activeBotName,
    activeBotElo,
    activeBotPersonality.id,
    aiWhiteLevel,
    aiBlackLevel,
    timeControl,
    chess,
    customGame,
    saveLocalGame,
    recordBotResult,
    grantReward,
    recordQuestEvent,
  ]);

  // Server-timestamp online clock + background-tab timeout claim + 20s disconnect ("Opponent left")
  useEffect(() => {
    if (view !== 'playing' || !onlineGame || onlineGame.status !== 'active') return;

    const syncOnlineTimers = () => {
      const currGame = onlineGameRef.current;
      const currProfile = profileRef.current;
      if (!currGame || currGame.status !== 'active') return;

      const nowServer = getEstimatedServerNowMs();
      setClockNowMs(nowServer);

      const computed = computeServerClockRemaining({
        whiteTimeMs: currGame.whiteTimeMs,
        blackTimeMs: currGame.blackTimeMs,
        turn: currGame.turn,
        turnStartedAtMs: timestampToMs(currGame.turnStartedAt || currGame.updatedAt),
        nowMs: nowServer,
        isActive: true,
        moveCount: currGame.moveCount,
        isUnlimited: currGame.initialSeconds === 0,
      });
      setWhiteTimeMs(computed.whiteMs);
      setBlackTimeMs(computed.blackMs);

      if (!currProfile || !isNetworkOnline) return;
      const mySide: PieceColor | null =
        currGame.whiteUid === currProfile.uid
          ? 'w'
          : currGame.blackUid === currProfile.uid
            ? 'b'
            : null;
      if (!mySide) return;

      // Auto-claim timeout once when active player flags (with 400ms clock skew buffer + retry throttle)
      const turnStartMs = timestampToMs(currGame.turnStartedAt || currGame.updatedAt);
      const activeTimeBudgetMs =
        currGame.turn === 'w' ? currGame.whiteTimeMs : currGame.blackTimeMs;
      const pastSkewBuffer =
        turnStartMs > 0 && nowServer >= turnStartMs + Math.max(0, activeTimeBudgetMs) + 400;

      if (
        computed.flaggedSide &&
        pastSkewBuffer &&
        currGame.initialSeconds > 0 &&
        currGame.moveCount > 0 &&
        Date.now() >= timeoutRetryAfterRef.current &&
        !timeoutClaimedRef.current.has(currGame.id)
      ) {
        timeoutClaimedRef.current.add(currGame.id);
        void claimOnlineTimeout(currGame.id, currProfile).then((claimed) => {
          if (!claimed) {
            timeoutRetryAfterRef.current = Date.now() + 1500;
            timeoutClaimedRef.current.delete(currGame.id);
          }
        });
      }

      // 20-second disconnect detection ("Opponent left") -> awards win once (monotonic local guard + move-0 start grace)
      const oppLastSeenMs = timestampToMs(
        mySide === 'w' ? currGame.blackLastSeenAt : currGame.whiteLastSeenAt,
      );
      const localNow = Date.now();
      const observedAt =
        lastOppSeenObservedRef.current.gameId === currGame.id
          ? lastOppSeenObservedRef.current.observedAtMs
          : localNow;
      const activatedAt =
        matchActivatedAtRef.current.gameId === currGame.id
          ? matchActivatedAtRef.current.atMs
          : localNow;
      const disconnect = evaluateDisconnectWithLocalObservation({
        opponentLastSeenAtMs: oppLastSeenMs,
        nowServerMs: nowServer,
        moveCount: currGame.moveCount,
        turnStartedAtMs: turnStartMs,
        localObservedIdleMs: localNow - observedAt,
        localMatchActiveElapsedMs: localNow - activatedAt,
        thresholdMs: DISCONNECT_TIMEOUT_MS,
      });

      const canAttemptClaim = shouldAttemptAbandonClaim({
        disconnected: disconnect.disconnected,
        effectiveElapsedMs: disconnect.elapsedMs,
        nowMs: localNow,
        retryAfterMs: abandonRetryAfterRef.current,
        inFlight: abandonClaimInFlightRef.current,
        attempts: abandonAttemptCountRef.current,
        terminalFailure: abandonTerminalFailed,
        thresholdMs: DISCONNECT_TIMEOUT_MS,
      });

      if (canAttemptClaim && !abandonClaimedRef.current.has(currGame.id)) {
        abandonClaimInFlightRef.current = true;
        void claimOnlineAbandonment(currGame.id, currProfile).then((outcome) => {
          abandonClaimInFlightRef.current = false;
          const res = resolveAbandonClaimAttemptResult({
            outcome,
            previousAttempts: abandonAttemptCountRef.current,
            nowMs: Date.now(),
          });
          abandonAttemptCountRef.current = res.attempts;
          abandonRetryAfterRef.current = res.retryAfterMs;
          if (res.done) {
            abandonClaimedRef.current.add(currGame.id);
            setAbandonTerminalFailed(false);
            notify('Opponent left. You win by abandonment.', 'success');
          } else if (res.terminalFailure) {
            setAbandonTerminalFailed(true);
            if (outcome === 'permission_denied') {
              console.warn('[PlayPage] Claim abandonment returned permission denied');
            }
          }
        });
      }
    };

    syncOnlineTimers();
    const timer = window.setInterval(syncOnlineTimers, 250);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncOnlineTimers();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [view, onlineGame?.id, onlineGame?.status, profile?.uid, isNetworkOnline, abandonTerminalFailed, notify]);

  // Reset turn clock timestamp when offline pause/play state changes
  const handleToggleOfflineClockPause = useCallback(() => {
    setOfflineClockPaused((prev) => {
      const nextPaused = !prev;
      if (nextPaused && !isUnlimitedTime && moveHistory.length > 0 && !isGameOver) {
        const elapsed = Math.max(0, Date.now() - turnClockStartRef.current);
        if (activeTurn === 'w') {
          setWhiteTimeMs((t) => Math.max(0, t - elapsed));
        } else {
          setBlackTimeMs((t) => Math.max(0, t - elapsed));
        }
      } else if (!nextPaused) {
        turnClockStartRef.current = Date.now();
      }
      return nextPaused;
    });
  }, [isUnlimitedTime, moveHistory.length, isGameOver, activeTurn]);

  const handleOfflineTimeout = useCallback((side: PieceColor) => {
    setManualResult((curr) =>
      curr ? curr : { result: side === 'w' ? '0-1' : '1-0', reason: 'timeout' },
    );
  }, []);

  // Clean up deferred eval timer on unmount
  useEffect(() => {
    return () => {
      if (evalDelayTimerRef.current) window.clearTimeout(evalDelayTimerRef.current);
    };
  }, []);

  // AI Engine Turn Execution (strictly in Web Worker; 180ms delay after user move so user piece lands first)
  useEffect(() => {
    if (view !== 'playing' || isOnlineSession || isGameOver) {
      setThinking(false);
      return;
    }
    const turnNow = customGame ? customGame.turn : chess.turn();
    const isAiTurn =
      (mode === 'ai' && turnNow !== humanColor) || (mode === 'ai_vs_ai' && aiVsAiRunning);
    if (!isAiTurn) {
      setThinking(false);
      return;
    }

    let cancelled = false;
    setThinking(true);
    const level =
      mode === 'ai_vs_ai' ? (turnNow === 'w' ? aiWhiteLevel : aiBlackLevel) : activeBotDifficulty;
    const thinkBudget =
      mode === 'ai_vs_ai'
        ? 350
        : adaptiveBotEnabled
          ? adaptiveBot.thinkTimeMs
          : aiThinkMs;
    const delayMs = mode === 'ai_vs_ai' ? 350 : 180;
    const searchOverrides =
      mode === 'ai'
        ? adaptiveBotEnabled
          ? {
              maxDepth: adaptiveBot.maxDepth,
              noiseCp: adaptiveBot.noiseCp,
              blunderRate: adaptiveBot.blunderRate,
              skipQuiescence: adaptiveBot.skipQuiescence,
              useBook: adaptiveBot.useBook,
              personalityId: activeBotPersonality.id,
            }
          : {
              personalityId: selectedBot.id,
            }
        : undefined;

    const timeout = window.setTimeout(async () => {
      try {
        if (customGame) {
          const pick = await engineClient.searchCustomMove(customGame, level, thinkBudget);
          if (cancelled || !pick) return;
          const applied = applyCustomMove(customGame, pick.move.from, pick.move.to, pick.move.promotion);
          if (applied) {
            const tc = parseTimeControl(timeControl);
            if (!tc.isUnlimited) {
              const elapsed = Math.max(0, Date.now() - turnClockStartRef.current);
              turnClockStartRef.current = Date.now();
              if (applied.move.color === 'w') {
                setWhiteTimeMs((t) => Math.max(0, t - elapsed) + tc.incrementSeconds * 1000);
              } else {
                setBlackTimeMs((t) => Math.max(0, t - elapsed) + tc.incrementSeconds * 1000);
              }
            }
            const nextAttacked = getAttackedKingSquares(applied.nextState, applied.nextState.turn);
            if (nextAttacked.length > 0) chessSound.playCheck();
            else if (applied.move.captured) chessSound.playCapture();
            else chessSound.playMove();

            setCustomGame(applied.nextState);
            triggerLiveReelFeedback({
              san: applied.move.san,
              to: applied.move.to,
              pieceMoved: applied.move.piece,
              capturedPiece: applied.move.captured,
              isCheck: nextAttacked.length > 0,
              isCheckmate: applied.nextState.result !== '*',
              moveKey: `ai-custom-${applied.nextState.history.length}`,
            });
            if (evalDelayTimerRef.current) window.clearTimeout(evalDelayTimerRef.current);
            evalDelayTimerRef.current = window.setTimeout(() => {
              setEvalCp(pick.evalCpWhite);
              setMateIn(null);
            }, 190);
            setHintMove(null);
          }
          return;
        }

        const res = await engineClient.searchBestMove(
          chess.fen(),
          level,
          thinkBudget,
          false,
          searchOverrides,
        );
        if (cancelled || !res) return;
        const next = new Chess();
        if (chess.pgn()) next.loadPgn(chess.pgn());
        else next.load(chess.fen());

        const applied = next.move({
          from: res.bestMoveUci.slice(0, 2),
          to: res.bestMoveUci.slice(2, 4),
          promotion: (res.bestMoveUci[4] as PieceSymbol | undefined) || undefined,
        });

        if (applied) {
          const tc = parseTimeControl(timeControl);
          if (!tc.isUnlimited) {
            const elapsed = Math.max(0, Date.now() - turnClockStartRef.current);
            turnClockStartRef.current = Date.now();
            if (applied.color === 'w') {
              setWhiteTimeMs((t) => Math.max(0, t - elapsed) + tc.incrementSeconds * 1000);
            } else {
              setBlackTimeMs((t) => Math.max(0, t - elapsed) + tc.incrementSeconds * 1000);
            }
          }
          if (!next.isGameOver()) {
            if (next.inCheck()) chessSound.playCheck();
            else if (applied.captured) chessSound.playCapture();
            else if (applied.san.startsWith('O-O')) chessSound.playCastle();
            else chessSound.playMove();
          } else if (applied.captured) {
            chessSound.playCapture();
          }

          setChess(next);
          setHintMove(null);
          triggerLiveReelFeedback({
            san: applied.san,
            to: applied.to,
            pieceMoved: applied.piece,
            capturedPiece: applied.captured,
            isCheck: next.inCheck(),
            isCheckmate: next.isCheckmate(),
            moveKey: `ai-std-${next.history().length}`,
          });
          if (evalDelayTimerRef.current) window.clearTimeout(evalDelayTimerRef.current);
          evalDelayTimerRef.current = window.setTimeout(() => {
            setEvalCp(res.evalCpWhite);
            setMateIn(res.mateIn);
          }, 190);
        }
      } finally {
        setThinking(false);
      }
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      setThinking(false);
    };
  }, [
    view,
    isOnlineSession,
    isGameOver,
    mode,
    chess,
    customGame,
    humanColor,
    aiVsAiRunning,
    aiWhiteLevel,
    aiBlackLevel,
    activeBotDifficulty,
    activeBotPersonality.id,
    selectedBot.id,
    adaptiveBotEnabled,
    adaptiveBot,
    aiThinkMs,
    timeControl,
    triggerLiveReelFeedback,
  ]);

  // Handle a player move on the board
  async function handleBoardMove(from: Square, to: Square, promotion?: PieceSymbol, isRedo = false) {
    setHintMove(null);
    if (!isRedo) setRedoStack([]);

    if (onlineGame) {
      if (!profile) return;
      if (onlineGame.status !== 'active') return;
      if (onlineMovePendingRef.current) return;
      const myColor: PieceColor | null =
        onlineGame.whiteUid === profile.uid
          ? 'w'
          : onlineGame.blackUid === profile.uid
            ? 'b'
            : null;
      if (!myColor || onlineGame.turn !== myColor) return;

      // Apply move optimistically on local board (0ms lag) before Firestore confirms
      const localCheck = new Chess();
      if (onlineGame.pgn) {
        try {
          localCheck.loadPgn(onlineGame.pgn);
        } catch {
          localCheck.load(onlineGame.fen);
        }
      } else {
        localCheck.load(onlineGame.fen);
      }
      const appliedLocal = localCheck.move({ from, to, promotion });
      if (!appliedLocal) return;

      const baseMoveCount = onlineGame.moveCount;
      prevOnlineMoveRef.current = { gameId: onlineGame.id, moveCount: baseMoveCount + 1 };
      setOptimisticOnlineMove({
        gameId: onlineGame.id,
        baseMoveCount,
        fen: localCheck.fen(),
        pgn: localCheck.pgn(),
        from,
        to,
      });

      if (onlineGame.status === 'active') {
        if (localCheck.inCheck()) chessSound.playCheck();
        else if (appliedLocal.captured) chessSound.playCapture();
        else if (appliedLocal.san.startsWith('O-O')) chessSound.playCastle();
        else chessSound.playMove();
      }
      triggerLiveReelFeedback({
        san: appliedLocal.san,
        to: appliedLocal.to,
        pieceMoved: appliedLocal.piece,
        capturedPiece: appliedLocal.captured,
        isCheck: localCheck.inCheck(),
        isCheckmate: localCheck.isCheckmate(),
        moveKey: `online-${onlineGame.id}-${baseMoveCount + 1}`,
      });

      onlineMovePendingRef.current = true;
      try {
        const ok = await submitOnlineMove(
          onlineGame.id,
          from,
          to,
          promotion,
          profile,
        );
        if (!ok) {
          setOptimisticOnlineMove((curr) =>
            curr && curr.gameId === onlineGame.id && curr.baseMoveCount === baseMoveCount
              ? null
              : curr,
          );
          prevOnlineMoveRef.current = { gameId: onlineGame.id, moveCount: baseMoveCount };
        }
      } catch (err) {
        setOptimisticOnlineMove((curr) =>
          curr && curr.gameId === onlineGame.id && curr.baseMoveCount === baseMoveCount
            ? null
            : curr,
        );
        prevOnlineMoveRef.current = { gameId: onlineGame.id, moveCount: baseMoveCount };
        notify(err instanceof Error ? err.message : 'Move could not be saved.', 'error');
      } finally {
        onlineMovePendingRef.current = false;
      }
      return;
    }

    // Offline (AI or Local 2-player, standard or custom army)
    if (isGameOver || thinking) return;
    if (mode === 'ai_vs_ai') return;

    if (customGame) {
      if (mode === 'ai' && customGame.turn !== humanColor) return;
      const applied = applyCustomMove(customGame, from, to, promotion);
      if (!applied) return;

      const tc = parseTimeControl(timeControl);
      if (!tc.isUnlimited) {
        const hadMoves = customGame.history.length > 0;
        const elapsed = hadMoves ? Math.max(0, Date.now() - turnClockStartRef.current) : 0;
        turnClockStartRef.current = Date.now();
        if (applied.move.color === 'w') {
          setWhiteTimeMs((t) => Math.max(0, t - elapsed) + tc.incrementSeconds * 1000);
        } else {
          setBlackTimeMs((t) => Math.max(0, t - elapsed) + tc.incrementSeconds * 1000);
        }
      }

      const nextAttacked = getAttackedKingSquares(applied.nextState, applied.nextState.turn);
      if (nextAttacked.length > 0) chessSound.playCheck();
      else if (applied.move.captured) chessSound.playCapture();
      else chessSound.playMove();

      setCustomGame(applied.nextState);
      triggerLiveReelFeedback({
        san: applied.move.san,
        to: applied.move.to,
        pieceMoved: applied.move.piece,
        capturedPiece: applied.move.captured,
        isCheck: nextAttacked.length > 0,
        isCheckmate: applied.nextState.result !== '*',
        moveKey: `user-custom-${applied.nextState.history.length}`,
      });
      if (mode !== 'ai') {
        if (evalDelayTimerRef.current) window.clearTimeout(evalDelayTimerRef.current);
        evalDelayTimerRef.current = window.setTimeout(() => {
          setEvalCp(evaluateCustomPositionWhiteCp(applied.nextState));
          setMateIn(null);
        }, 190);
      }

      if (mode === 'local' && autoFlipLocal) {
        setOrientation(applied.nextState.turn === 'w' ? 'white' : 'black');
      }
      return;
    }

    if (mode === 'ai' && chess.turn() !== humanColor) return;

    const next = new Chess();
    if (chess.pgn()) next.loadPgn(chess.pgn());
    else next.load(chess.fen());

    const applied = next.move({ from, to, promotion });
    if (!applied) return;

    const tc = parseTimeControl(timeControl);
    if (!tc.isUnlimited) {
      const hadMoves = chess.history().length > 0;
      const elapsed = hadMoves ? Math.max(0, Date.now() - turnClockStartRef.current) : 0;
      turnClockStartRef.current = Date.now();
      if (applied.color === 'w') {
        setWhiteTimeMs((t) => Math.max(0, t - elapsed) + tc.incrementSeconds * 1000);
      } else {
        setBlackTimeMs((t) => Math.max(0, t - elapsed) + tc.incrementSeconds * 1000);
      }
    }

    if (!next.isGameOver()) {
      if (next.inCheck()) chessSound.playCheck();
      else if (applied.captured) chessSound.playCapture();
      else if (applied.san.startsWith('O-O')) chessSound.playCastle();
      else chessSound.playMove();
    } else if (applied.captured) {
      chessSound.playCapture();
    }

    setChess(next);
    triggerLiveReelFeedback({
      san: applied.san,
      to: applied.to,
      pieceMoved: applied.piece,
      capturedPiece: applied.captured,
      isCheck: next.inCheck(),
      isCheckmate: next.isCheckmate(),
      moveKey: `user-std-${next.history().length}`,
    });
    if (mode !== 'ai') {
      if (evalDelayTimerRef.current) window.clearTimeout(evalDelayTimerRef.current);
      evalDelayTimerRef.current = window.setTimeout(() => {
        setEvalCp(evaluatePositionWhiteCp(next));
        setMateIn(null);
      }, 190);
    }

    if (mode === 'local' && autoFlipLocal) {
      setOrientation(next.turn() === 'w' ? 'white' : 'black');
    }
  }
  handleBoardMoveRef.current = handleBoardMove;

  const stableOnMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol) => {
      void handleBoardMoveRef.current(from, to, promotion);
    },
    [],
  );

  const boardFen = customGame ? customStateToFen(customGame) : displayChess.fen();

  const stableOnPlayAgain = useCallback(() => {
    if (!isOnlineSession) {
      startOfflineMatch(
        mode,
        timeControl,
        colorChoice,
        customGame ? { white: customGame.whiteArmy, black: customGame.blackArmy } : null,
      );
    } else if (profile && onlineGame) {
      void runGuardedOnlineAction(async () => {
        const created = await createRematchRoom(profile, onlineGame);
        setActiveOnlineGameId(created.gameId);
        notify(`Rematch room ${created.roomCode} created & opponent invited!`, 'success');
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnlineSession, mode, timeControl, colorChoice, customGame, profile, onlineGame]);

  const postMatchPlayers = useMemo(() => {
    if (onlineGame) {
      return {
        whiteName: onlineGame.whiteName,
        blackName: onlineGame.blackName,
        whiteCreatorVerified: Boolean(
          onlineGame.whiteUid === profile?.uid
            ? profile?.creatorTick
            : (onlineGame as { whiteCreatorTick?: boolean }).whiteCreatorTick,
        ),
        blackCreatorVerified: Boolean(
          onlineGame.blackUid === profile?.uid
            ? profile?.creatorTick
            : (onlineGame as { blackCreatorTick?: boolean }).blackCreatorTick,
        ),
      };
    }
    if (mode === 'ai') {
      return {
        whiteName: humanColor === 'w' ? profile?.username || 'You' : activeBotName,
        blackName: humanColor === 'b' ? profile?.username || 'You' : activeBotName,
        whiteCreatorVerified: humanColor === 'w' ? Boolean(profile?.creatorTick) : false,
        blackCreatorVerified: humanColor === 'b' ? Boolean(profile?.creatorTick) : false,
      };
    }
    if (mode === 'ai_vs_ai') {
      return {
        whiteName: `Engine (${aiWhiteLevel})`,
        blackName: `Engine (${aiBlackLevel})`,
        whiteCreatorVerified: false,
        blackCreatorVerified: false,
      };
    }
    return {
      whiteName: 'White',
      blackName: 'Black',
      whiteCreatorVerified: false,
      blackCreatorVerified: false,
    };
  }, [onlineGame, mode, humanColor, profile?.username, profile?.creatorTick, activeBotName, aiWhiteLevel, aiBlackLevel]);

  const buildAnalyzablePgn = useCallback(() => {
    if (customGame) {
      return !customGame.startingMultiKing && customGame.history.length > 0
        ? customGameToPgn(customGame)
        : '';
    }
    const raw = displayChess.pgn();
    if (!raw) return '';
    try {
      const g = new Chess();
      g.loadPgn(raw, { strict: false });
      const resolvedResult =
        gameResult.result !== '*'
          ? gameResult.result
          : g.isCheckmate()
            ? g.turn() === 'w'
              ? '0-1'
              : '1-0'
            : g.isDraw()
              ? '1/2-1/2'
              : '*';
      g.setHeader('White', postMatchPlayers.whiteName || 'White');
      g.setHeader('Black', postMatchPlayers.blackName || 'Black');
      g.setHeader('Result', resolvedResult);
      g.setHeader('TimeControl', onlineGame ? onlineGame.timeControl : timeControl);
      return g.pgn();
    } catch {
      return raw;
    }
  }, [customGame, displayChess, gameResult.result, postMatchPlayers, onlineGame, timeControl]);

  const stableOnAnalyzeGame = useMemo(() => {
    const pgn = buildAnalyzablePgn();
    return pgn ? () => openGameInAnalysis(pgn) : undefined;
  }, [buildAnalyzablePgn, openGameInAnalysis]);

  // Auto-run fast post-match analysis on finish so the Play screen shows the shareable Match Overview directly
  useEffect(() => {
    if (view !== 'playing' || !isGameOver || gameResult.result === '*' || customGame) {
      return;
    }
    const pgn = displayChess.pgn();
    const moveCount = displayChess.history().length;
    if (!pgn || moveCount === 0) {
      setPostMatchReport(null);
      return;
    }
    const matchKey = onlineGame
      ? `on_${onlineGame.id}_${onlineGame.moveCount}`
      : `${currentSessionIdRef.current}_${moveCount}`;
    if (postMatchAnalyzedKeyRef.current === matchKey) return;
    postMatchAnalyzedKeyRef.current = matchKey;

    let active = true;
    void engineClient
      .analyzePgn(pgn, 2)
      .then((report) => {
        if (active) setPostMatchReport(report);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [view, isGameOver, gameResult.result, customGame, displayChess, onlineGame]);

  const boardPostMatchSummary = useMemo<BoardPostMatchSummary | null>(() => {
    if (!postMatchReport) return null;
    return {
      whiteAccuracy: postMatchReport.whiteAccuracy,
      blackAccuracy: postMatchReport.blackAccuracy,
      bestCount: postMatchReport.countsTotal.brilliant + postMatchReport.countsTotal.best,
      excellentCount: postMatchReport.countsTotal.excellent,
      trickyCount: postMatchReport.countsTotal.tricky,
      blunderCount: postMatchReport.countsTotal.blunder,
    };
  }, [postMatchReport]);

  const handleLeaveMatch = useCallback(() => {
    setAiVsAiRunning(false);
    setThinking(false);
    if (onlineGame?.status === 'waiting' && profile && onlineGame.creatorUid === profile.uid) {
      void abortWaitingGame(onlineGame.id, onlineGame.roomCode, profile.uid);
    }
    setQueuedPremove(null);
    clearActiveOnlineGameSession();
    setActiveOnlineGameId(null);
    handleExitFullScreenPassAndPlay();
    setView('lobby');
  }, [onlineGame, profile, setActiveOnlineGameId, handleExitFullScreenPassAndPlay]);

  const handleShareOverview = useCallback(async () => {
    if (!postMatchReport) return;
    const text = buildMatchOverviewShareText({
      whiteName: postMatchPlayers.whiteName,
      blackName: postMatchPlayers.blackName,
      result: gameResult.result,
      resultReason: gameResult.reason,
      timeControl: onlineGame ? onlineGame.timeControl : timeControl,
      summary: postMatchReport,
    });
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `IND Chess · ${gameResult.result}`,
          text,
        });
        return;
      }
      await navigator.clipboard?.writeText(text);
      notify('Match overview copied! Share anywhere.', 'success');
    } catch {
      await navigator.clipboard?.writeText(text).catch(() => {});
      notify('Match overview copied to clipboard.', 'info');
    } finally {
      postMatchCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [postMatchReport, postMatchPlayers, gameResult.result, gameResult.reason, onlineGame, timeControl, notify]);

  async function handleHint() {
    if (isOnlineSession || isGameOver || thinking) return;
    const hintRes = requestPaidHint();
    if (!hintRes.ok) return;

    const requestedFen = customGame ? customStateToFen(customGame) : chess.fen();
    hintFenRef.current = requestedFen;
    setThinking(true);
    try {
      if (customGame) {
        const pick = await engineClient.searchCustomMove(customGame, 'Hard', 300);
        if (pick && hintFenRef.current === requestedFen) {
          setHintMove({ from: pick.move.from, to: pick.move.to });
          setEvalCp(pick.evalCpWhite);
          setMateIn(null);
          notify(`Engine suggestion: ${pick.move.san} (${dailyHintsStatus.hintsRemainingToday} hints left today)`, 'info');
        }
        return;
      }
      const res = await engineClient.searchBestMove(requestedFen, 'Hard', 500, true);
      if (res && hintFenRef.current === requestedFen) {
        setHintMove({ from: res.bestMoveUci.slice(0, 2), to: res.bestMoveUci.slice(2, 4) });
        setEvalCp(res.evalCpWhite);
        setMateIn(res.mateIn);
        notify(`Engine suggestion: ${res.bestMoveSan} (${dailyHintsStatus.hintsRemainingToday} hints left today)`, 'info');
      }
    } finally {
      setThinking(false);
    }
  }

  function handleUndo() {
    if (isOnlineSession || isGameOver || moveHistory.length === 0 || thinking) return;
    if (customGame) {
      let prev = undoCustomMove(customGame);
      if (mode === 'ai' && prev && prev.history.length > 0 && prev.turn !== humanColor) {
        prev = undoCustomMove(prev);
      }
      if (prev) {
        setCustomGame(prev);
        setManualResult(null);
        setHintMove(null);
        setQueuedPremove(null);
        setEvalCp(evaluateCustomPositionWhiteCp(prev));
        notify('Takeback applied.', 'info');
      }
      return;
    }

    const verboseHistory = chess.history({ verbose: true });
    const next = new Chess();
    if (chess.pgn()) next.loadPgn(chess.pgn());
    next.undo();
    const undoBoth = mode === 'ai' && next.history().length > 0 && next.turn() !== humanColor;
    if (undoBoth) {
      next.undo();
    }
    const moveToRedo = verboseHistory[verboseHistory.length - (undoBoth ? 2 : 1)];
    if (moveToRedo) {
      setRedoStack((prev) => [
        ...prev,
        {
          from: moveToRedo.from,
          to: moveToRedo.to,
          promotion: moveToRedo.promotion as PieceSymbol | undefined,
        },
      ]);
    }
    hintFenRef.current = '';
    setChess(next);
    setManualResult(null);
    setHintMove(null);
    setQueuedPremove(null);
    setEvalCp(evaluatePositionWhiteCp(next));
    if (mode === 'local' && autoFlipLocal) {
      setOrientation(next.turn() === 'w' ? 'white' : 'black');
    }
    notify('Takeback applied.', 'info');
  }

  const handleRedo = useCallback(() => {
    if (isOnlineSession || redoStack.length === 0 || thinking || isGameOver) return;
    const popped = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    void handleBoardMove(popped.from, popped.to, popped.promotion, true);
    notify('Move reapplied.', 'info');
  }, [isOnlineSession, redoStack, thinking, isGameOver, notify]);

  // Online Matchmaking Actions
  async function handleStartMatchmaking() {
    if (!profile) {
      notify('Sign in with Google to play online matches.', 'info');
      await handleGoogleLogin();
      return;
    }
    if (searchingOnline) return;
    setSearchingOnline(true);
    try {
      const res = await enterMatchmaking(profile, timeControl, rated);
      if (res.matchedGameId) {
        setSearchingOnline(false);
        setActiveOnlineGameId(res.matchedGameId);
        notify('Match found! Game started.', 'success');
      } else if (res.ticketId) {
        setMatchTicketId(res.ticketId);
        matchPollUnsubRef.current?.();
        matchPollUnsubRef.current = pollMatchmakingTicket(
          res.ticketId,
          (gid) => {
            matchPollUnsubRef.current?.();
            matchPollUnsubRef.current = null;
            setSearchingOnline(false);
            setMatchTicketId(null);
            setActiveOnlineGameId(gid);
            notify('Opponent found! Game started.', 'success');
          },
          { profile, timeControl, rated },
        );
      }
    } catch (err) {
      setSearchingOnline(false);
      notify(err instanceof Error ? err.message : 'Matchmaking failed.', 'error');
    }
  }

  async function handleCancelMatchmaking() {
    matchPollUnsubRef.current?.();
    matchPollUnsubRef.current = null;
    if (matchTicketId) {
      await cancelMatchmakingTicket(matchTicketId);
    }
    setMatchTicketId(null);
    setSearchingOnline(false);
  }

  // Cancel active search ticket if the user switches mode, time control, or rated toggle while queuing
  useEffect(() => {
    if (searchingOnline && (mode !== 'online' || view !== 'lobby')) {
      void handleCancelMatchmaking();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, view]);

  // Guarded single-flight runner for online end-of-game & draw actions (prevents double-click)
  async function runGuardedOnlineAction(fn: () => Promise<void>) {
    if (actionBusyRef.current) return;
    actionBusyRef.current = true;
    setActionBusy(true);
    try {
      await fn();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action could not be completed.', 'error');
    } finally {
      actionBusyRef.current = false;
      setActionBusy(false);
    }
  }

  async function handleCreateFriendRoom(customVisibility?: 'public' | 'private') {
    if (!profile) {
      notify('Sign in with Google to create online rooms.', 'info');
      await handleGoogleLogin();
      return;
    }
    if (roomActionBusy) return;
    setRoomActionBusy(true);
    setCreatingRoom(true);
    try {
      const { gameId, roomCode, reused } = await createOnlineRoom(profile, {
        mode: 'friend',
        colorChoice,
        timeControl,
        rated,
        visibility: customVisibility ?? roomVisibility,
      });
      setCustomModalOpen(false);
      setActiveOnlineGameId(gameId);
      notify(
        reused
          ? `You already have a waiting room: ${roomCode}. Share this code with your friend.`
          : `Room ${roomCode} created! Share the code with your friend.`,
        'success',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create room.', 'error');
    } finally {
      setCreatingRoom(false);
      setRoomActionBusy(false);
    }
  }

  async function attemptJoinRoom(
    rawCode: string,
    options?: { skipOpenRoomCheck?: boolean; source?: 'code' | 'public'; gameId?: string },
  ) {
    const normalized = normalizeRoomCode(rawCode);
    if (!profile) {
      if (isValidNormalizedRoomCode(normalized)) {
        setPendingAutoJoinCode(normalized);
        try {
          window.sessionStorage.setItem('ind_pending_join_code', normalized);
        } catch {
          // Ignore storage errors
        }
      }
      notify('Sign in with Google to join the room automatically.', 'info');
      await handleGoogleLogin();
      return;
    }
    if (roomActionBusy) return;
    setJoinPromptState(null);
    setRoomActionBusy(true);
    setJoiningByCode(options?.source !== 'public');
    setJoiningRoomCode(normalized || options?.gameId || null);
    try {
      if ((options?.gameId || isValidNormalizedRoomCode(normalized)) && !options?.skipOpenRoomCheck) {
        const openRoom = await findUserOpenWaitingRoom(profile.uid);
        if (openRoom) {
          const sameRoom =
            (options?.gameId && openRoom.id === options.gameId) ||
            (normalized && normalizeRoomCode(openRoom.roomCode) === normalized);
          if (sameRoom) {
            setJoinCodeInput('');
            setJoinPromptState(null);
            setActiveOnlineGameId(openRoom.id);
            notify(`Rejoined your waiting room (${openRoom.roomCode}). Waiting for opponent.`, 'info');
            return;
          }
          const msg = `You already have an active waiting room: ${openRoom.roomCode}.`;
          setJoinPromptState({
            type: 'open_other_room',
            message: msg,
            targetCode: normalized || openRoom.roomCode,
            targetGameId: options?.gameId,
            existingGameId: openRoom.id,
            existingRoomCode: openRoom.roomCode,
          });
          notify(msg, 'info');
          return;
        }
      }

      let gid: string;
      if (options?.gameId) {
        await joinWaitingGame(options.gameId, profile, {
          codeEntered: rawCode,
          codeNormalized: normalized,
        });
        gid = options.gameId;
      } else {
        gid = await joinRoomByCode(rawCode, profile);
      }
      setJoinCodeInput('');
      setJoinPromptState(null);
      setActiveOnlineGameId(gid);
      notify(`Joined room ${normalized || 'match'}!`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to join room.';
      const isOwnRoom = err instanceof RoomJoinError && err.code === 'OWN_ROOM';
      if (isOwnRoom) {
        const targetId = err.gameId || options?.gameId;
        if (targetId) {
          setJoinCodeInput('');
          setJoinPromptState(null);
          setActiveOnlineGameId(targetId);
          notify(msg, 'info');
          return;
        }
        setJoinPromptState({
          type: 'own_room',
          message: msg,
          targetCode: normalized,
          targetGameId: options?.gameId,
          existingGameId: err.gameId || '',
          existingRoomCode: err.roomCode || normalized,
        });
        notify(msg, 'info');
      } else {
        notify(msg, 'error');
        if (
          err instanceof RoomJoinError &&
          err.gameId &&
          err.code === 'ALREADY_IN_ROOM'
        ) {
          setJoinPromptState({
            type: 'already_in_room',
            message: msg,
            targetCode: normalized,
            targetGameId: options?.gameId,
            existingGameId: err.gameId,
            existingRoomCode: err.roomCode || normalized,
          });
        }
      }
    } finally {
      setJoiningByCode(false);
      setJoiningRoomCode(null);
      setRoomActionBusy(false);
    }
  }

  async function handleJoinRoomCode(e: React.FormEvent) {
    e.preventDefault();
    await attemptJoinRoom(joinCodeInput);
  }

  async function handleAbandonAndJoinNew() {
    if (!profile || !joinPromptState || roomActionBusy) return;
    const { existingGameId, existingRoomCode, targetCode, targetGameId } = joinPromptState;
    setRoomActionBusy(true);
    try {
      await abortWaitingGame(existingGameId, existingRoomCode, profile.uid);
      setJoinPromptState(null);
      let gid: string;
      if (targetGameId) {
        await joinWaitingGame(targetGameId, profile, {
          codeEntered: targetCode,
          codeNormalized: targetCode,
        });
        gid = targetGameId;
      } else {
        gid = await joinRoomByCode(targetCode, profile);
      }
      setJoinCodeInput('');
      setActiveOnlineGameId(gid);
      notify(`Joined room ${targetCode || 'match'}!`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to join room.';
      notify(msg, 'error');
    } finally {
      setRoomActionBusy(false);
    }
  }

  async function sendChatText(rawText: string) {
    const clean = rawText.trim().slice(0, 280);
    if (!clean) return;

    if (onlineGame) {
      if (!profile) {
        notify('Sign in to send messages in online rooms.', 'info');
        return;
      }
      const tempId = `pending_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const pendingMsg: GameChatMessage = {
        id: tempId,
        senderUid: profile.uid,
        senderName: profile.username,
        text: clean,
        createdAt: { seconds: Math.floor(Date.now() / 1000) },
      };
      setPendingChatMessages((prev) => [...prev.slice(-19), pendingMsg]);
      setChatInput('');
      try {
        await sendGameChatMessage(onlineGame.id, profile, clean);
      } catch (err) {
        setPendingChatMessages((prev) => prev.filter((m) => m.id !== tempId));
        setChatInput(clean);
        notify(err instanceof Error ? err.message : 'Could not send message.', 'error');
      }
      return;
    }

    const sender = profile?.username || (mode === 'local' ? 'Player' : 'You');
    const entry: LocalChatEntry = {
      id: `lc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderName: sender,
      text: clean,
    };
    setLocalChatMessages((prev) => [...prev.slice(-39), entry]);
    setChatInput('');

    if (mode === 'ai') {
      const reply = BOT_REPLIES[Math.floor(Math.random() * BOT_REPLIES.length)];
      window.setTimeout(() => {
        setLocalChatMessages((prev) => [
          ...prev.slice(-39),
          {
            id: `bot_${Date.now()}`,
            senderName: 'IND Bot',
            text: reply,
            isBot: true,
          },
        ]);
      }, 380);
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    await sendChatText(chatInput);
  }

  async function handleReportSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !onlineGame) return;
    const oppUid =
      onlineGame.whiteUid === profile.uid ? onlineGame.blackUid : onlineGame.whiteUid;
    try {
      await submitAbuseReport({
        reporterUid: profile.uid,
        reportedUid: oppUid,
        gameId: onlineGame.id,
        category: reportCategory,
        details: reportDetails,
      });
      setReportOpen(false);
      setReportDetails('');
      notify('Report submitted for moderation review.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Report failed.', 'error');
    }
  }

  function handleCopyPgn() {
    const pgn = customGame ? customGameToPgn(customGame) : displayChess.pgn();
    if (!pgn) return;
    void navigator.clipboard?.writeText(pgn);
    notify('Move record copied to clipboard.', 'success');
  }

  // Move pairs for notation list
  const movePairs = useMemo(() => {
    const rows: { num: number; white: string; black: string }[] = [];
    for (let i = 0; i < moveHistory.length; i += 2) {
      rows.push({
        num: i / 2 + 1,
        white: moveHistory[i],
        black: moveHistory[i + 1] ?? '',
      });
    }
    return rows;
  }, [moveHistory]);

  // Determine board interaction permissions
  const myOnlineColor: PieceColor | null =
    onlineGame && profile
      ? onlineGame.whiteUid === profile.uid
        ? 'w'
        : onlineGame.blackUid === profile.uid
          ? 'b'
          : null
      : null;

  const isSpectating = Boolean(onlineGame && !myOnlineColor);

  const oppDisconnectState = useMemo(() => {
    if (!onlineGame || onlineGame.status !== 'active' || !myOnlineColor) {
      return { disconnected: false, elapsedMs: 0, remainingSec: 20 };
    }
    const oppLastSeenMs = timestampToMs(
      myOnlineColor === 'w' ? onlineGame.blackLastSeenAt : onlineGame.whiteLastSeenAt,
    );
    const localNow = Date.now();
    const observedAt =
      lastOppSeenObservedRef.current.gameId === onlineGame.id
        ? lastOppSeenObservedRef.current.observedAtMs
        : localNow;
    const activatedAt =
      matchActivatedAtRef.current.gameId === onlineGame.id
        ? matchActivatedAtRef.current.atMs
        : localNow;
    return evaluateDisconnectWithLocalObservation({
      opponentLastSeenAtMs: oppLastSeenMs,
      nowServerMs: clockNowMs,
      moveCount: onlineGame.moveCount,
      turnStartedAtMs: timestampToMs(onlineGame.turnStartedAt || onlineGame.updatedAt),
      localObservedIdleMs: localNow - observedAt,
      localMatchActiveElapsedMs: localNow - activatedAt,
      thresholdMs: DISCONNECT_TIMEOUT_MS,
    });
  }, [onlineGame, myOnlineColor, clockNowMs]);

  const drawOfferState = useMemo(() => {
    if (!onlineGame || onlineGame.status !== 'active') {
      return { allowed: false, cooldownRemainingSec: 0 };
    }
    return canOfferDrawNow(
      onlineGame.drawOfferBy,
      timestampToMs(onlineGame.drawOfferAt),
      timestampToMs(onlineGame.createdAt),
      clockNowMs,
    );
  }, [onlineGame, clockNowMs]);

  const allowedColor: PieceColor | 'both' = onlineGame
    ? myOnlineColor ?? 'w'
    : mode === 'ai'
      ? humanColor
      : 'both';

  const boardInteractive = onlineGame
    ? onlineGame.status === 'active' && Boolean(myOnlineColor)
    : !isGameOver &&
      mode !== 'ai_vs_ai' &&
      (!thinking || (mode === 'ai' && activeTurn !== humanColor));

  const canPremoveOnline = Boolean(
    onlineGame && onlineGame.status === 'active' && myOnlineColor && !isGameOver,
  );
  const canPremoveAi = Boolean(
    !onlineGame && !customGame && mode === 'ai' && !isGameOver,
  );
  const canPremove = canPremoveOnline || canPremoveAi;

  // Clear queued premove when switching games or ending a match
  useEffect(() => {
    if (!canPremove) {
      setQueuedPremove(null);
    }
  }, [canPremove, onlineGame?.id]);

  // Execute queued premove the instant it becomes our turn in an active online match
  useEffect(() => {
    if (!queuedPremove || !onlineGame || !myOnlineColor) return;
    if (onlineGame.status !== 'active') {
      setQueuedPremove(null);
      return;
    }
    if (onlineGame.turn !== myOnlineColor || onlineMovePendingRef.current) return;
    const toPlay = tryValidatePremoveExecution(onlineGame.fen, queuedPremove, myOnlineColor);
    setQueuedPremove(null);
    if (toPlay) {
      void handleBoardMoveRef.current(toPlay.from, toPlay.to, toPlay.promotion);
    } else {
      notify('Queued premove cancelled — no longer legal.', 'info');
    }
  }, [queuedPremove, onlineGame?.id, onlineGame?.status, onlineGame?.turn, onlineGame?.fen, myOnlineColor, notify]);

  // Execute queued premove the instant the AI engine replies and it is our turn
  useEffect(() => {
    if (!queuedPremove || !canPremoveAi) return;
    if (thinking || activeTurn !== humanColor) return;
    const toPlay = tryValidatePremoveExecution(boardFen, queuedPremove, humanColor);
    setQueuedPremove(null);
    if (toPlay) {
      void handleBoardMoveRef.current(toPlay.from, toPlay.to, toPlay.promotion);
    } else {
      notify('Queued premove cancelled — no longer legal.', 'info');
    }
  }, [queuedPremove, canPremoveAi, thinking, activeTurn, boardFen, humanColor, notify]);

  const incomingRematchInvite = useMemo(
    () =>
      notifications.find(
        (n) => (n.type === 'rematch' || n.type === 'match_invite') && !n.read && Boolean(n.linkGameId),
      ) ?? null,
    [notifications],
  );

  const whiteKingsLeft = customGame ? countKingsOnBoard(customGame.board, 'w') : 1;
  const blackKingsLeft = customGame ? countKingsOnBoard(customGame.board, 'b') : 1;

  // Player banners (top vs bottom based on board orientation)
  const botSubtitle = adaptiveBotEnabled
    ? `${activeBotPersonality.styleTag} · ${adaptiveBot.streakStatus}`
    : `${selectedBot.elo} ELO · ${selectedBot.styleTag}`;

  const whiteIsCreator = onlineGame
    ? Boolean(
        onlineGame.whiteUid === profile?.uid
          ? profile?.creatorTick
          : (onlineGame as { whiteCreatorTick?: boolean }).whiteCreatorTick,
      )
    : Boolean(mode === 'ai' && humanColor === 'w' ? profile?.creatorTick : false);

  const blackIsCreator = onlineGame
    ? Boolean(
        onlineGame.blackUid === profile?.uid
          ? profile?.creatorTick
          : (onlineGame as { blackCreatorTick?: boolean }).blackCreatorTick,
      )
    : Boolean(mode === 'ai' && humanColor === 'b' ? profile?.creatorTick : false);

  const liveCapturedMaterial = useMemo(
    () => (customGame ? null : computeCapturedMaterial(boardFen)),
    [customGame, boardFen],
  );
  const liveOpeningMatch = useMemo(
    () => (customGame ? null : detectOpeningFromMoves(moveHistory)),
    [customGame, moveHistory],
  );

  const whiteBanner = onlineGame
    ? { color: 'w' as const, name: onlineGame.whiteName, sub: `${onlineGame.whiteRating} ELO`, time: whiteTimeMs, isTurn: activeTurn === 'w', isCreator: whiteIsCreator }
    : {
        color: 'w' as const,
        name:
          mode === 'ai'
            ? humanColor === 'w'
              ? profile?.username || 'You'
              : activeBotName
            : mode === 'ai_vs_ai'
              ? `White Engine (${aiWhiteLevel})`
              : 'White Player',
        sub: [
          mode === 'ai' && humanColor === 'b'
            ? botSubtitle
            : mode === 'ai_vs_ai'
              ? `~${DIFFICULTY_CONFIG[aiWhiteLevel].estimatedElo} ELO`
              : mode === 'ai'
                ? `${profile ? profile.rating : botStats.practiceElo} ELO · White`
                : 'White',
          customGame?.startingMultiKing ? `♔ ${whiteKingsLeft} king${whiteKingsLeft === 1 ? '' : 's'}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        time: whiteTimeMs,
        isTurn: activeTurn === 'w',
        isCreator: whiteIsCreator,
      };

  const blackBanner = onlineGame
    ? { color: 'b' as const, name: onlineGame.blackName, sub: `${onlineGame.blackRating} ELO`, time: blackTimeMs, isTurn: activeTurn === 'b', isCreator: blackIsCreator }
    : {
        color: 'b' as const,
        name:
          mode === 'ai'
            ? humanColor === 'b'
              ? profile?.username || 'You'
              : activeBotName
            : mode === 'ai_vs_ai'
              ? `Black Engine (${aiBlackLevel})`
              : 'Black Player',
        sub: [
          mode === 'ai' && humanColor === 'w'
            ? botSubtitle
            : mode === 'ai_vs_ai'
              ? `~${DIFFICULTY_CONFIG[aiBlackLevel].estimatedElo} ELO`
              : mode === 'ai'
                ? `${profile ? profile.rating : botStats.practiceElo} ELO · Black`
                : 'Black',
          customGame?.startingMultiKing ? `♚ ${blackKingsLeft} king${blackKingsLeft === 1 ? '' : 's'}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        time: blackTimeMs,
        isTurn: activeTurn === 'b',
        isCreator: blackIsCreator,
      };

  const topPlayer = orientation === 'white' ? blackBanner : whiteBanner;
  const bottomPlayer = orientation === 'white' ? whiteBanner : blackBanner;

  const withShortcutHint = (label: string, actionId: ShortcutActionId): string => {
    if (!prefs.shortcutsEnabled) return label;
    const binding = prefs.shortcuts[actionId];
    return binding ? `${label} (${formatShortcutLabel(binding)})` : label;
  };

  const canResignNow = isOnlineSession
    ? Boolean(onlineGame && profile && myOnlineColor && onlineGame.status === 'active' && !actionBusy)
    : !isGameOver && mode !== 'ai_vs_ai';

  const performResignAction = () => {
    setConfirmResignOpen(false);
    if (isOnlineSession) {
      if (onlineGame && profile && myOnlineColor && onlineGame.status === 'active' && !actionBusy) {
        void runGuardedOnlineAction(async () => {
          await resignOnlineGame(onlineGame.id, profile.uid, profile);
        });
      }
      return;
    }
    if (!isGameOver && mode !== 'ai_vs_ai') {
      setManualResult({
        result: activeTurn === 'w' ? '0-1' : '1-0',
        reason: 'resignation',
      });
    }
  };

  useEffect(() => {
    if (isGameOver || view !== 'playing') {
      setConfirmResignOpen(false);
    }
    if (view !== 'playing') {
      setShortcutsModalOpen(false);
    }
  }, [isGameOver, view]);

  shortcutHandlerRef.current = (e: KeyboardEvent) => {
    if (shortcutsModalOpen) {
      if (e.key === 'Escape' && !capturingShortcutKey) {
        e.preventDefault();
        setShortcutsModalOpen(false);
      }
      return;
    }

    if (confirmResignOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setConfirmResignOpen(false);
        return;
      }
      if (e.key === 'Enter' || matchesShortcut(e, prefs.shortcuts.resignGame)) {
        e.preventDefault();
        performResignAction();
      }
      return;
    }

    if (e.key === 'Escape' && queuedPremove) {
      e.preventDefault();
      setQueuedPremove(null);
      return;
    }

    const action = resolvePlayShortcutAction(e, prefs.shortcuts, prefs.shortcutsEnabled);
    if (!action) return;

    switch (action) {
      case 'flipBoard':
        e.preventDefault();
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
        break;
      case 'toggleSound':
        e.preventDefault();
        updatePreferences({ soundEnabled: !prefs.soundEnabled });
        break;
      case 'undoMove':
        if (!isOnlineSession && mode !== 'ai_vs_ai' && !isGameOver && moveHistory.length > 0 && !thinking) {
          e.preventDefault();
          handleUndo();
        }
        break;
      case 'redoMove':
        if (!isOnlineSession && mode !== 'ai_vs_ai' && !isGameOver && redoStack.length > 0 && !thinking) {
          e.preventDefault();
          handleRedo();
        }
        break;
      case 'requestHint':
        if (!isOnlineSession && mode === 'ai' && !isGameOver && !thinking) {
          e.preventDefault();
          void handleHint();
        }
        break;
      case 'resignGame':
        if (canResignNow) {
          e.preventDefault();
          setConfirmResignOpen(true);
        }
        break;
      case 'offerDraw':
        if (
          isOnlineSession &&
          onlineGame &&
          profile &&
          myOnlineColor &&
          onlineGame.status === 'active' &&
          !actionBusy &&
          drawOfferState.allowed
        ) {
          e.preventDefault();
          void runGuardedOnlineAction(async () => {
            await offerOnlineDraw(onlineGame.id, profile.uid);
            notify('Draw offer sent.', 'info');
          });
        }
        break;
      case 'newGame':
        if (!isOnlineSession) {
          e.preventDefault();
          startOfflineMatch(
            mode,
            timeControl,
            colorChoice,
            customGame ? { white: customGame.whiteArmy, black: customGame.blackArmy } : null,
          );
        }
        break;
      case 'toggleFullscreen':
        if (!isOnlineSession) {
          e.preventDefault();
          handleEnterFullScreenPassAndPlay();
        }
        break;
      case 'togglePause':
        if (mode === 'ai_vs_ai' && !isGameOver) {
          e.preventDefault();
          setAiVsAiRunning((r) => !r);
        }
        break;
    }
  };

  useEffect(() => {
    if (view !== 'playing' || isFullScreenPassAndPlay) return;
    const listener = (e: KeyboardEvent) => shortcutHandlerRef.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [view, isFullScreenPassAndPlay]);

  // --- LOBBY VIEW ---
  if (view === 'lobby') {
    return (
      <div className="space-y-6 ind-stagger">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#B79033]/22 pb-5">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#141518] dark:text-[#FAF5E8]">
              Play Chess
            </h1>
            <p className="text-sm text-[#52555E] dark:text-[#B6C2BA] mt-1">
              {mode === 'online'
                ? 'Live 1v1 matchmaking with server clocks.'
                : mode === 'friend'
                  ? 'Private room code or public table.'
                  : mode === 'local'
                    ? 'Two players on one device.'
                    : mode === 'ai_vs_ai'
                      ? 'Engine vs engine exhibition.'
                      : 'Adaptive bot matched to your rating.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCustomModalOpen(true)}
            className="ind-btn-glass inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Settings2 size={15} className="text-[#A87B16] dark:text-[#F2CF6C]" />
            Custom army setup
          </button>
        </div>

        {/* Frosted Heritage Segmented Mode Selector */}
        <div className="ind-tab-track flex flex-wrap gap-1.5 p-1.5 rounded-xl w-fit max-w-full">
          {[
            { id: 'ai' as GameMode, label: 'Play vs Computer', icon: Bot },
            { id: 'online' as GameMode, label: 'Play Online', icon: Swords },
            { id: 'friend' as GameMode, label: 'Play a Friend', icon: UserPlus },
            { id: 'local' as GameMode, label: 'Two Players', icon: Users },
            { id: 'ai_vs_ai' as GameMode, label: 'AI vs AI', icon: Cpu },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  chessSound.playUiClick();
                  setMode(tab.id);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'ind-tab-active font-bold'
                    : 'text-[#4F5A53] dark:text-[#B8C4BC] hover:text-[#141518] dark:hover:text-[#FAF5E8]'
                }`}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Two-Column Frosted Setup */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 rounded-2xl border border-[#8C6C2A]/20 dark:border-[#D8B24C]/18 bg-white/90 dark:bg-[#0D1E17]/88 ind-glass-card ind-spotlight p-6 space-y-6">
            {mode === 'ai' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-xl font-bold text-[#141518] dark:text-[#F4F5F7] whitespace-nowrap">
                    Computer Opponent
                  </h2>
                  <div className="inline-flex rounded-lg p-1 bg-[#ECE6D8]/85 dark:bg-[#081711]/75">
                    <button
                      type="button"
                      onClick={() => setAdaptiveBotEnabled(true)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        adaptiveBotEnabled
                          ? 'bg-white dark:bg-[#1A392C] text-[#141518] dark:text-white shadow-xs'
                          : 'text-[#52555E] dark:text-[#9CA3AF]'
                      }`}
                    >
                      <TrendingUp size={13} />
                      Auto-Adaptive
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdaptiveBotEnabled(false)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        !adaptiveBotEnabled
                          ? 'bg-white dark:bg-[#1A392C] text-[#141518] dark:text-white shadow-xs'
                          : 'text-[#52555E] dark:text-[#9CA3AF]'
                      }`}
                    >
                      Manual
                    </button>
                  </div>
                </div>

                {adaptiveBotEnabled ? (
                  <div className="py-4 border-y border-[#8C6C2A]/16 dark:border-[#D8B24C]/15 space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <div>
                        <div className="text-xs text-[#52555E] dark:text-[#8E93A0]">
                          Current Bot Strength
                        </div>
                        <div className="mt-1 flex items-baseline gap-2.5">
                          <span className="font-mono-num text-3xl font-bold text-[#9E7412] dark:text-[#E4B43B]">
                            {adaptiveBot.targetElo} ELO
                          </span>
                          <span className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
                            {adaptiveBot.tierLabel}
                          </span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-[#52555E] dark:text-[#8E93A0]">Your Rating</div>
                        <div className="font-mono-num text-lg font-bold text-[#9E7412] dark:text-[#E4B43B]">
                          {adaptiveBot.baseElo}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#52555E] dark:text-[#9CA3AF]">
                      <span className="inline-flex items-center gap-1.5">
                        <TrendingUp size={14} className="text-[#2A7B56] dark:text-[#4EC290]" />
                        {adaptiveBot.streakStatus}
                      </span>
                      <span className="font-mono-num">
                        Record: {botStats.wins}W · {botStats.losses}L · {botStats.draws}D
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">
                      Choose Bot Personality (450 → 2300 ELO)
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {BOT_PERSONALITIES.map((bot) => {
                        const active = selectedBotId === bot.id;
                        return (
                          <button
                            key={bot.id}
                            type="button"
                            data-testid={`bot-card-${bot.id}`}
                            onClick={() => {
                              setSelectedBotId(bot.id);
                              setAiDifficulty(bot.difficulty);
                              setAiThinkMs(DIFFICULTY_CONFIG[bot.difficulty].defaultTimeMs);
                            }}
                            className={`p-3 rounded-xl border text-left transition-colors ${
                              active
                                ? 'border-[#E4B43B] bg-[#F8F1DF] dark:bg-[#1C2A1E]'
                                : 'border-[#8C6C2A]/20 dark:border-[#D8B24C]/18 bg-[#F6F1E5] dark:bg-[#091812] hover:border-[#737373]'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-7 h-7 rounded-lg text-[11px] font-bold text-[#111610] flex items-center justify-center shrink-0"
                                style={{ backgroundColor: bot.accentHex }}
                              >
                                {bot.avatarCode}
                              </span>
                              <div className="min-w-0">
                                <div className="text-sm font-bold truncate text-[#141518] dark:text-[#F4F5F7]">
                                  {bot.name}
                                </div>
                                <div className="text-[11px] font-mono-num font-semibold text-[#9E7412] dark:text-[#E4B43B]">
                                  {bot.elo} ELO
                                </div>
                              </div>
                            </div>
                            <div className="mt-2 text-[11px] font-medium text-[#52555E] dark:text-[#9CA3AF] truncate">
                              {bot.styleTag}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] bg-[#F6F1E5] dark:bg-[#091812] border border-[#8C6C2A]/20 dark:border-[#D8B24C]/18 rounded-lg px-3 py-2">
                      <strong className="text-[#141518] dark:text-[#F4F5F7]">{selectedBot.name}</strong> ({selectedBot.title}): {selectedBot.description}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-2">
                      Play As
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#ECE6D8]/85 dark:bg-[#081711]/75">
                      {(['white', 'random', 'black'] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setColorChoice(c)}
                          className={`py-2 rounded-md text-xs font-semibold capitalize transition-colors ${
                            colorChoice === c
                              ? 'bg-white dark:bg-[#1A392C] text-[#141518] dark:text-white shadow-xs'
                              : 'text-[#52555E] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!adaptiveBotEnabled && (
                    <div>
                      <label htmlFor="ai-think-time" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-2">
                        Thinking time: <span className="font-mono-num">{aiThinkMs}ms</span>
                      </label>
                      <input
                        id="ai-think-time"
                        type="range"
                        min={160}
                        max={2400}
                        step={100}
                        value={aiThinkMs}
                        onChange={(e) => setAiThinkMs(Number(e.target.value))}
                        className="w-full accent-[#E4B43B] mt-2"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => startOfflineMatch('ai', timeControl, colorChoice)}
                    className="ind-cta-brass w-full py-3.5 px-5 rounded-xl text-sm font-bold cursor-pointer"
                  >
                    {adaptiveBotEnabled
                      ? `Start vs ${activeBotPersonality.name} (${adaptiveBot.targetElo})`
                      : `Start vs ${selectedBot.name} (${selectedBot.elo})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      startOfflineMatch('ai', timeControl, colorChoice);
                      handleEnterFullScreenPassAndPlay();
                    }}
                    className="ind-btn-glass w-full py-3.5 px-5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Maximize size={16} className="text-[#A87B16] dark:text-[#F2CF6C]" />
                    <span>Fullscreen vs Computer</span>
                  </button>
                </div>
              </>
            )}

            {mode === 'online' && (
              <>
                <div>
                  <h2 className="font-display text-xl font-bold">Online Matchmaking</h2>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-1">
                    Join the live matchmaking queue for real-time 1v1 matches.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-2">
                    Match Type
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#ECE6D8]/85 dark:bg-[#081711]/75">
                    <button
                      type="button"
                      onClick={() => setRated(true)}
                      className={`py-2 rounded-md text-xs font-semibold transition-colors ${
                        rated
                          ? 'bg-white dark:bg-[#1A392C] text-[#141518] dark:text-white shadow-xs'
                          : 'text-[#52555E] dark:text-[#9CA3AF]'
                      }`}
                    >
                      Rated (Updates ELO)
                    </button>
                    <button
                      type="button"
                      onClick={() => setRated(false)}
                      className={`py-2 rounded-md text-xs font-semibold transition-colors ${
                        !rated
                          ? 'bg-white dark:bg-[#1A392C] text-[#141518] dark:text-white shadow-xs'
                          : 'text-[#52555E] dark:text-[#9CA3AF]'
                      }`}
                    >
                      Casual (Unrated)
                    </button>
                  </div>
                </div>

                {searchingOnline ? (
                  <div className="p-4 rounded-xl bg-[#F2ECE0] dark:bg-[#0A1A14] border border-[#E4B43B]/50 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <Loader2 size={18} className="animate-spin text-[#E4B43B]" />
                      <div>
                        <div className="text-sm font-semibold">Searching for opponent ({timeControl})</div>
                        <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                          Waiting in live matchmaking queue...
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCancelMatchmaking()}
                      className="px-3.5 py-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleStartMatchmaking()}
                    className="w-full py-3.5 px-5 rounded-xl ind-cta-brass text-sm font-bold cursor-pointer"
                  >
                    {profile ? `Find ${rated ? 'rated' : 'casual'} opponent (${timeControl})` : 'Sign in with Google to play online'}
                  </button>
                )}
              </>
            )}

            {mode === 'friend' && (
              <>
                <div>
                  <h2 className="font-display text-xl font-bold">Play a Friend or Open Room</h2>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-1">
                    Create a private invite code, open a public lobby table, or join an open challenge below.
                  </p>
                </div>

                {!authLoading && !profile && pendingAutoJoinCode && (
                  <div
                    data-testid="pending-join-signin-banner"
                    className="rounded-xl border border-[#E4B43B]/60 bg-[#E4B43B]/10 p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#9E7412] dark:text-[#E4B43B]">
                        Room Invite Ready · {pendingAutoJoinCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingAutoJoinCode(null);
                          try {
                            window.sessionStorage.removeItem('ind_pending_join_code');
                          } catch {
                            // Ignore
                          }
                        }}
                        className="text-[11px] font-semibold text-[#52555E] dark:text-[#9CA3AF] hover:underline"
                      >
                        Dismiss
                      </button>
                    </div>
                    <p className="text-xs text-[#141518] dark:text-[#E5E7EB]">
                      Sign in with Google once and you will enter Room <strong className="font-mono-num">{pendingAutoJoinCode}</strong> automatically.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleGoogleLogin()}
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#E4B43B] hover:bg-[#F2CF6C] text-[#111610] text-xs font-bold"
                    >
                      Sign in with Google &amp; Join {pendingAutoJoinCode}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-2">
                      Play As
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#ECE6D8]/85 dark:bg-[#081711]/75">
                      {(['white', 'random', 'black'] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setColorChoice(c)}
                          className={`py-2 rounded-md text-xs font-semibold capitalize ${
                            colorChoice === c
                              ? 'bg-white dark:bg-[#1A392C] text-[#141518] dark:text-white shadow-xs'
                              : 'text-[#52555E] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-2">
                      Room Visibility &amp; Type
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#ECE6D8]/85 dark:bg-[#081711]/75">
                      {(['private', 'public'] as const).map((vis) => (
                        <button
                          key={vis}
                          type="button"
                          onClick={() => setRoomVisibility(vis)}
                          className={`py-2 rounded-md text-xs font-semibold capitalize ${
                            roomVisibility === vis
                              ? 'bg-white dark:bg-[#1A392C] text-[#141518] dark:text-white shadow-xs'
                              : 'text-[#52555E] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {vis}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#ECE6D8]/85 dark:bg-[#081711]/75">
                  <button
                    type="button"
                    onClick={() => setRated(true)}
                    className={`py-2 rounded-md text-xs font-semibold transition-colors ${
                      rated
                        ? 'bg-white dark:bg-[#1A392C] text-[#141518] dark:text-white shadow-xs'
                        : 'text-[#52555E] dark:text-[#9CA3AF]'
                    }`}
                  >
                    Rated (Updates ELO)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRated(false)}
                    className={`py-2 rounded-md text-xs font-semibold transition-colors ${
                      !rated
                        ? 'bg-white dark:bg-[#1A392C] text-[#141518] dark:text-white shadow-xs'
                        : 'text-[#52555E] dark:text-[#9CA3AF]'
                    }`}
                  >
                    Casual (Unrated)
                  </button>
                </div>

                <button
                  type="button"
                  disabled={roomActionBusy}
                  onClick={() => void handleCreateFriendRoom(roomVisibility)}
                  className="w-full py-3.5 px-5 rounded-xl ind-cta-brass text-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  {creatingRoom
                    ? 'Creating room...'
                    : `Create ${roomVisibility} ${rated ? 'rated' : 'casual'} room (${timeControl})`}
                </button>

                <form onSubmit={handleJoinRoomCode} className="pt-4 border-t border-[#8C6C2A]/16 dark:border-[#D8B24C]/15 space-y-2.5">
                  <label htmlFor="join-room-input" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">
                    Join an existing room by code
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="join-room-input"
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => {
                        setJoinCodeInput(normalizeRoomCode(e.target.value));
                        if (joinPromptState) setJoinPromptState(null);
                      }}
                      placeholder="Enter 6-character code (e.g. K7M4P2)"
                      maxLength={12}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      className="w-full sm:flex-1 min-w-0 min-h-[48px] px-3 py-2.5 rounded-lg border border-[#8C6C2A]/22 dark:border-[#D8B24C]/20 bg-[#F6F1E5] dark:bg-[#091812] text-sm font-mono-num uppercase text-[#141518] dark:text-white focus:outline-none focus:border-[#E4B43B]"
                    />
                    <button
                      type="submit"
                      disabled={roomActionBusy}
                      className="w-full sm:w-auto min-h-[48px] px-4 py-2.5 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#DFD7C4] dark:hover:bg-[#1E4033] border border-[#8C6C2A]/22 dark:border-[#D8B24C]/22 text-[#141518] dark:text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      {joiningByCode && <Loader2 size={14} className="animate-spin" />}
                      {joiningByCode ? 'Joining...' : 'Join room'}
                    </button>
                  </div>

                  {joinPromptState && (
                    <div className="p-3 rounded-xl border border-[#E4B43B]/40 bg-[#E4B43B]/10 space-y-2">
                      <p className="text-xs font-semibold text-[#141518] dark:text-[#F5F5F0]">
                        {joinPromptState.message}
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          type="button"
                          disabled={roomActionBusy}
                          onClick={() => {
                            const gid = joinPromptState.existingGameId;
                            setJoinPromptState(null);
                            setActiveOnlineGameId(gid);
                          }}
                          className="w-full sm:w-auto min-h-[40px] px-3.5 py-2 rounded-lg bg-[#E4B43B] hover:bg-[#F2CF6C] text-[#111610] text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          {joinPromptState.type === 'open_other_room' ? 'Rejoin it' : 'Rejoin'}
                        </button>
                        {joinPromptState.type === 'open_other_room' && (
                          <button
                            type="button"
                            disabled={roomActionBusy}
                            onClick={() => void handleAbandonAndJoinNew()}
                            className="w-full sm:w-auto min-h-[40px] px-3.5 py-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#DFD7C4] dark:hover:bg-[#1E4033] border border-[#8C6C2A]/22 dark:border-[#D8B24C]/22 text-[#141518] dark:text-white text-xs font-semibold transition-colors disabled:opacity-50"
                          >
                            Abandon & Join New
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </form>

                {incomingRematchInvite && incomingRematchInvite.linkGameId && (
                  <div
                    data-testid="incoming-rematch-banner"
                    className="p-3 rounded-xl border border-[#4EC290]/45 bg-[#2A7B56]/15 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#141518] dark:text-[#F4F5F7]">
                        {incomingRematchInvite.type === 'rematch' ? 'Rematch Ready' : 'Match Invite'}
                      </div>
                      <div className="text-[11px] text-[#52555E] dark:text-[#CBD5E1] truncate">
                        {incomingRematchInvite.body || incomingRematchInvite.title}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveOnlineGameId(incomingRematchInvite.linkGameId!);
                      }}
                      className="min-h-[38px] px-3.5 rounded-lg bg-[#2A7B56] hover:bg-[#359468] text-white text-xs font-bold shrink-0 whitespace-nowrap"
                    >
                      Join now
                    </button>
                  </div>
                )}

                {/* Open Public Rooms */}
                <div className="pt-4 border-t border-[#8C6C2A]/16 dark:border-[#D8B24C]/15 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">
                      Open Public Rooms
                    </span>
                    <button
                      type="button"
                      onClick={() => void loadPublicWaitingRooms()}
                      disabled={loadingPublicRooms}
                      className="text-xs font-semibold text-[#9E7412] dark:text-[#E4B43B] hover:underline disabled:opacity-50"
                    >
                      {loadingPublicRooms ? 'Refreshing...' : 'Refresh'}
                    </button>
                  </div>
                  {openPublicRooms.length === 0 ? (
                    <p className="text-xs text-[#52555E] dark:text-[#8E93A0]">
                      No open public rooms right now. Create a public room above for anyone to join.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#8C6C2A]/14 dark:divide-[#D8B24C]/14 rounded-xl border border-[#8C6C2A]/16 dark:border-[#D8B24C]/15 overflow-hidden">
                      {openPublicRooms.slice(0, 5).map((r) => {
                        const hostName = r.whiteUid ? r.whiteName : r.blackName;
                        const hostRating = r.whiteUid ? r.whiteRating : r.blackRating;
                        const isMyRoom = Boolean(
                          profile?.uid &&
                            (r.creatorUid === profile.uid ||
                              (Array.isArray(r.participantUids) && r.participantUids.includes(profile.uid))),
                        );
                        return (
                          <li
                            key={r.id}
                            className="px-3 py-2.5 flex items-center justify-between gap-2 bg-[#F5EFE2] dark:bg-[#091812]"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">
                                @{hostName}{' '}
                                <span className="font-mono-num text-[#9E7412] dark:text-[#E4B43B]">
                                  ({hostRating} ELO)
                                </span>
                              </div>
                              <div className="text-[11px] font-mono-num text-[#52555E] dark:text-[#8E93A0]">
                                {r.timeControl} · {r.rated ? 'Rated' : 'Casual'} · Code {r.roomCode}
                              </div>
                            </div>
                            {isMyRoom ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="px-2 py-1 rounded bg-[#E4B43B]/20 text-[#9E7412] dark:text-[#E4B43B] text-[11px] font-bold">
                                  Your Room
                                </span>
                                <button
                                  type="button"
                                  disabled={roomActionBusy}
                                  onClick={() => {
                                    setActiveOnlineGameId(r.id);
                                    notify(`Rejoined your waiting room (${r.roomCode}). Waiting for opponent.`, 'info');
                                  }}
                                  className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#ECE6D8] dark:bg-[#173227] hover:bg-[#E2DAC9] dark:hover:bg-[#1E4033] text-[#141518] dark:text-white text-xs font-bold shrink-0"
                                >
                                  Rejoin
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={roomActionBusy}
                                onClick={() =>
                                  void attemptJoinRoom(r.roomCode, { source: 'public', gameId: r.id })
                                }
                                className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#E4B43B] hover:bg-[#F2CF6C] text-[#111610] text-xs font-bold shrink-0 disabled:opacity-50"
                              >
                                {joiningRoomCode === (normalizeRoomCode(r.roomCode) || r.id)
                                  ? 'Joining...'
                                  : 'Join'}
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Live Public Games (Spectator Mode) */}
                {livePublicGames.length > 0 && (
                  <div className="pt-4 border-t border-[#8C6C2A]/16 dark:border-[#D8B24C]/15 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                        Live Public Matches ({livePublicGames.length})
                      </span>
                    </div>
                    <ul className="divide-y divide-[#8C6C2A]/14 dark:divide-[#D8B24C]/14 rounded-xl border border-[#8C6C2A]/16 dark:border-[#D8B24C]/15 overflow-hidden">
                      {livePublicGames.slice(0, 5).map((g) => (
                        <li
                          key={g.id}
                          className="px-3 py-2.5 flex items-center justify-between gap-2 bg-[#F5EFE2] dark:bg-[#091812]"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">
                              {g.whiteName || 'White'}{' '}
                              <span className="text-[#8E93A0] font-normal">vs</span>{' '}
                              {g.blackName || 'Black'}
                            </div>
                            <div className="text-[11px] font-mono-num text-[#52555E] dark:text-[#8E93A0]">
                              {g.whiteRating} vs {g.blackRating} · {g.timeControl} · {g.moveCount} moves
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid={`spectate-game-${g.id}`}
                            onClick={() => {
                              setActiveOnlineGameId(g.id);
                              notify('Entered live spectator mode.', 'info');
                            }}
                            className="ind-btn-glass min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            <Eye size={13} className="text-[#9E7412] dark:text-[#DFB247]" />
                            Watch
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}

            {mode === 'local' && (
              <>
                <div>
                  <h2 className="font-display text-xl font-bold">Two Players (Same Device)</h2>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-1">
                    Over-the-board play with dual clocks, takeback, board flip, and move history.
                  </p>
                </div>
                <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoFlipLocal}
                    onChange={(e) => setAutoFlipLocal(e.target.checked)}
                    className="accent-[#E4B43B]"
                  />
                  <span>Automatically flip board after each turn</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => startOfflineMatch('local', timeControl, 'white')}
                    className="w-full py-3.5 px-5 rounded-xl ind-cta-brass text-sm font-bold cursor-pointer"
                  >
                    Start match ({timeControl})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      startOfflineMatch('local', timeControl, 'white');
                      handleEnterFullScreenPassAndPlay();
                    }}
                    className="ind-btn-glass w-full py-3.5 px-5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Maximize size={16} className="text-[#E4B43B]" />
                    <span>Fullscreen 1v1</span>
                  </button>
                </div>
              </>
            )}

            {mode === 'ai_vs_ai' && (
              <>
                <div>
                  <h2 className="font-display text-xl font-bold">AI vs AI Exhibition</h2>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-1">
                    Watch two bot levels play with live evaluation bar and pause/resume controls.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ai-white-sel" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1.5">
                      White Engine
                    </label>
                    <select
                      id="ai-white-sel"
                      value={aiWhiteLevel}
                      onChange={(e) => setAiWhiteLevel(e.target.value as AiDifficulty)}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#8C6C2A]/22 dark:border-[#D8B24C]/20 bg-[#F6F1E5] dark:bg-[#091812] text-sm"
                    >
                      {AI_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l} ({DIFFICULTY_CONFIG[l].estimatedElo} ELO)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ai-black-sel" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1.5">
                      Black Engine
                    </label>
                    <select
                      id="ai-black-sel"
                      value={aiBlackLevel}
                      onChange={(e) => setAiBlackLevel(e.target.value as AiDifficulty)}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#8C6C2A]/22 dark:border-[#D8B24C]/20 bg-[#F6F1E5] dark:bg-[#091812] text-sm"
                    >
                      {AI_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l} ({DIFFICULTY_CONFIG[l].estimatedElo} ELO)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => startOfflineMatch('ai_vs_ai', timeControl, 'white')}
                    className="w-full py-3.5 px-5 rounded-xl ind-cta-brass text-sm font-bold cursor-pointer"
                  >
                    Start AI vs AI match
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      startOfflineMatch('ai_vs_ai', timeControl, 'white');
                      handleEnterFullScreenPassAndPlay();
                    }}
                    className="ind-btn-glass w-full py-3.5 px-5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Maximize size={16} className="text-[#E4B43B]" />
                    <span>Fullscreen Exhibition</span>
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Right Column: Clean Time Control Selector (Relaxed -> Fast) */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">Time Control</h3>
              <span className="text-xs text-[#52555E] dark:text-[#8E93A0]">Relaxed → Fast</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {BEGINNER_SORTED_TIME_CONTROLS.map((tc) => {
                const active = timeControl === tc.id;
                return (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => setTimeControl(tc.id)}
                    className={`px-3.5 py-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-[#E4B43B] bg-white dark:bg-[#132B21] text-[#141518] dark:text-white'
                        : 'border-[#8C6C2A]/20 dark:border-[#D8B24C]/18 bg-white/75 dark:bg-[#0C1D16]/75 hover:bg-white dark:hover:bg-[#132A21]'
                    }`}
                  >
                    <div className="font-mono-num text-sm font-semibold">
                      {tc.id === '∞' ? '∞ Infinity' : tc.label}
                    </div>
                    <div className="text-[11px] text-[#52555E] dark:text-[#8E93A0] mt-0.5">
                      {tc.category}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Custom Game Army & Clock Builder Modal */}
        {customModalOpen && (
          <CustomGameModal
            timeControl={timeControl}
            onChangeTimeControl={setTimeControl}
            colorChoice={colorChoice}
            onChangeColorChoice={setColorChoice}
            roomVisibility={roomVisibility}
            onChangeRoomVisibility={setRoomVisibility}
            rated={rated}
            onChangeRated={setRated}
            aiDifficulty={aiDifficulty}
            onChangeAiDifficulty={setAiDifficulty}
            whiteArmy={whiteArmy}
            blackArmy={blackArmy}
            onChangeWhiteArmy={setWhiteArmy}
            onChangeBlackArmy={setBlackArmy}
            boardTheme={prefs.boardTheme}
            onClose={() => setCustomModalOpen(false)}
            onStartOffline={(nextMode, customFen, launchFullscreen) => {
              setCustomModalOpen(false);
              if (customFen) {
                startOfflineMatch(nextMode, timeControl, colorChoice, null, undefined, customFen);
              } else {
                startOfflineMatch(nextMode, timeControl, colorChoice, {
                  white: whiteArmy,
                  black: blackArmy,
                });
              }
              if (launchFullscreen) {
                handleEnterFullScreenPassAndPlay();
              }
            }}
            onCreateOnlineRoom={() => void handleCreateFriendRoom(roomVisibility)}
          />
        )}
      </div>
    );
  }

  // --- ACTIVE GAME VIEW ---
  return (
    <div className="space-y-4">
      {isSpectating && onlineGame && (
        <div
          data-testid="spectator-banner"
          className="ind-glass-card rounded-xl border border-[#DFB247]/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#9E7412] dark:text-[#F2CF6C] shrink-0">
              <span
                className={`h-2 w-2 rounded-full ${onlineGame.status === 'active' ? 'bg-emerald-500 animate-pulse' : 'bg-[#8E93A0]'}`}
              />
              <Eye size={14} />
              {onlineGame.status === 'active' ? 'Spectating Live' : 'Match Ended'}
            </span>
            <span className="text-[#52555E] dark:text-[#B6C2BA] truncate font-mono-num">
              {onlineGame.whiteName} ({onlineGame.whiteRating}) vs {onlineGame.blackName} ({onlineGame.blackRating}) · {onlineGame.moveCount} moves
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
              className="ind-btn-glass px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeftRight size={12} />
              Flip
            </button>
            <button
              type="button"
              onClick={handleLeaveMatch}
              className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <LogOut size={12} />
              Exit
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleLeaveMatch}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] hover:text-[#141518] dark:hover:text-white transition-colors"
        >
          <ArrowLeft size={15} />
          Play lobby
        </button>

        <div className="flex items-center gap-2.5 text-xs text-[#52555E] dark:text-[#9CA3AF]">
          <span className="font-semibold text-[#141518] dark:text-[#F4F5F7]">
            {onlineGame
              ? isSpectating
                ? 'Spectating Live'
                : `${onlineGame.mode} · ${onlineGame.rated ? 'Rated' : 'Casual'}`
              : customGame
                ? `Custom Army · ${mode.replace('_', ' ')}`
                : mode === 'ai' && adaptiveBotEnabled
                  ? `Adaptive Bot · ${adaptiveBot.targetElo} ELO`
                  : mode.replace('_', ' ')}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">{onlineGame ? onlineGame.timeControl : timeControl}</span>
          {onlineGame?.roomCode && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(onlineGame.roomCode);
                  setCopiedCode(true);
                  notify(`Copied room code ${onlineGame.roomCode}`, 'success');
                  setTimeout(() => setCopiedCode(false), 2000);
                }}
                className="inline-flex items-center gap-1 font-mono-num font-semibold text-[#9E7412] dark:text-[#E4B43B] hover:underline"
                title="Click to copy 6-character room code"
              >
                Code {onlineGame.roomCode}
                {copiedCode ? <Check size={13} /> : <Copy size={13} />}
              </button>
            </>
          )}
          <button
            type="button"
            data-testid="play-zen-toggle-btn"
            onClick={() => setZenMode((z) => !z)}
            title={zenMode ? 'Exit Zen focus mode (Esc)' : 'Zen focus mode'}
            aria-pressed={zenMode}
            className={`inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              zenMode
                ? 'border-[#DFB247] bg-[#DFB247]/18 text-[#9E7412] dark:text-[#DFB247]'
                : 'border-[#8C6C2A]/22 dark:border-[#D8B24C]/20 bg-white/80 dark:bg-[#0D1E17] text-[#52555E] dark:text-[#CBD5E1] hover:border-[#DFB247]'
            }`}
          >
            <Eye size={13} />
            <span className="hidden sm:inline">{zenMode ? 'Exit Zen' : 'Zen'}</span>
          </button>
        </div>
      </div>

      {/* Screen-Reader Live Move Announcements */}
      {prefs.announceMoves && (
        <div
          aria-live="polite"
          aria-atomic="true"
          data-testid="sr-move-announcer"
          className="sr-only"
        >
          {moveHistory.length > 0
            ? `${moveHistory.length % 2 === 1 ? 'White' : 'Black'} played ${moveHistory[moveHistory.length - 1]}${boardIsCheck ? ', check' : ''}`
            : 'Match started. White to move.'}
        </div>
      )}

      {/* Balanced Tournament Board + Full-Height Match Sheet */}
      <div className={zenMode ? 'flex flex-col items-center' : 'grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start lg:items-stretch'}>
        {/* Board Column */}
        <div className={zenMode ? 'flex flex-col gap-2.5 max-w-[740px] w-full mx-auto' : 'lg:col-span-7 flex flex-col gap-2 max-w-[680px] w-full mx-auto lg:mx-0'}>
          {/* Live Opening Detection Badge */}
          {!zenMode && liveOpeningMatch && (
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div
                data-testid="live-opening-badge"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#8C6C2A]/22 dark:border-[#D8B24C]/20 bg-white/90 dark:bg-[#0D1E17]/88 text-[11px] font-semibold text-[#52555E] dark:text-[#D1D5DB] max-w-full"
              >
                <span className="font-mono-num font-bold text-[#9E7412] dark:text-[#E4B43B] shrink-0">
                  {liveOpeningMatch.eco}
                </span>
                <span className="truncate">{formatOpeningLabel(liveOpeningMatch)}</span>
              </div>
            </div>
          )}

          {/* Top Player Bar */}
          <div
            className={`flex items-center justify-between gap-3 px-0.5${
              playerFlipSlot ? ` ind-banner-flip-top-${playerFlipSlot}` : ''
            }`}
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate text-[#141518] dark:text-[#F4F5F7] flex items-center gap-1.5">
                <span className="truncate">{topPlayer.name}</span>
                {topPlayer.isCreator && <CreatorBadge size={14} className="shrink-0" />}
                {thinking && mode === 'ai' && topPlayer.isTurn && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E4B43B] shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E4B43B] animate-pulse" />
                    Thinking...
                  </span>
                )}
              </div>
              <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] truncate">{topPlayer.sub}</div>
              {liveCapturedMaterial && (
                <CapturedMaterialStrip
                  testId="top-captured-material"
                  captured={
                    topPlayer.color === 'w'
                      ? liveCapturedMaterial.whiteCaptured
                      : liveCapturedMaterial.blackCaptured
                  }
                  advantage={
                    topPlayer.color === 'w'
                      ? liveCapturedMaterial.whiteLead
                      : liveCapturedMaterial.blackLead
                  }
                  capturedColor={topPlayer.color === 'w' ? 'b' : 'w'}
                />
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div
                className={`px-3.5 py-1.5 rounded-lg font-mono-num text-base font-bold transition-colors ${
                  !isUnlimitedTime && !isGameOver && topPlayer.isTurn && topPlayer.time <= 10_000
                    ? 'bg-red-600 text-white animate-pulse'
                    : !isUnlimitedTime && !isGameOver && topPlayer.isTurn && topPlayer.time <= 30_000
                      ? 'bg-amber-500 text-[#111610]'
                      : topPlayer.isTurn && !isGameOver
                        ? 'bg-[#10241C] dark:bg-[#F4EBD0] text-[#FAF5E8] dark:text-[#0B1B14]'
                        : 'bg-[#EAE4D6] dark:bg-[#10231B] text-[#52555E] dark:text-[#8E93A0]'
                }`}
              >
                {isOnlineSession ? (
                  formatClock(topPlayer.time, isUnlimitedTime)
                ) : (
                  <Clock
                    baseTimeMs={topPlayer.time}
                    isRunning={
                      view === 'playing' &&
                      !isGameOver &&
                      !offlineClockPaused &&
                      moveHistory.length > 0 &&
                      topPlayer.isTurn &&
                      (mode !== 'ai_vs_ai' || aiVsAiRunning)
                    }
                    isUnlimited={isUnlimitedTime}
                    onTimeout={() =>
                      handleOfflineTimeout(orientation === 'white' ? 'b' : 'w')
                    }
                  />
                )}
              </div>
              {!isOnlineSession && (
                <button
                  type="button"
                  data-testid="top-right-fullscreen-btn"
                  onClick={handleEnterFullScreenPassAndPlay}
                  title="Fullscreen Board Mode"
                  className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-[#8C6C2A]/22 dark:border-[#D8B24C]/20 bg-white/90 dark:bg-[#11261E] hover:border-[#E4B43B] text-[#52555E] dark:text-[#CBD5E1] hover:text-[#141518] dark:hover:text-[#E4B43B] transition-colors flex items-center gap-1.5 text-xs font-semibold shadow-xs"
                >
                  <Maximize size={15} />
                  <span className="hidden sm:inline">Fullscreen</span>
                </button>
              )}
            </div>
          </div>

          {/* Active Premove Indicator (Online & AI) */}
          {canPremove && queuedPremove && (
            <div
              data-testid="premove-queued-pill"
              className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/40 text-xs"
            >
              <span className="font-mono-num font-semibold text-sky-700 dark:text-sky-300">
                Premove: {queuedPremove.from.toUpperCase()} → {queuedPremove.to.toUpperCase()}
                {queuedPremove.promotion ? `=${queuedPremove.promotion.toUpperCase()}` : ''}
              </span>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="hidden sm:inline text-[11px] text-sky-700/75 dark:text-sky-200/75">
                  Right-click or Esc
                </span>
                <button
                  type="button"
                  data-testid="premove-clear-btn"
                  onClick={() => setQueuedPremove(null)}
                  className="text-[11px] font-bold text-sky-700 dark:text-sky-200 hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Prominent Top Quick Actions (Hint & Takeback above board) */}
          {!isOnlineSession && mode === 'ai' && (
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="ai-hint-btn"
                  onClick={() => void handleHint()}
                  disabled={isGameOver || thinking}
                  title={withShortcutHint('Hint', 'requestHint')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#C9971F]/65 dark:border-[#DFB247]/65 bg-[#DFB247]/22 hover:bg-[#DFB247]/32 text-[#7A5608] dark:text-[#F6D67B] text-xs font-bold shadow-xs transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Lightbulb size={14} className="shrink-0" />
                  Hint ({HINT_COST_GEMS}g)
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={isGameOver || moveHistory.length === 0 || thinking}
                  title={withShortcutHint('Undo your last move and the AI reply', 'undoMove')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#8C6C2A]/22 dark:border-[#D8B24C]/20 bg-white/90 dark:bg-[#11261E] hover:border-[#DFB247]/50 text-[#52555E] dark:text-[#D5DDCF] text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw size={13} />
                  Takeback
                </button>
              </div>
              {hintMove && !isGameOver && (
                <span className="text-[11px] font-mono-num font-bold text-[#8A610C] dark:text-[#F2CF6C] truncate">
                  {hintMove.from.toUpperCase()} → {hintMove.to.toUpperCase()}
                </span>
              )}
            </div>
          )}

          {/* EvalBar + ChessBoard (horizontal eval bar on mobile for bigger board) */}
          <div className="-mx-2 sm:mx-0 flex flex-col sm:flex-row sm:items-stretch gap-1.5 sm:gap-2.5">
            {!isOnlineSession && (
              <>
                <div className="sm:hidden">
                  <EvalBar evalCpWhite={evalCp} mateIn={mateIn} orientation={orientation} layout="horizontal" />
                </div>
                <div className="hidden sm:flex">
                  <EvalBar evalCpWhite={evalCp} mateIn={mateIn} orientation={orientation} layout="vertical" />
                </div>
              </>
            )}
            <div className="flex-1 min-w-0 aspect-square relative rounded-lg overflow-hidden">
              <ChessBoard
                fen={boardFen}
                customState={customGame}
                orientation={orientation}
                boardTheme={prefs.boardTheme}
                pieceStyle={prefs.pieceStyle}
                animationStyle={prefs.pieceAnimation}
                animationPack={prefs.animationPack}
                showCoordinates={prefs.showCoordinates}
                showHintArrows={prefs.showHintArrows}
                highContrast={prefs.highContrastBoard}
                interactive={boardInteractive}
                allowedColor={allowedColor}
                lastMove={lastMove}
                hintMove={hintMove}
                allowPremove={canPremove}
                premove={queuedPremove}
                onPremove={(from, to, promotion) => setQueuedPremove({ from, to, promotion })}
                onClearPremove={() => setQueuedPremove(null)}
                reelMoveBadge={reelMoveBadge}
                reelTextPop={reelTextPop}
                isCheck={boardIsCheck}
                reelContext={currentReelContext}
                reelMode={prefs.reelMode}
                reelSpeed={prefs.reelSpeed}
                gameOverBanner={boardResultBanner}
                postMatchSummary={boardPostMatchSummary}
                onPlayAgain={stableOnPlayAgain}
                onAnalyzeGame={stableOnAnalyzeGame}
                onShareOverview={postMatchReport ? () => void handleShareOverview() : undefined}
                onLeaveMatch={handleLeaveMatch}
                onMove={stableOnMove}
              />
            </div>
          </div>

          {/* Bottom Player Bar */}
          <div
            className={`flex items-center justify-between gap-3 px-0.5${
              playerFlipSlot ? ` ind-banner-flip-bottom-${playerFlipSlot}` : ''
            }`}
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate text-[#141518] dark:text-[#F4F5F7] flex items-center gap-1.5">
                <span className="truncate">{bottomPlayer.name}</span>
                {bottomPlayer.isCreator && <CreatorBadge size={14} className="shrink-0" />}
              </div>
              <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] truncate">{bottomPlayer.sub}</div>
              {liveCapturedMaterial && (
                <CapturedMaterialStrip
                  testId="bottom-captured-material"
                  captured={
                    bottomPlayer.color === 'w'
                      ? liveCapturedMaterial.whiteCaptured
                      : liveCapturedMaterial.blackCaptured
                  }
                  advantage={
                    bottomPlayer.color === 'w'
                      ? liveCapturedMaterial.whiteLead
                      : liveCapturedMaterial.blackLead
                  }
                  capturedColor={bottomPlayer.color === 'w' ? 'b' : 'w'}
                />
              )}
            </div>
            <div
              className={`px-3.5 py-1.5 rounded-lg font-mono-num text-base font-bold shrink-0 transition-colors ${
                !isUnlimitedTime && !isGameOver && bottomPlayer.isTurn && bottomPlayer.time <= 10_000
                  ? 'bg-red-600 text-white animate-pulse'
                  : !isUnlimitedTime && !isGameOver && bottomPlayer.isTurn && bottomPlayer.time <= 30_000
                    ? 'bg-amber-500 text-[#111610]'
                    : bottomPlayer.isTurn && !isGameOver
                      ? 'bg-[#10241C] dark:bg-[#F4EBD0] text-[#FAF5E8] dark:text-[#0B1B14]'
                      : 'bg-[#EAE4D6] dark:bg-[#10231B] text-[#52555E] dark:text-[#8E93A0]'
              }`}
            >
              {isOnlineSession ? (
                formatClock(bottomPlayer.time, isUnlimitedTime)
              ) : (
                <Clock
                  baseTimeMs={bottomPlayer.time}
                  isRunning={
                    view === 'playing' &&
                    !isGameOver &&
                    !offlineClockPaused &&
                    moveHistory.length > 0 &&
                    bottomPlayer.isTurn &&
                    (mode !== 'ai_vs_ai' || aiVsAiRunning)
                  }
                  isUnlimited={isUnlimitedTime}
                  onTimeout={() =>
                    handleOfflineTimeout(orientation === 'white' ? 'w' : 'b')
                  }
                />
              )}
            </div>
          </div>
        </div>

        {/* Full-Height Match Control & Notation Sheet */}
        <aside className={zenMode ? 'hidden' : 'lg:col-span-5 flex flex-col gap-4 min-h-0'}>
          {/* Network Offline Warning */}
          {onlineGame && !isNetworkOnline && (
            <div
              role="status"
              data-testid="online-connection-lost-banner"
              className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3.5 text-xs font-semibold text-amber-800 dark:text-amber-300"
            >
              Connection offline — waiting to reconnect. Clocks &amp; chat will resume automatically.
            </div>
          )}

          {/* Opponent Disconnect Warning / 20s Abandonment Banner */}
          {onlineGame &&
            onlineGame.status === 'active' &&
            myOnlineColor &&
            oppDisconnectState.elapsedMs >= 8000 && (
              <div
                role="status"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 flex items-center justify-between gap-3"
              >
                <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {oppDisconnectState.disconnected
                    ? abandonTerminalFailed
                      ? 'Opponent left · Match state finalizing...'
                      : 'Opponent left — finalizing win...'
                    : `Opponent reconnecting... (${oppDisconnectState.remainingSec}s)`}
                </span>
              </div>
            )}

          {/* Waiting Room Host Invite Card */}
          {onlineGame &&
            profile &&
            onlineGame.status === 'waiting' &&
            onlineGame.creatorUid === profile.uid && (
              <div
                data-testid="waiting-room-invite-card"
                className="rounded-xl border border-[#E4B43B]/50 bg-[#E4B43B]/10 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#9E7412] dark:text-[#E4B43B]">
                    Waiting for Opponent
                  </span>
                  <span className="font-mono-num text-sm font-extrabold text-[#141518] dark:text-white">
                    Code: {onlineGame.roomCode}
                  </span>
                </div>
                <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                  Share this 6-character code with your opponent. They can enter it under &quot;Join by code&quot; in the Play lobby.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(onlineGame.roomCode);
                      notify(`Copied room code ${onlineGame.roomCode}`, 'success');
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#E4B43B] hover:bg-[#F2CF6C] text-xs font-bold text-[#111610] inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
                  >
                    <Copy size={15} />
                    <span>Copy Room Code ({onlineGame.roomCode})</span>
                  </button>
                </div>
              </div>
            )}

          {/* Online Draw Offer Banner */}
          {onlineGame &&
            profile &&
            onlineGame.status === 'active' &&
            onlineGame.drawOfferBy &&
            onlineGame.drawOfferBy !== profile.uid &&
            myOnlineColor && (
              <div className="rounded-xl border border-[#E4B43B]/50 bg-[#E4B43B]/10 p-4 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold">Opponent offered a draw</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      void runGuardedOnlineAction(async () => {
                        await acceptOnlineDraw(onlineGame.id, profile);
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#E4B43B] text-[#111610] text-xs font-bold disabled:opacity-50"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      void runGuardedOnlineAction(async () => {
                        await declineOnlineDraw(onlineGame.id);
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] text-xs font-semibold disabled:opacity-50"
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}

          {/* Game Over Summary + Shareable Match Overview */}
          {isGameOver && (
            <div
              ref={postMatchCardRef}
              data-testid="play-game-over-summary"
              className="rounded-xl border border-[#E4B43B]/50 bg-white/90 dark:bg-[#0D1E17]/88 p-4 space-y-3"
            >
              <div>
                <div className="text-xs font-semibold text-[#9E7412] dark:text-[#E4B43B]">
                  Match finished · {gameResult.result}
                </div>
                <div className="text-base font-bold mt-0.5">
                  {onlineGame?.resultReason === 'abandoned'
                    ? `Opponent left · ${gameResult.label}`
                    : gameResult.label}
                </div>
                {mode === 'ai' && adaptiveBotEnabled && !customGame && (
                  <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-1">
                    Next game bot:{' '}
                    <strong className="font-mono-num text-[#9E7412] dark:text-[#E4B43B]">
                      {adaptiveBot.targetElo} ELO
                    </strong>{' '}
                    · {adaptiveBot.streakStatus}
                  </div>
                )}
              </div>

              {!customGame && displayChess.history().length > 0 && (
                postMatchReport ? (
                  <MatchOverviewCard
                    compact
                    whiteName={postMatchPlayers.whiteName}
                    blackName={postMatchPlayers.blackName}
                    whiteCreatorVerified={postMatchPlayers.whiteCreatorVerified}
                    blackCreatorVerified={postMatchPlayers.blackCreatorVerified}
                    result={gameResult.result}
                    resultReason={gameResult.reason}
                    timeControl={onlineGame ? onlineGame.timeControl : timeControl}
                    summary={postMatchReport}
                    onNotify={notify}
                  />
                ) : (
                  <div className="px-3 py-2 rounded-lg bg-[#0A1A14] border border-[#D8B24C]/22 text-xs text-[#9CA3AF] inline-flex items-center gap-2">
                    <Loader2 size={13} className="animate-spin text-[#E4B43B]" />
                    <span>Computing match overview...</span>
                  </div>
                )
              )}

              <div className="flex flex-wrap gap-2">
                {!isOnlineSession ? (
                  <button
                    type="button"
                    data-testid="play-again-btn"
                    onClick={() =>
                      startOfflineMatch(
                        mode,
                        timeControl,
                        colorChoice,
                        customGame ? { white: customGame.whiteArmy, black: customGame.blackArmy } : null,
                        undefined,
                        lastCustomFenRef.current ?? undefined,
                      )
                    }
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-[#E4B43B] hover:bg-[#F2CF6C] text-[#111610] text-xs font-bold shadow-[0_2px_0_#8F6A10]"
                  >
                    Play again
                  </button>
                ) : !isSpectating ? (
                  <>
                    <button
                      type="button"
                      data-testid="rematch-room-btn"
                      disabled={actionBusy}
                      onClick={() => {
                        if (!profile || !onlineGame) return;
                        void runGuardedOnlineAction(async () => {
                          const created = await createRematchRoom(profile, onlineGame);
                          setActiveOnlineGameId(created.gameId);
                          notify(`Rematch room ${created.roomCode} created & opponent invited!`, 'success');
                        });
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-[#E4B43B] hover:bg-[#F2CF6C] text-[#111610] text-xs font-bold shadow-[0_2px_0_#8F6A10] disabled:opacity-50"
                    >
                      Rematch room
                    </button>
                    {profile && onlineGame && (() => {
                      const oppUid =
                        onlineGame.whiteUid === profile.uid
                          ? onlineGame.blackUid
                          : onlineGame.blackUid === profile.uid
                            ? onlineGame.whiteUid
                            : '';
                      const oppName =
                        onlineGame.whiteUid === profile.uid
                          ? onlineGame.blackName
                          : onlineGame.whiteName;
                      if (!oppUid || oppUid === profile.uid) return null;
                      const oppStatus = addedOppUids[oppUid];
                      return (
                        <button
                          type="button"
                          data-testid="quick-add-opponent-btn"
                          disabled={Boolean(oppStatus)}
                          onClick={() => {
                            void (async () => {
                              setAddedOppUids((prev) => ({ ...prev, [oppUid]: 'busy' }));
                              try {
                                const oppProfile = await fetchUserProfile(oppUid);
                                if (!oppProfile) {
                                  throw new Error('Opponent profile unavailable.');
                                }
                                await sendFriendRequest(profile, oppProfile);
                                setAddedOppUids((prev) => ({ ...prev, [oppUid]: 'sent' }));
                                notify(`Friend request sent to @${oppProfile.username}!`, 'success');
                              } catch (err) {
                                const msg = err instanceof Error ? err.message : 'Could not add friend.';
                                if (msg.toLowerCase().includes('already friends')) {
                                  setAddedOppUids((prev) => ({ ...prev, [oppUid]: 'friends' }));
                                } else if (msg.toLowerCase().includes('already sent')) {
                                  setAddedOppUids((prev) => ({ ...prev, [oppUid]: 'sent' }));
                                } else {
                                  setAddedOppUids((prev) => {
                                    const next = { ...prev };
                                    delete next[oppUid];
                                    return next;
                                  });
                                }
                                notify(msg, msg.toLowerCase().includes('already') ? 'info' : 'error');
                              }
                            })();
                          }}
                          className="ind-btn-glass min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                        >
                          {oppStatus === 'friends' ? (
                            <>
                              <Check size={13} className="text-emerald-500" />
                              <span>Friends</span>
                            </>
                          ) : oppStatus === 'sent' ? (
                            <>
                              <Check size={13} className="text-[#DFB247]" />
                              <span>Request sent</span>
                            </>
                          ) : oppStatus === 'busy' ? (
                            <>
                              <Loader2 size={13} className="animate-spin" />
                              <span>Adding...</span>
                            </>
                          ) : (
                            <>
                              <UserPlus size={13} className="text-[#9E7412] dark:text-[#DFB247]" />
                              <span>Add {oppName || 'opponent'}</span>
                            </>
                          )}
                        </button>
                      );
                    })()}
                  {rematchSeries &&
                    profile &&
                    onlineGame &&
                    (() => {
                      const oppUid =
                        onlineGame.whiteUid === profile.uid
                          ? onlineGame.blackUid
                          : onlineGame.blackUid === profile.uid
                            ? onlineGame.whiteUid
                            : '';
                      if (!oppUid || rematchSeries.opponentId !== oppUid) return null;
                      const label = formatRematchSeriesLabel(rematchSeries);
                      if (!label) return null;
                      return (
                        <span
                          data-testid="rematch-series-badge"
                          className="inline-flex items-center px-2.5 py-2 rounded-lg border border-[#DFB247]/45 bg-[#DFB247]/15 text-[#8A610C] dark:text-[#F2CF6C] font-mono-num text-[11px] font-bold"
                        >
                          {label}
                        </span>
                      );
                    })()}
                  </>
                ) : null}
                {!customGame && (
                  <>
                    <button
                      type="button"
                      data-testid="analyze-game-btn"
                      onClick={() => {
                        const pgn = buildAnalyzablePgn();
                        if (pgn) openGameInAnalysis(pgn);
                      }}
                      disabled={!buildAnalyzablePgn()}
                      className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#E2DAC9] dark:hover:bg-[#1B3A2E] text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Analyze game
                    </button>
                    <button
                      type="button"
                      data-testid="review-blunders-postmatch-btn"
                      onClick={() => {
                        const pgn = buildAnalyzablePgn();
                        if (!pgn) return;
                        try {
                          sessionStorage.setItem('indchess_auto_jump_blunder', '1');
                        } catch {
                          // Ignore session storage errors
                        }
                        openGameInAnalysis(pgn);
                      }}
                      disabled={!buildAnalyzablePgn()}
                      className="min-h-[44px] px-3.5 py-2 rounded-lg border border-rose-400/40 bg-rose-500/10 hover:bg-rose-500/18 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                    >
                      <AlertTriangle size={13} />
                      <span>Review blunders</span>
                    </button>
                  </>
                )}
                {postMatchReport && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleShareOverview()}
                      className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#E2DAC9] dark:hover:bg-[#1B3A2E] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Share2 size={13} />
                      <span>Share</span>
                    </button>
                    <MatchShareCardButton
                      label="Victory Card"
                      whiteName={postMatchPlayers.whiteName}
                      blackName={postMatchPlayers.blackName}
                      result={gameResult.result}
                      resultReason={gameResult.reason}
                      timeControl={onlineGame ? onlineGame.timeControl : timeControl}
                      whiteAccuracy={postMatchReport.whiteAccuracy}
                      blackAccuracy={postMatchReport.blackAccuracy}
                      whiteBlunders={postMatchReport.countsWhite.blunder}
                      blackBlunders={postMatchReport.countsBlack.blunder}
                      moveCount={displayChess.history().length}
                      onNotify={notify}
                    />
                  </>
                )}
                <button
                  type="button"
                  data-testid="leave-match-btn"
                  onClick={handleLeaveMatch}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <LogOut size={13} />
                  <span>Leave</span>
                </button>
              </div>
            </div>
          )}

          {/* Match Chat Above Move History (Available in ALL Modes) */}
          <div
            data-testid="match-chat-card"
            className="ind-glass-card rounded-2xl border border-[#8C6C2A]/20 dark:border-[#D8B24C]/18 p-3.5 flex flex-col gap-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#141518] dark:text-[#F4F5F7]">
                <MessageSquare size={14} className="text-[#9E7412] dark:text-[#E4B43B]" />
                Match Chat
              </div>
              <span className="text-[11px] text-[#52555E] dark:text-[#8E93A0]">
                {onlineGame ? 'Live room' : mode === 'ai' ? 'Bot chat' : 'Table chat'}
              </span>
            </div>

            <div ref={chatScrollRef} className="max-h-28 overflow-y-auto space-y-1.5 pr-1">
              {(onlineGame ? displayedOnlineChat : localChatMessages).length === 0 ? (
                <p className="text-xs text-[#52555E] dark:text-[#8E93A0]">
                  Say hello or good luck. Links and spam are automatically blocked.
                </p>
              ) : onlineGame ? (
                displayedOnlineChat.map((m) => (
                  <div key={m.id} className={`text-xs leading-snug ${m.id.startsWith('pending_') ? 'opacity-65' : ''}`}>
                    <span className="font-semibold text-[#9E7412] dark:text-[#E4B43B] mr-1.5">
                      {m.senderName}:
                    </span>
                    <span>{m.text}</span>
                  </div>
                ))
              ) : (
                localChatMessages.map((m) => (
                  <div key={m.id} className="text-xs leading-snug">
                    <span className="font-semibold text-[#9E7412] dark:text-[#E4B43B] mr-1.5">
                      {m.senderName}:
                    </span>
                    <span>{m.text}</span>
                  </div>
                ))
              )}
            </div>

            {(!onlineGame || myOnlineColor) && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1">
                  {QUICK_CHAT_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => void sendChatText(chip)}
                      className="px-2 py-1 rounded-md bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#E2DAC9] dark:hover:bg-[#1B3A2E] text-[11px] font-medium text-[#52555E] dark:text-[#CBD5E1] transition-colors"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleSendChat} className="flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    maxLength={280}
                    placeholder="Type a message..."
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-[#8C6C2A]/22 dark:border-[#D8B24C]/20 bg-[#F6F1E5] dark:bg-[#091812] text-xs"
                  />
                  <button
                    type="submit"
                    aria-label="Send chat message"
                    className="px-3 py-1.5 rounded-lg bg-[#E4B43B] hover:bg-[#F2CF6C] text-[#111610] font-semibold shrink-0"
                  >
                    <Send size={13} />
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Unified Match Sheet: Status + Move Notation + Controls */}
          <div className="ind-glass-card flex-1 min-h-0 rounded-2xl border border-[#8C6C2A]/20 dark:border-[#D8B24C]/18 flex flex-col overflow-hidden">
            {/* Sheet Header */}
            <div className="shrink-0 px-4 py-3.5 border-b border-[#8C6C2A]/16 dark:border-[#D8B24C]/15 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#141518] dark:text-[#F4F5F7]">
                  {thinking ? 'IND Bot is thinking...' : gameResult.label}
                </div>
                <div className="text-[11px] font-mono-num text-[#52555E] dark:text-[#8E93A0]">
                  {moveHistory.length} plies
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyPgn}
                disabled={moveHistory.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#ECE6D8] dark:bg-[#132920] text-xs font-semibold text-[#52555E] dark:text-[#CBD5E1] hover:text-[#141518] dark:hover:text-white disabled:opacity-40"
              >
                <Download size={12} />
                PGN
              </button>
            </div>

            {/* Scrollable Two-Column Notation Sheet */}
            <div className="flex-1 min-h-[220px] max-h-[380px] lg:max-h-none overflow-y-auto">
              {movePairs.length === 0 ? (
                <div className="h-full min-h-[200px] flex flex-col items-center justify-center px-6 text-center text-xs text-[#52555E] dark:text-[#8E93A0]">
                  <p>Make a move on the board to begin recording notation.</p>
                </div>
              ) : (
                <div className="divide-y divide-[#8C6C2A]/12 dark:divide-[#D8B24C]/12">
                  {movePairs.map((row) => (
                    <div
                      key={row.num}
                      className="grid grid-cols-12 py-2 px-4 text-xs font-mono-num odd:bg-[#F6F1E5]/70 dark:odd:bg-[#11251D]/70"
                    >
                      <span className="col-span-2 text-[#8E93A0]">{row.num}.</span>
                      <span className="col-span-5 font-semibold text-[#141518] dark:text-[#F4F5F7]">{row.white}</span>
                      <span className="col-span-5 font-semibold text-[#141518] dark:text-[#F4F5F7]">{row.black}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Docked Match Controls */}
            <div className="shrink-0 p-3.5 border-t border-[#8C6C2A]/16 dark:border-[#D8B24C]/15 bg-[#F5EFE2] dark:bg-[#091812] space-y-2.5">
              {/* Quick Board Utility Row */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                  aria-label="Flip board"
                  title={withShortcutHint('Flip board', 'flipBoard')}
                  className="p-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#E2DAC9] dark:hover:bg-[#1B3A2E] text-[#141518] dark:text-[#E5E7EB]"
                >
                  <ArrowLeftRight size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => updatePreferences({ soundEnabled: !prefs.soundEnabled })}
                  aria-label={prefs.soundEnabled ? 'Mute sound' : 'Unmute sound'}
                  title={withShortcutHint(prefs.soundEnabled ? 'Mute sound' : 'Unmute sound', 'toggleSound')}
                  className="p-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#E2DAC9] dark:hover:bg-[#1B3A2E] text-[#141518] dark:text-[#E5E7EB]"
                >
                  {prefs.soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                </button>
                <button
                  type="button"
                  data-testid="play-shortcuts-btn"
                  onClick={() => setShortcutsModalOpen(true)}
                  aria-label="Keyboard shortcuts"
                  title="Keyboard shortcuts"
                  className="p-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#E2DAC9] dark:hover:bg-[#1B3A2E] text-[#141518] dark:text-[#E5E7EB]"
                >
                  <Keyboard size={15} />
                </button>

                {!isOnlineSession && mode !== 'ai_vs_ai' && (
                  <>
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={isGameOver || moveHistory.length === 0 || thinking}
                      title={withShortcutHint(
                        mode === 'ai' ? 'Undo your last move and the AI reply' : 'Undo last move',
                        'undoMove',
                      )}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#E2DAC9] dark:hover:bg-[#1B3A2E] text-xs font-semibold disabled:opacity-40"
                    >
                      <RotateCcw size={13} />
                      {mode === 'ai' ? 'Takeback (You + AI)' : 'Takeback'}
                    </button>
                    {!isGameOver && redoStack.length > 0 && (
                      <button
                        type="button"
                        onClick={handleRedo}
                        disabled={thinking}
                        title={withShortcutHint('Redo move', 'redoMove')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#E2DAC9] dark:hover:bg-[#1B3A2E] text-xs font-semibold disabled:opacity-40"
                      >
                        <RotateCw size={13} />
                        Redo
                      </button>
                    )}
                  </>
                )}

                {mode === 'ai_vs_ai' && !isGameOver && (
                  <button
                    type="button"
                    onClick={() => setAiVsAiRunning((r) => !r)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E4B43B] text-[#111610] text-xs font-bold"
                  >
                    {aiVsAiRunning ? <Pause size={13} /> : <Play size={13} />}
                    {aiVsAiRunning ? 'Pause' : 'Resume'}
                  </button>
                )}

                {/* In-Game Reel Mode Selector in Toolbox */}
                <div
                  data-testid="in-game-reel-toolbox"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] border border-[#8C6C2A]/20 dark:border-[#D8B24C]/20 text-[11px]"
                >
                  <Sparkles
                    size={12}
                    className={isReelActiveNow ? 'text-[#E4B43B]' : 'text-[#52555E] dark:text-[#9CA3AF]'}
                  />
                  <span className="font-semibold text-[#52555E] dark:text-[#CBD5E1] mr-0.5">Reel:</span>
                  {(['auto', 'on', 'off'] as const).map((opt) => {
                    const selected = prefs.reelMode === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        data-testid={`reel-mode-${opt}`}
                        onClick={() => updatePreferences({ reelMode: opt })}
                        className={`px-2 py-1 rounded-md font-bold capitalize transition-colors ${
                          selected
                            ? 'bg-[#E4B43B] text-[#111610]'
                            : 'text-[#52555E] dark:text-[#9CA3AF] hover:text-[#141518] dark:hover:text-white'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                  {isReelActiveNow && (
                    <button
                      type="button"
                      data-testid="reel-speed-toggle"
                      onClick={() =>
                        updatePreferences({
                          reelSpeed: prefs.reelSpeed === 'fast' ? 'cinematic' : 'fast',
                        })
                      }
                      title="Toggle Reel speed (Fast vs Cinematic)"
                      className="ml-0.5 px-2 py-1 rounded-md bg-white/85 dark:bg-[#0B1C15] border border-[#8C6C2A]/26 dark:border-[#D8B24C]/24 text-[#9E7412] dark:text-[#E4B43B] font-bold"
                    >
                      {prefs.reelSpeed === 'cinematic' ? 'Cine' : 'Fast'}
                    </button>
                  )}
                </div>
              </div>

              {/* Primary Match Actions Row */}
              <div className="flex flex-wrap gap-2">
                {!isOnlineSession ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        startOfflineMatch(
                          mode,
                          timeControl,
                          colorChoice,
                          customGame ? { white: customGame.whiteArmy, black: customGame.blackArmy } : null,
                        )
                      }
                      title={withShortcutHint('New game', 'newGame')}
                      className="flex-1 py-2.5 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] hover:bg-[#E2DAC9] dark:hover:bg-[#1B3A2E] text-xs font-semibold transition-colors"
                    >
                      New game
                    </button>
                    {!isGameOver && mode !== 'ai_vs_ai' && (
                      <button
                        type="button"
                        onClick={() =>
                          setManualResult({
                            result: activeTurn === 'w' ? '0-1' : '1-0',
                            reason: 'resignation',
                          })
                        }
                        title={withShortcutHint('Resign', 'resignGame')}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-xs font-semibold transition-colors"
                      >
                        <Flag size={13} />
                        Resign
                      </button>
                    )}
                  </>
                ) : (
                  onlineGame &&
                  profile &&
                  onlineGame.status === 'waiting' &&
                  onlineGame.creatorUid === profile.uid ? (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void runGuardedOnlineAction(async () => {
                          await abortWaitingGame(onlineGame.id, onlineGame.roomCode, profile.uid);
                          setActiveOnlineGameId(null);
                          setView('lobby');
                          notify('Waiting room cancelled.', 'info');
                        })
                      }
                      className="w-full py-2.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      Cancel waiting room
                    </button>
                  ) : (
                    onlineGame &&
                    profile &&
                    myOnlineColor &&
                    onlineGame.status === 'active' && (
                      <>
                        <button
                          type="button"
                          disabled={actionBusy || !drawOfferState.allowed}
                          onClick={() =>
                            void runGuardedOnlineAction(async () => {
                              await offerOnlineDraw(onlineGame.id, profile.uid);
                              notify('Draw offer sent.', 'info');
                            })
                          }
                          title={withShortcutHint('Offer draw', 'offerDraw')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] text-xs font-semibold disabled:opacity-50"
                        >
                          <Handshake size={14} />
                          {onlineGame.drawOfferBy
                            ? onlineGame.drawOfferBy === profile.uid
                              ? 'Draw offered'
                              : 'Offer pending'
                            : drawOfferState.cooldownRemainingSec > 0
                              ? `Wait ${drawOfferState.cooldownRemainingSec}s`
                              : 'Offer draw'}
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            void runGuardedOnlineAction(async () => {
                              await resignOnlineGame(onlineGame.id, profile.uid, profile);
                            })
                          }
                          title={withShortcutHint('Resign', 'resignGame')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold disabled:opacity-50"
                        >
                          <Flag size={14} />
                          Resign
                        </button>
                        {!isUnlimitedTime &&
                          onlineGame.moveCount > 0 &&
                          ((myOnlineColor === 'w' && blackTimeMs <= 0) ||
                            (myOnlineColor === 'b' && whiteTimeMs <= 0)) && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() =>
                                void runGuardedOnlineAction(async () => {
                                  await claimOnlineTimeout(onlineGame.id, profile);
                                })
                              }
                              className="px-3 py-2 rounded-lg bg-[#E4B43B] text-[#111610] text-xs font-bold disabled:opacity-50"
                            >
                              Claim timeout
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() =>
                            navigateTicket('/ticket/new', {
                              prefillType: 'BUG_REPORT',
                              prefillGameId: onlineGame.id,
                            })
                          }
                          aria-label="Report game bug"
                          title="Report game bug"
                          className="p-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] text-[#52555E] dark:text-[#9CA3AF] hover:text-[#E4B43B]"
                        >
                          <Bug size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setReportOpen(true)}
                          aria-label="Report player"
                          title="Report player"
                          className="ml-auto p-2 rounded-lg bg-[#ECE6D8] dark:bg-[#132920] text-[#52555E] dark:text-[#9CA3AF] hover:text-rose-500"
                        >
                          <ShieldAlert size={15} />
                        </button>
                      </>
                    )
                  )
                )}
              </div>
            </div>
          </div>

        </aside>
      </div>

      {/* Report Modal */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-[120] ind-modal-backdrop flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Report player"
        >
          <form
            onSubmit={handleReportSubmit}
            className="ind-modal-panel w-full max-w-md rounded-2xl border p-6 space-y-5"
          >
            <h2 className="font-display text-xl font-bold text-[#141518] dark:text-[#FAF5E8]">
              Report Fair Play or Chat Abuse
            </h2>
            <div>
              <label htmlFor="rep-cat" className="block text-xs font-semibold mb-1.5 text-[#39463F] dark:text-[#C5D2CB]">
                Category
              </label>
              <select
                id="rep-cat"
                value={reportCategory}
                onChange={(e) =>
                  setReportCategory(e.target.value as 'cheating' | 'chat_abuse' | 'harassment' | 'other')
                }
                className="w-full px-3 py-2.5 rounded-lg border ind-modal-well text-sm text-[#141518] dark:text-[#FAF5E8]"
              >
                <option value="cheating" className="bg-white dark:bg-[#0D1C16]">Suspected engine assistance</option>
                <option value="chat_abuse" className="bg-white dark:bg-[#0D1C16]">Chat abuse or spam</option>
                <option value="harassment" className="bg-white dark:bg-[#0D1C16]">Harassment</option>
                <option value="other" className="bg-white dark:bg-[#0D1C16]">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="rep-details" className="block text-xs font-semibold mb-1.5 text-[#39463F] dark:text-[#C5D2CB]">
                Details
              </label>
              <textarea
                id="rep-details"
                rows={3}
                required
                minLength={5}
                maxLength={600}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Describe what happened..."
                className="w-full px-3 py-2.5 rounded-lg border ind-modal-well text-sm text-[#141518] dark:text-[#FAF5E8] placeholder:text-[#73837B] dark:placeholder:text-[#6E8479] resize-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t ind-modal-divider">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#244A3B] text-xs font-semibold hover:border-[#DFB247]/50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors"
              >
                Submit report
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fullscreen Board Experience (Offline 1v1, AI vs AI, Player vs AI) */}
      {isFullScreenPassAndPlay && view === 'playing' && (
        <FullScreenPassAndPlay
          chess={displayChess}
          customState={customGame}
          orientation={orientation}
          whiteTimeMs={whiteTimeMs}
          blackTimeMs={blackTimeMs}
          isUnlimitedTime={isUnlimitedTime}
          timeControl={timeControl}
          autoFlip={autoFlipLocal}
          prefs={prefs}
          ownedShopItems={ownedShopItems}
          isClockPaused={offlineClockPaused}
          isGameOver={isGameOver}
          gameResult={gameResult}
          mode={mode}
          humanColor={humanColor}
          aiThinking={thinking}
          botName={
            mode === 'ai'
              ? adaptiveBotEnabled
                ? `Adaptive Bot (${adaptiveBot.targetElo})`
                : `${aiDifficulty} (${DIFFICULTY_CONFIG[aiDifficulty].estimatedElo})`
              : undefined
          }
          botElo={
            mode === 'ai'
              ? adaptiveBotEnabled
                ? adaptiveBot.targetElo
                : DIFFICULTY_CONFIG[aiDifficulty].estimatedElo
              : undefined
          }
          aiWhiteName={
            mode === 'ai_vs_ai'
              ? `${aiWhiteLevel} (${DIFFICULTY_CONFIG[aiWhiteLevel].estimatedElo})`
              : undefined
          }
          aiBlackName={
            mode === 'ai_vs_ai'
              ? `${aiBlackLevel} (${DIFFICULTY_CONFIG[aiBlackLevel].estimatedElo})`
              : undefined
          }
          aiVsAiRunning={aiVsAiRunning}
          onToggleAiVsAiRunning={() => setAiVsAiRunning((r) => !r)}
          onHint={() => void handleHint()}
          hintMove={hintMove}
          reelMoveBadge={reelMoveBadge}
          reelTextPop={reelTextPop}
          evalCp={evalCp}
          mateIn={mateIn}
          onMove={stableOnMove}
          onUndo={handleUndo}
          onRedo={handleRedo}
          canRedo={!isGameOver && !thinking && redoStack.length > 0}
          onFlipBoard={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
          onToggleAutoFlip={(enabled) => setAutoFlipLocal(enabled)}
          onToggleClockPause={handleToggleOfflineClockPause}
          onTimeoutSide={handleOfflineTimeout}
          onRestartGame={() => {
            setRedoStack([]);
            setOfflineClockPaused(false);
            if (lastCustomFenRef.current) {
              startOfflineMatch(mode, timeControl, colorChoice, null, undefined, lastCustomFenRef.current);
            } else if (customGame) {
              startOfflineMatch(mode, timeControl, colorChoice, {
                white: customGame.whiteArmy,
                black: customGame.blackArmy,
              });
            } else {
              startOfflineMatch(mode, timeControl, colorChoice);
            }
          }}
          onResign={() =>
            setManualResult({
              result: activeTurn === 'w' ? '0-1' : '1-0',
              reason: 'resignation',
            })
          }
          onDrawAgreement={() =>
            setManualResult({
              result: '1/2-1/2',
              reason: 'draw_agreement',
            })
          }
          onExitFullScreen={handleExitFullScreenPassAndPlay}
          onUpdatePreferences={updatePreferences}
          onAnalyzeGame={
            !customGame && displayChess.pgn()
              ? (pgn) => {
                  handleExitFullScreenPassAndPlay();
                  openGameInAnalysis(pgn);
                }
              : customGame && !customGame.startingMultiKing && customGame.history.length > 0
                ? () => {
                    handleExitFullScreenPassAndPlay();
                    openGameInAnalysis(customGameToPgn(customGame));
                  }
                : undefined
          }
          postMatchSummary={boardPostMatchSummary}
          onShareOverview={postMatchReport ? () => void handleShareOverview() : undefined}
          onLeaveMatch={handleLeaveMatch}
        />
      )}

      {/* Quick Keyboard Shortcuts Customization Modal */}
      {shortcutsModalOpen && (
        <div
          className="fixed inset-0 z-[120] ind-modal-backdrop flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="play-shortcuts-title"
          data-testid="play-shortcuts-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget && !capturingShortcutKey) {
              setShortcutsModalOpen(false);
            }
          }}
        >
          <div className="ind-modal-panel w-full max-w-xl rounded-2xl border p-5 sm:p-6 space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg border border-[#DFB247]/30 bg-[#DFB247]/15 flex items-center justify-center">
                  <Keyboard size={16} className="text-[#9E7412] dark:text-[#E9C974]" />
                </div>
                <h2 id="play-shortcuts-title" className="font-display text-lg font-bold text-[#141518] dark:text-[#FAF5E8]">
                  Keyboard Shortcuts
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close shortcuts"
                onClick={() => setShortcutsModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-[#173329] text-[#52555E] dark:text-[#A9B8B0] hover:text-[#141518] dark:hover:text-[#FAF5E8] transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-[#52555E] dark:text-[#A9B8B0]">
              Click any keycap to rebind. Press Escape to cancel or Backspace to clear.
            </p>
            <KeyboardShortcutsEditor
              compact
              shortcuts={prefs.shortcuts}
              enabled={prefs.shortcutsEnabled}
              onChangeEnabled={(shortcutsEnabled) => updatePreferences({ shortcutsEnabled })}
              onChangeShortcuts={(shortcuts) => updatePreferences({ shortcuts })}
              onCaptureStateChange={setCapturingShortcutKey}
            />
          </div>
        </div>
      )}

      {/* Resign Confirmation Prompt (triggered by keyboard shortcut) */}
      {confirmResignOpen && (
        <div
          className="fixed inset-0 z-[120] ind-modal-backdrop flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcut-resign-title"
          data-testid="shortcut-resign-confirm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmResignOpen(false);
          }}
        >
          <div className="ind-modal-panel w-full max-w-sm rounded-2xl border p-6 space-y-4">
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <Flag size={18} />
              <h2 id="shortcut-resign-title" className="font-display text-lg font-bold">
                Resign this match?
              </h2>
            </div>
            <p className="text-xs text-[#52555E] dark:text-[#A9B8B0] leading-relaxed">
              Press <span className="font-mono-num font-bold text-[#141518] dark:text-[#FAF5E8]">Enter</span>
              {prefs.shortcuts.resignGame
                ? ` or ${formatShortcutLabel(prefs.shortcuts.resignGame)}`
                : ''}{' '}
              to confirm, or <span className="font-mono-num font-bold text-[#141518] dark:text-[#FAF5E8]">Esc</span> to cancel.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t ind-modal-divider">
              <button
                type="button"
                onClick={() => setConfirmResignOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#244A3B] text-xs font-semibold hover:border-[#DFB247]/50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="shortcut-resign-confirm-btn"
                onClick={performResignAction}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors"
              >
                Resign
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
