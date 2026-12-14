import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  ArrowLeft,
  ArrowLeftRight,
  Bot,
  Check,
  Copy,
  Cpu,
  Download,
  Flag,
  Handshake,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Send,
  Settings2,
  ShieldAlert,
  Swords,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChessBoard } from '../components/ChessBoard';
import { CustomGameModal } from '../components/CustomGameModal';
import { EvalBar } from '../components/EvalBar';
import { engineClient } from '../chess/engineClient';
import { DIFFICULTY_CONFIG, evaluatePositionWhiteCp } from '../chess/engine';
import {
  applyCustomMove,
  chooseCustomAiMove,
  countKingsOnBoard,
  createCustomGame,
  customStateToFen,
  evaluateCustomPositionWhiteCp,
  getAttackedKingSquares,
  isStandardArmyConfig,
  STANDARD_ARMY,
  undoCustomMove,
  type CustomArmyCounts,
  type CustomGameState,
} from '../chess/customRules';
import { chessSound } from '../chess/sound';
import { formatClock, isUnlimitedTimeControl, parseTimeControl } from '../chess/validation';
import {
  acceptOnlineDraw,
  applyOwnCompletedGameStats,
  archiveFinishedSoloGame,
  cancelMatchmakingTicket,
  claimOnlineTimeout,
  createOnlineRoom,
  declineOnlineDraw,
  enterMatchmaking,
  joinRoomByCode,
  offerOnlineDraw,
  resignOnlineGame,
  sendGameChatMessage,
  submitOnlineMove,
  subscribeToGame,
  subscribeToGameMessages,
  subscribeToMatchmakingTicket,
} from '../lib/multiplayerService';
import { submitAbuseReport } from '../lib/socialService';
import {
  TIME_CONTROLS,
  type AiDifficulty,
  type ChessGameDoc,
  type GameChatMessage,
  type GameMode,
  type PieceColor,
} from '../chess/types';

export interface PlayLaunchConfig {
  mode: GameMode;
  timeControl?: string;
  openCustom?: boolean;
  spectateGameId?: string;
  joinCode?: string;
  autoStart?: boolean;
}

interface PlayPageProps {
  launchConfig: PlayLaunchConfig | null;
  onClearLaunch: () => void;
}

const AI_LEVELS: AiDifficulty[] = ['Beginner', 'Easy', 'Medium', 'Hard', 'Expert', 'Max'];

export function PlayPage({ launchConfig, onClearLaunch }: PlayPageProps) {
  const {
    profile,
    prefs,
    updatePreferences,
    notify,
    handleGoogleLogin,
    saveLocalGame,
    openGameInAnalysis,
    activeOnlineGameId,
    setActiveOnlineGameId,
    refreshProfile,
  } = useApp();

  // Lobby vs Active Game
  const [view, setView] = useState<'lobby' | 'playing'>('lobby');
  const [mode, setMode] = useState<GameMode>('ai');
  const [timeControl, setTimeControl] = useState('10+0');
  const [colorChoice, setColorChoice] = useState<'white' | 'black' | 'random'>('white');
  const [rated, setRated] = useState(true);
  const [roomVisibility, setRoomVisibility] = useState<'public' | 'private'>('private');

  // AI settings
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>('Medium');
  const [aiThinkMs, setAiThinkMs] = useState(600);
  const [aiWhiteLevel, setAiWhiteLevel] = useState<AiDifficulty>('Medium');
  const [aiBlackLevel, setAiBlackLevel] = useState<AiDifficulty>('Hard');
  const [aiVsAiRunning, setAiVsAiRunning] = useState(false);

  // Local / AI game state
  const [chess, setChess] = useState(() => new Chess());
  const [customGame, setCustomGame] = useState<CustomGameState | null>(null);
  const [whiteArmy, setWhiteArmy] = useState<CustomArmyCounts>(() => ({ ...STANDARD_ARMY }));
  const [blackArmy, setBlackArmy] = useState<CustomArmyCounts>(() => ({ ...STANDARD_ARMY }));
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [humanColor, setHumanColor] = useState<PieceColor>('w');
  const [whiteTimeMs, setWhiteTimeMs] = useState(600000);
  const [blackTimeMs, setBlackTimeMs] = useState(600000);
  const [manualResult, setManualResult] = useState<{ result: '1-0' | '0-1' | '1/2-1/2'; reason: string } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [evalCp, setEvalCp] = useState(0);
  const [mateIn, setMateIn] = useState<number | null>(null);
  const [hintMove, setHintMove] = useState<{ from: string; to: string } | null>(null);
  const [autoFlipLocal, setAutoFlipLocal] = useState(false);

  // Online / Friend Multiplayer State
  const [onlineGame, setOnlineGame] = useState<ChessGameDoc | null>(null);
  const [matchTicketId, setMatchTicketId] = useState<string | null>(null);
  const [searchingOnline, setSearchingOnline] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [chatMessages, setChatMessages] = useState<GameChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState<'cheating' | 'chat_abuse' | 'harassment' | 'other'>('cheating');
  const [reportDetails, setReportDetails] = useState('');
  const [customModalOpen, setCustomModalOpen] = useState(false);

  const savedGameIdsRef = useRef<Set<string>>(new Set());
  const onlineStatsAppliedRef = useRef<Set<string>>(new Set());
  const currentSessionIdRef = useRef(`local_${Date.now()}`);

  const isOnlineSession = Boolean(onlineGame);
  const isUnlimitedTime = onlineGame
    ? onlineGame.initialSeconds === 0 || isUnlimitedTimeControl(onlineGame.timeControl)
    : isUnlimitedTimeControl(timeControl);

  // Initialize a local/AI/AI-vs-AI match (with optional custom army composition)
  const startOfflineMatch = useCallback(
    (
      nextMode: GameMode,
      tcStr: string,
      chosenColor: 'white' | 'black' | 'random' = 'white',
      customArmies?: { white: CustomArmyCounts; black: CustomArmyCounts } | null,
    ) => {
      const tc = parseTimeControl(tcStr);
      const resolved: PieceColor =
        chosenColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : chosenColor === 'white' ? 'w' : 'b';
      setOnlineGame(null);
      setActiveOnlineGameId(null);
      setMode(nextMode);
      setTimeControl(tc.label);
      setHumanColor(resolved);
      setOrientation(resolved === 'w' ? 'white' : 'black');

      if (customArmies && !isStandardArmyConfig(customArmies.white, customArmies.black)) {
        const nextCustom = createCustomGame(customArmies.white, customArmies.black);
        setCustomGame(nextCustom);
        setChess(new Chess());
        setEvalCp(evaluateCustomPositionWhiteCp(nextCustom));
      } else {
        setCustomGame(null);
        setChess(new Chess());
        setEvalCp(0);
      }

      setWhiteTimeMs(tc.initialSeconds * 1000);
      setBlackTimeMs(tc.initialSeconds * 1000);
      setManualResult(null);
      setMateIn(null);
      setHintMove(null);
      setAiVsAiRunning(nextMode === 'ai_vs_ai');
      currentSessionIdRef.current = `local_${Date.now()}`;
      setView('playing');
    },
    [setActiveOnlineGameId],
  );

  // Handle launch shortcuts from HomePage or URL ?join=CODE
  useEffect(() => {
    if (!launchConfig) return;
    if (launchConfig.timeControl) {
      setTimeControl(launchConfig.timeControl);
    }
    if (launchConfig.spectateGameId) {
      setActiveOnlineGameId(launchConfig.spectateGameId);
      setMode('online');
      setView('playing');
    } else if (launchConfig.openCustom) {
      setCustomModalOpen(true);
      setView('lobby');
    } else if (launchConfig.mode === 'ai' || launchConfig.mode === 'local' || launchConfig.mode === 'ai_vs_ai') {
      startOfflineMatch(launchConfig.mode, launchConfig.timeControl ?? timeControl, colorChoice);
    } else {
      setMode(launchConfig.mode);
      setView('lobby');
    }
    onClearLaunch();
  }, [launchConfig, onClearLaunch, startOfflineMatch, timeControl, colorChoice, setActiveOnlineGameId]);

  // Subscribe to active online Firestore game
  useEffect(() => {
    if (!activeOnlineGameId) {
      setOnlineGame(null);
      setChatMessages([]);
      return;
    }
    setView('playing');
    const unsubGame = subscribeToGame(activeOnlineGameId, (docData) => {
      setOnlineGame(docData);
      if (docData) {
        setMode(docData.mode);
        setWhiteTimeMs(docData.whiteTimeMs);
        setBlackTimeMs(docData.blackTimeMs);
        if (profile && docData.blackUid === profile.uid) {
          setOrientation('black');
        } else if (profile && docData.whiteUid === profile.uid) {
          setOrientation('white');
        }
      }
    });
    const unsubMsg = subscribeToGameMessages(activeOnlineGameId, setChatMessages);
    return () => {
      unsubGame();
      unsubMsg();
    };
  }, [activeOnlineGameId, profile]);

  // Apply ELO update once when an online game finishes
  useEffect(() => {
    if (!onlineGame || !profile) return;
    if (onlineGame.status !== 'completed' || onlineGame.result === '*') return;
    if (!onlineGame.participantUids.includes(profile.uid)) return;
    if (onlineStatsAppliedRef.current.has(onlineGame.id)) return;
    onlineStatsAppliedRef.current.add(onlineGame.id);

    const amWhite = onlineGame.whiteUid === profile.uid;
    const outcome: 'win' | 'loss' | 'draw' =
      onlineGame.result === '1/2-1/2'
        ? 'draw'
        : (onlineGame.result === '1-0' && amWhite) || (onlineGame.result === '0-1' && !amWhite)
          ? 'win'
          : 'loss';
    const delta = onlineGame.rated ? (amWhite ? onlineGame.ratingDeltaWhite : onlineGame.ratingDeltaBlack) : 0;

    chessSound.playGameOver(outcome === 'win');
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

    void applyOwnCompletedGameStats(profile, outcome, delta)
      .then(() => refreshProfile())
      .catch(() => {});
  }, [onlineGame, profile, saveLocalGame, refreshProfile]);

  // Active board instance (either synced online game or local chess state)
  const displayChess = useMemo(() => {
    if (!onlineGame) return chess;
    const g = new Chess();
    if (onlineGame.pgn) {
      try {
        g.loadPgn(onlineGame.pgn);
        return g;
      } catch {
        // Fallback to FEN
      }
    }
    g.load(onlineGame.fen);
    return g;
  }, [onlineGame, chess]);

  const activeTurn: PieceColor = customGame ? customGame.turn : displayChess.turn();

  const moveHistory = useMemo(
    () => (customGame ? customGame.history.map((m) => m.san) : displayChess.history()),
    [customGame, displayChess],
  );
  const verboseHistory = displayChess.history({ verbose: true });
  const lastVerbose = verboseHistory.at(-1);
  const lastCustomMove = customGame?.history.at(-1);
  const lastMove = customGame
    ? lastCustomMove
      ? { from: lastCustomMove.from, to: lastCustomMove.to }
      : null
    : lastVerbose
      ? { from: lastVerbose.from, to: lastVerbose.to }
      : onlineGame?.lastMoveUci
        ? { from: onlineGame.lastMoveUci.slice(0, 2), to: onlineGame.lastMoveUci.slice(2, 4) }
        : null;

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

  // Persist completed offline games automatically
  useEffect(() => {
    if (isOnlineSession || !isGameOver || gameResult.result === '*') return;
    const sid = currentSessionIdRef.current;
    if (savedGameIdsRef.current.has(sid)) return;
    savedGameIdsRef.current.add(sid);

    const whiteName =
      mode === 'ai'
        ? humanColor === 'w'
          ? profile?.username || 'You'
          : `IND Engine (${aiDifficulty})`
        : mode === 'ai_vs_ai'
          ? `Engine (${aiWhiteLevel})`
          : 'White';
    const blackName =
      mode === 'ai'
        ? humanColor === 'b'
          ? profile?.username || 'You'
          : `IND Engine (${aiDifficulty})`
        : mode === 'ai_vs_ai'
          ? `Engine (${aiBlackLevel})`
          : 'Black';

    const recordFen = customGame ? customStateToFen(customGame) : chess.fen();
    const recordPgn = customGame
      ? customGame.history.map((m, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ${m.san}` : m.san)).join(' ')
      : chess.pgn();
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
    saveLocalGame(rec);

    const userWon =
      (humanColor === 'w' && gameResult.result === '1-0') ||
      (humanColor === 'b' && gameResult.result === '0-1');
    chessSound.playGameOver(userWon);

    if (profile && !customGame) {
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
    aiDifficulty,
    aiWhiteLevel,
    aiBlackLevel,
    timeControl,
    chess,
    customGame,
    saveLocalGame,
  ]);

  // Chess Clocks Ticker (skipped in Infinity / Unlimited time mode)
  useEffect(() => {
    if (view !== 'playing' || isGameOver || isUnlimitedTime) return;
    if (onlineGame && onlineGame.status !== 'active') return;
    if (mode === 'ai_vs_ai' && !aiVsAiRunning) return;
    if (moveHistory.length === 0) return;

    const timer = window.setInterval(() => {
      if (activeTurn === 'w') {
        setWhiteTimeMs((prev) => {
          const next = Math.max(0, prev - 250);
          if (next === 0 && !isOnlineSession) {
            setManualResult({ result: '0-1', reason: 'timeout' });
          }
          return next;
        });
      } else {
        setBlackTimeMs((prev) => {
          const next = Math.max(0, prev - 250);
          if (next === 0 && !isOnlineSession) {
            setManualResult({ result: '1-0', reason: 'timeout' });
          }
          return next;
        });
      }
    }, 250);

    return () => window.clearInterval(timer);
  }, [view, isGameOver, isUnlimitedTime, onlineGame, mode, aiVsAiRunning, moveHistory.length, activeTurn, isOnlineSession]);

  // AI Engine Turn Execution (Web Worker for standard chess, custom alpha-beta search for custom armies)
  useEffect(() => {
    if (view !== 'playing' || isOnlineSession || isGameOver) return;
    const turnNow = customGame ? customGame.turn : chess.turn();
    const isAiTurn =
      (mode === 'ai' && turnNow !== humanColor) || (mode === 'ai_vs_ai' && aiVsAiRunning);
    if (!isAiTurn) return;

    let cancelled = false;
    setThinking(true);
    const level =
      mode === 'ai_vs_ai' ? (turnNow === 'w' ? aiWhiteLevel : aiBlackLevel) : aiDifficulty;
    const thinkBudget = mode === 'ai_vs_ai' ? 350 : aiThinkMs;
    const delayMs = mode === 'ai_vs_ai' ? 420 : 180;

    const timeout = window.setTimeout(async () => {
      try {
        if (customGame) {
          const pick = chooseCustomAiMove(customGame, level, thinkBudget);
          if (cancelled || !pick) return;
          const applied = applyCustomMove(customGame, pick.move.from, pick.move.to, pick.move.promotion);
          if (applied) {
            const tc = parseTimeControl(timeControl);
            if (!tc.isUnlimited) {
              if (applied.move.color === 'w') {
                setWhiteTimeMs((t) => t + tc.incrementSeconds * 1000);
              } else {
                setBlackTimeMs((t) => t + tc.incrementSeconds * 1000);
              }
            }
            const nextAttacked = getAttackedKingSquares(applied.nextState, applied.nextState.turn);
            if (nextAttacked.length > 0) chessSound.playCheck();
            else if (applied.move.captured) chessSound.playCapture();
            else chessSound.playMove();

            setCustomGame(applied.nextState);
            setEvalCp(pick.evalCpWhite);
            setMateIn(null);
            setHintMove(null);
          }
          return;
        }

        const res = await engineClient.searchBestMove(chess.fen(), level, thinkBudget);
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
            if (applied.color === 'w') {
              setWhiteTimeMs((t) => t + tc.incrementSeconds * 1000);
            } else {
              setBlackTimeMs((t) => t + tc.incrementSeconds * 1000);
            }
          }
          if (next.inCheck()) chessSound.playCheck();
          else if (applied.captured) chessSound.playCapture();
          else if (applied.san.startsWith('O-O')) chessSound.playCastle();
          else chessSound.playMove();

          setChess(next);
          setEvalCp(res.evalCpWhite);
          setMateIn(res.mateIn);
          setHintMove(null);
        }
      } finally {
        if (!cancelled) setThinking(false);
      }
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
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
    aiDifficulty,
    aiThinkMs,
    timeControl,
  ]);

  // Handle a player move on the board
  async function handleBoardMove(from: Square, to: Square, promotion?: PieceSymbol) {
    setHintMove(null);

    if (onlineGame) {
      if (!profile) return;
      if (onlineGame.status !== 'active') return;
      const myColor: PieceColor | null =
        onlineGame.whiteUid === profile.uid
          ? 'w'
          : onlineGame.blackUid === profile.uid
            ? 'b'
            : null;
      if (!myColor || onlineGame.turn !== myColor) return;

      try {
        const ok = await submitOnlineMove(
          onlineGame,
          from,
          to,
          promotion,
          whiteTimeMs,
          blackTimeMs,
          profile,
        );
        if (ok) {
          chessSound.playMove();
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Move could not be saved.', 'error');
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
        if (applied.move.color === 'w') {
          setWhiteTimeMs((t) => t + tc.incrementSeconds * 1000);
        } else {
          setBlackTimeMs((t) => t + tc.incrementSeconds * 1000);
        }
      }

      const nextAttacked = getAttackedKingSquares(applied.nextState, applied.nextState.turn);
      if (nextAttacked.length > 0) chessSound.playCheck();
      else if (applied.move.captured) chessSound.playCapture();
      else chessSound.playMove();

      setCustomGame(applied.nextState);
      setEvalCp(evaluateCustomPositionWhiteCp(applied.nextState));
      setMateIn(null);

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
      if (applied.color === 'w') {
        setWhiteTimeMs((t) => t + tc.incrementSeconds * 1000);
      } else {
        setBlackTimeMs((t) => t + tc.incrementSeconds * 1000);
      }
    }

    if (next.inCheck()) chessSound.playCheck();
    else if (applied.captured) chessSound.playCapture();
    else if (applied.san.startsWith('O-O')) chessSound.playCastle();
    else chessSound.playMove();

    setChess(next);
    setEvalCp(evaluatePositionWhiteCp(next));
    setMateIn(null);

    if (mode === 'local' && autoFlipLocal) {
      setOrientation(next.turn() === 'w' ? 'white' : 'black');
    }
  }

  async function handleHint() {
    if (isOnlineSession || isGameOver || thinking) return;
    setThinking(true);
    try {
      if (customGame) {
        const pick = chooseCustomAiMove(customGame, 'Hard', 300);
        if (pick) {
          setHintMove({ from: pick.move.from, to: pick.move.to });
          setEvalCp(pick.evalCpWhite);
          setMateIn(null);
          notify(`Engine suggestion: ${pick.move.san}`, 'info');
        }
        return;
      }
      const res = await engineClient.searchBestMove(chess.fen(), 'Hard', 500, true);
      if (res) {
        setHintMove({ from: res.bestMoveUci.slice(0, 2), to: res.bestMoveUci.slice(2, 4) });
        setEvalCp(res.evalCpWhite);
        setMateIn(res.mateIn);
        notify(`Engine suggestion: ${res.bestMoveSan}`, 'info');
      }
    } finally {
      setThinking(false);
    }
  }

  function handleUndo() {
    if (isOnlineSession || moveHistory.length === 0 || thinking) return;
    if (customGame) {
      let prev = undoCustomMove(customGame);
      if (mode === 'ai' && prev && prev.history.length > 0 && prev.turn !== humanColor) {
        prev = undoCustomMove(prev);
      }
      if (prev) {
        setCustomGame(prev);
        setManualResult(null);
        setHintMove(null);
        setEvalCp(evaluateCustomPositionWhiteCp(prev));
        notify('Takeback applied.', 'info');
      }
      return;
    }
    const next = new Chess();
    if (chess.pgn()) next.loadPgn(chess.pgn());
    next.undo();
    if (mode === 'ai' && next.history().length > 0 && next.turn() !== humanColor) {
      next.undo();
    }
    setChess(next);
    setManualResult(null);
    setHintMove(null);
    setEvalCp(evaluatePositionWhiteCp(next));
    notify('Takeback applied.', 'info');
  }

  // Online Matchmaking Actions
  async function handleStartMatchmaking() {
    if (!profile) {
      notify('Sign in with Google to play online matches.', 'info');
      await handleGoogleLogin();
      return;
    }
    setSearchingOnline(true);
    try {
      const res = await enterMatchmaking(profile, timeControl, rated);
      if (res.matchedGameId) {
        setSearchingOnline(false);
        setActiveOnlineGameId(res.matchedGameId);
        notify('Match found! Game started.', 'success');
      } else if (res.ticketId) {
        setMatchTicketId(res.ticketId);
        const unsub = subscribeToMatchmakingTicket(res.ticketId, (gid) => {
          unsub();
          setSearchingOnline(false);
          setMatchTicketId(null);
          setActiveOnlineGameId(gid);
          notify('Opponent found! Game started.', 'success');
        });
      }
    } catch (err) {
      setSearchingOnline(false);
      notify(err instanceof Error ? err.message : 'Matchmaking failed.', 'error');
    }
  }

  async function handleCancelMatchmaking() {
    if (matchTicketId) {
      await cancelMatchmakingTicket(matchTicketId);
    }
    setMatchTicketId(null);
    setSearchingOnline(false);
  }

  async function handleCreateFriendRoom(customVisibility?: 'public' | 'private') {
    if (!profile) {
      notify('Sign in with Google to create online rooms.', 'info');
      await handleGoogleLogin();
      return;
    }
    try {
      const { gameId, roomCode } = await createOnlineRoom(profile, {
        mode: customVisibility ? 'custom' : 'friend',
        colorChoice,
        timeControl,
        rated,
        visibility: customVisibility ?? roomVisibility,
      });
      setCustomModalOpen(false);
      setActiveOnlineGameId(gameId);
      notify(`Room ${roomCode} created! Share the code with your friend.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create room.', 'error');
    }
  }

  async function handleJoinRoomCode(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) {
      notify('Sign in with Google to join a room.', 'info');
      await handleGoogleLogin();
      return;
    }
    try {
      const gid = await joinRoomByCode(joinCodeInput, profile);
      setJoinCodeInput('');
      setActiveOnlineGameId(gid);
      notify('Joined room!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to join room.', 'error');
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!onlineGame || !profile || !chatInput.trim()) return;
    try {
      await sendGameChatMessage(onlineGame.id, profile, chatInput);
      setChatInput('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not send message.', 'error');
    }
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
    const pgn = customGame
      ? customGame.history
          .map((m, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ${m.san}` : m.san))
          .join(' ')
      : displayChess.pgn();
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

  const allowedColor: PieceColor | 'both' = onlineGame
    ? myOnlineColor ?? 'w'
    : mode === 'ai'
      ? humanColor
      : 'both';

  const boardInteractive = onlineGame
    ? onlineGame.status === 'active' && Boolean(myOnlineColor)
    : !isGameOver && !thinking && mode !== 'ai_vs_ai';

  const whiteKingsLeft = customGame ? countKingsOnBoard(customGame.board, 'w') : 1;
  const blackKingsLeft = customGame ? countKingsOnBoard(customGame.board, 'b') : 1;

  // Player banners (top vs bottom based on board orientation)
  const whiteBanner = onlineGame
    ? { name: onlineGame.whiteName, sub: `${onlineGame.whiteRating} ELO`, time: whiteTimeMs, isTurn: activeTurn === 'w' }
    : {
        name:
          mode === 'ai'
            ? humanColor === 'w'
              ? profile?.username || 'You'
              : `IND Engine (${aiDifficulty})`
            : mode === 'ai_vs_ai'
              ? `White Engine (${aiWhiteLevel})`
              : 'White Player',
        sub: [
          mode === 'ai' && humanColor === 'b'
            ? `~${DIFFICULTY_CONFIG[aiDifficulty].estimatedElo} ELO`
            : mode === 'ai_vs_ai'
              ? `~${DIFFICULTY_CONFIG[aiWhiteLevel].estimatedElo} ELO`
              : 'White',
          customGame?.startingMultiKing ? `♔ ${whiteKingsLeft} king${whiteKingsLeft === 1 ? '' : 's'}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        time: whiteTimeMs,
        isTurn: activeTurn === 'w',
      };

  const blackBanner = onlineGame
    ? { name: onlineGame.blackName, sub: `${onlineGame.blackRating} ELO`, time: blackTimeMs, isTurn: activeTurn === 'b' }
    : {
        name:
          mode === 'ai'
            ? humanColor === 'b'
              ? profile?.username || 'You'
              : `IND Engine (${aiDifficulty})`
            : mode === 'ai_vs_ai'
              ? `Black Engine (${aiBlackLevel})`
              : 'Black Player',
        sub: [
          mode === 'ai' && humanColor === 'w'
            ? `~${DIFFICULTY_CONFIG[aiDifficulty].estimatedElo} ELO`
            : mode === 'ai_vs_ai'
              ? `~${DIFFICULTY_CONFIG[aiBlackLevel].estimatedElo} ELO`
              : 'Black',
          customGame?.startingMultiKing ? `♚ ${blackKingsLeft} king${blackKingsLeft === 1 ? '' : 's'}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        time: blackTimeMs,
        isTurn: activeTurn === 'b',
      };

  const topPlayer = orientation === 'white' ? blackBanner : whiteBanner;
  const bottomPlayer = orientation === 'white' ? whiteBanner : blackBanner;

  // --- LOBBY VIEW ---
  if (view === 'lobby') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold text-[#141D18] dark:text-[#F2F4EE]">
              Play Chess
            </h1>
            <p className="text-sm text-[#55635B] dark:text-[#9AA89F] mt-1">
              Choose your opponent, time control, and arena.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCustomModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] bg-white dark:bg-[#151D19] text-xs font-semibold hover:border-[#1F5E3B] dark:hover:border-[#B8E08A]"
          >
            <Settings2 size={15} />
            Custom game setup
          </button>
        </div>

        {/* Mode Selector Tabs */}
        <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-[#EAEFE8] dark:bg-[#151D19] border border-[#DCE3DA] dark:border-[#28352E]">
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
                onClick={() => setMode(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-[#223026] text-[#141D18] dark:text-[#B8E08A] shadow-xs'
                    : 'text-[#55635B] dark:text-[#9AA89F] hover:text-[#141D18] dark:hover:text-white'
                }`}
              >
                <Icon size={15} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Mode Configuration Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-6 space-y-5">
            {mode === 'ai' && (
              <>
                <div>
                  <h2 className="text-xl font-semibold">Play vs Computer</h2>
                  <p className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-1">
                    Powered by an off-thread iterative-deepening alpha-beta engine with quiescence search and opening book.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-2">Engine Strength</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {AI_LEVELS.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => {
                          setAiDifficulty(lvl);
                          setAiThinkMs(DIFFICULTY_CONFIG[lvl].defaultTimeMs);
                        }}
                        className={`p-3 rounded-lg border text-left transition-colors ${
                          aiDifficulty === lvl
                            ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#EFF5EE] dark:bg-[#202F24]'
                            : 'border-[#DCE3DA] dark:border-[#2A3730] bg-[#F7F8F5] dark:bg-[#1A241F]'
                        }`}
                      >
                        <div className="text-sm font-semibold">{lvl}</div>
                        <div className="text-xs font-mono-num text-[#55635B] dark:text-[#9AA89F]">
                          ~{DIFFICULTY_CONFIG[lvl].estimatedElo} ELO
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-2">Your Color</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['white', 'random', 'black'] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setColorChoice(c)}
                          className={`py-2 rounded-lg border text-xs font-semibold capitalize ${
                            colorChoice === c
                              ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#EFF5EE] dark:bg-[#202F24]'
                              : 'border-[#DCE3DA] dark:border-[#2A3730]'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="ai-think-time" className="block text-xs font-semibold mb-2">
                      Thinking time: <span className="font-mono-num">{aiThinkMs}ms</span>
                    </label>
                    <input
                      id="ai-think-time"
                      type="range"
                      min={200}
                      max={2600}
                      step={100}
                      value={aiThinkMs}
                      onChange={(e) => setAiThinkMs(Number(e.target.value))}
                      className="w-full accent-[#1F5E3B]"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => startOfflineMatch('ai', timeControl, colorChoice)}
                  className="w-full py-3 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-sm font-semibold hover:opacity-90"
                >
                  Start match vs {aiDifficulty} engine
                </button>
              </>
            )}

            {mode === 'online' && (
              <>
                <div>
                  <h2 className="text-xl font-semibold">Online Matchmaking</h2>
                  <p className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-1">
                    Join the live Firebase matchmaking queue for synchronized 1v1 matches.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-2">Match Type</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRated(true)}
                      className={`py-2.5 rounded-lg border text-xs font-semibold ${
                        rated
                          ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#EFF5EE] dark:bg-[#202F24]'
                          : 'border-[#DCE3DA] dark:border-[#2A3730]'
                      }`}
                    >
                      Rated (Updates ELO)
                    </button>
                    <button
                      type="button"
                      onClick={() => setRated(false)}
                      className={`py-2.5 rounded-lg border text-xs font-semibold ${
                        !rated
                          ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#EFF5EE] dark:bg-[#202F24]'
                          : 'border-[#DCE3DA] dark:border-[#2A3730]'
                      }`}
                    >
                      Casual (Unrated)
                    </button>
                  </div>
                </div>

                {searchingOnline ? (
                  <div className="p-5 rounded-xl border border-[#1F5E3B]/40 dark:border-[#B8E08A]/40 bg-[#EFF5EE] dark:bg-[#1C2A21] flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <Loader2 size={20} className="animate-spin text-[#1F5E3B] dark:text-[#B8E08A]" />
                      <div>
                        <div className="text-sm font-semibold">Searching for opponent ({timeControl})</div>
                        <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">
                          Waiting in live matchmaking queue...
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCancelMatchmaking()}
                      className="px-3.5 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleStartMatchmaking()}
                    className="w-full py-3 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-sm font-semibold hover:opacity-90"
                  >
                    {profile ? `Find ${rated ? 'rated' : 'casual'} opponent (${timeControl})` : 'Sign in with Google to play online'}
                  </button>
                )}
              </>
            )}

            {mode === 'friend' && (
              <>
                <div>
                  <h2 className="text-xl font-semibold">Play a Friend</h2>
                  <p className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-1">
                    Create a private room with a shareable 6-character code, or enter a code from a friend.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-2">Choose Your Color</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['white', 'random', 'black'] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColorChoice(c)}
                        className={`py-2 rounded-lg border text-xs font-semibold capitalize ${
                          colorChoice === c
                            ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#EFF5EE] dark:bg-[#202F24]'
                            : 'border-[#DCE3DA] dark:border-[#2A3730]'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCreateFriendRoom('private')}
                  className="w-full py-3 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-sm font-semibold hover:opacity-90"
                >
                  Create private room ({timeControl})
                </button>

                <form onSubmit={handleJoinRoomCode} className="pt-4 border-t border-[#E7ECE5] dark:border-[#24312A] space-y-2">
                  <label htmlFor="join-room-input" className="block text-xs font-semibold">
                    Join an existing room by code
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="join-room-input"
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      placeholder="Enter 6-character code (e.g. K7M4P2)"
                      maxLength={12}
                      className="flex-1 px-3 py-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] text-sm font-mono-num uppercase"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2.5 rounded-lg border border-[#1F5E3B] dark:border-[#B8E08A] text-[#1F5E3B] dark:text-[#B8E08A] text-xs font-semibold hover:bg-[#EFF5EE] dark:hover:bg-[#202F24] whitespace-nowrap shrink-0"
                    >
                      Join room
                    </button>
                  </div>
                </form>
              </>
            )}

            {mode === 'local' && (
              <>
                <div>
                  <h2 className="text-xl font-semibold">Two Players (Same Device)</h2>
                  <p className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-1">
                    Full over-the-board play with dual chess clocks, undo, flip, and move recording.
                  </p>
                </div>
                <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoFlipLocal}
                    onChange={(e) => setAutoFlipLocal(e.target.checked)}
                    className="accent-[#1F5E3B]"
                  />
                  <span>Automatically flip board after each turn</span>
                </label>
                <button
                  type="button"
                  onClick={() => startOfflineMatch('local', timeControl, 'white')}
                  className="w-full py-3 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-sm font-semibold hover:opacity-90"
                >
                  Start 2-player local match ({timeControl})
                </button>
              </>
            )}

            {mode === 'ai_vs_ai' && (
              <>
                <div>
                  <h2 className="text-xl font-semibold">AI vs AI Exhibition</h2>
                  <p className="text-xs text-[#55635B] dark:text-[#9AA89F] mt-1">
                    Watch two engine levels battle with live evaluation bar and pause/resume controls.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ai-white-sel" className="block text-xs font-semibold mb-1.5">
                      White Engine
                    </label>
                    <select
                      id="ai-white-sel"
                      value={aiWhiteLevel}
                      onChange={(e) => setAiWhiteLevel(e.target.value as AiDifficulty)}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] text-sm"
                    >
                      {AI_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l} (~{DIFFICULTY_CONFIG[l].estimatedElo})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ai-black-sel" className="block text-xs font-semibold mb-1.5">
                      Black Engine
                    </label>
                    <select
                      id="ai-black-sel"
                      value={aiBlackLevel}
                      onChange={(e) => setAiBlackLevel(e.target.value as AiDifficulty)}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] text-sm"
                    >
                      {AI_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l} (~{DIFFICULTY_CONFIG[l].estimatedElo})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => startOfflineMatch('ai_vs_ai', timeControl, 'white')}
                  className="w-full py-3 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-sm font-semibold hover:opacity-90"
                >
                  Start AI vs AI match
                </button>
              </>
            )}
          </div>

          {/* Right Panel: Time Control Grid */}
          <div className="lg:col-span-5 rounded-2xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-6">
            <h3 className="text-sm font-semibold mb-3">Time Control</h3>
            <div className="grid grid-cols-3 gap-2">
              {TIME_CONTROLS.map((tc) => (
                <button
                  key={tc.id}
                  type="button"
                  onClick={() => setTimeControl(tc.id)}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    timeControl === tc.id
                      ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#EFF5EE] dark:bg-[#202F24]'
                      : 'border-[#DCE3DA] dark:border-[#2A3730] bg-[#F7F8F5] dark:bg-[#1A241F]'
                  }`}
                >
                  <div className="font-mono-num text-sm font-semibold">{tc.label}</div>
                  <div className="text-[11px] text-[#55635B] dark:text-[#9AA89F] mt-0.5">{tc.category}</div>
                </button>
              ))}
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
            onStartOffline={(nextMode) => {
              setCustomModalOpen(false);
              startOfflineMatch(nextMode, timeControl, colorChoice, {
                white: whiteArmy,
                black: blackArmy,
              });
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            setAiVsAiRunning(false);
            setActiveOnlineGameId(null);
            setView('lobby');
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#55635B] dark:text-[#9AA89F] hover:text-[#141D18] dark:hover:text-white"
        >
          <ArrowLeft size={15} />
          Back to play lobby
        </button>

        <div className="flex items-center gap-3 text-xs text-[#55635B] dark:text-[#9AA89F]">
          <span className="font-semibold text-[#141D18] dark:text-[#F2F4EE] uppercase">
            {onlineGame
              ? isSpectating
                ? 'Spectating Live'
                : `${onlineGame.mode} · ${onlineGame.rated ? 'Rated' : 'Casual'}`
              : customGame
                ? `Custom Army · ${mode.replace('_', ' ')}`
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
                  const shareUrl = `${window.location.origin}${window.location.pathname}?join=${onlineGame.roomCode}`;
                  void navigator.clipboard?.writeText(shareUrl);
                  setCopiedCode(true);
                  notify(`Copied invite link for room ${onlineGame.roomCode}`, 'success');
                  setTimeout(() => setCopiedCode(false), 2000);
                }}
                className="inline-flex items-center gap-1 font-mono-num font-semibold text-[#1F5E3B] dark:text-[#B8E08A]"
              >
                Code {onlineGame.roomCode}
                {copiedCode ? <Check size={13} /> : <Copy size={13} />}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Board + Sidebar Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Board Column */}
        <div className="lg:col-span-7 xl:col-span-7 flex flex-col gap-2.5 max-w-[650px] w-full mx-auto lg:mx-0">
          {/* Top Player Bar */}
          <div className="flex items-center justify-between gap-3 px-1">
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate text-[#141D18] dark:text-[#F2F4EE]">
                {topPlayer.name}
              </div>
              <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">{topPlayer.sub}</div>
            </div>
            <div
              className={`px-3 py-1.5 rounded-lg font-mono-num text-base font-semibold border ${
                topPlayer.isTurn && !isGameOver
                  ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#EFF5EE] dark:bg-[#203125] text-[#141D18] dark:text-[#F2F4EE]'
                  : 'border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] text-[#55635B] dark:text-[#9AA89F]'
              }`}
            >
              {formatClock(topPlayer.time, isUnlimitedTime)}
            </div>
          </div>

          {/* EvalBar + ChessBoard */}
          <div className="flex items-stretch gap-2.5">
            {!isOnlineSession && (
              <EvalBar evalCpWhite={evalCp} mateIn={mateIn} orientation={orientation} />
            )}
            <div className="flex-1 min-w-0">
              <ChessBoard
                fen={displayChess.fen()}
                customState={customGame}
                orientation={orientation}
                boardTheme={prefs.boardTheme}
                showCoordinates={prefs.showCoordinates}
                interactive={boardInteractive}
                allowedColor={allowedColor}
                lastMove={lastMove}
                hintMove={hintMove}
                onMove={handleBoardMove}
              />
            </div>
          </div>

          {/* Bottom Player Bar */}
          <div className="flex items-center justify-between gap-3 px-1">
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate text-[#141D18] dark:text-[#F2F4EE]">
                {bottomPlayer.name}
              </div>
              <div className="text-xs text-[#55635B] dark:text-[#9AA89F]">{bottomPlayer.sub}</div>
            </div>
            <div
              className={`px-3 py-1.5 rounded-lg font-mono-num text-base font-semibold border ${
                bottomPlayer.isTurn && !isGameOver
                  ? 'border-[#1F5E3B] dark:border-[#B8E08A] bg-[#EFF5EE] dark:bg-[#203125] text-[#141D18] dark:text-[#F2F4EE]'
                  : 'border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] text-[#55635B] dark:text-[#9AA89F]'
              }`}
            >
              {formatClock(bottomPlayer.time, isUnlimitedTime)}
            </div>
          </div>

          {/* Compact Board Toolbar */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              aria-label="Flip board"
              title="Flip board"
              className="p-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-white dark:bg-[#151D19] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A]"
            >
              <ArrowLeftRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => updatePreferences({ soundEnabled: !prefs.soundEnabled })}
              aria-label={prefs.soundEnabled ? 'Mute sound' : 'Unmute sound'}
              title={prefs.soundEnabled ? 'Mute sound' : 'Unmute sound'}
              className="p-2.5 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-white dark:bg-[#151D19] hover:border-[#1F5E3B] dark:hover:border-[#B8E08A]"
            >
              {prefs.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            {!isOnlineSession && mode !== 'ai_vs_ai' && (
              <>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={moveHistory.length === 0 || thinking}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-white dark:bg-[#151D19] text-xs font-semibold disabled:opacity-40"
                >
                  <RotateCcw size={14} />
                  Takeback
                </button>
                {mode === 'ai' && (
                  <button
                    type="button"
                    onClick={() => void handleHint()}
                    disabled={isGameOver || thinking}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-white dark:bg-[#151D19] text-xs font-semibold disabled:opacity-40"
                  >
                    <Lightbulb size={14} />
                    Hint
                  </button>
                )}
              </>
            )}

            {mode === 'ai_vs_ai' && !isGameOver && (
              <button
                type="button"
                onClick={() => setAiVsAiRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold"
              >
                {aiVsAiRunning ? <Pause size={14} /> : <Play size={14} />}
                {aiVsAiRunning ? 'Pause' : 'Resume'}
              </button>
            )}

            <span className="ml-auto text-xs font-medium text-[#55635B] dark:text-[#9AA89F]">
              {thinking ? 'Engine thinking...' : gameResult.label}
            </span>
          </div>
        </div>

        {/* Right Sidebar: Controls, Move Notation, Online Chat */}
        <aside className="lg:col-span-5 space-y-4">
          {/* Online Draw Offer Banner */}
          {onlineGame &&
            profile &&
            onlineGame.status === 'active' &&
            onlineGame.drawOfferBy &&
            onlineGame.drawOfferBy !== profile.uid &&
            myOnlineColor && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold">Opponent offered a draw</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void acceptOnlineDraw(onlineGame, profile)}
                    className="px-3 py-1.5 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => void declineOnlineDraw(onlineGame.id)}
                    className="px-3 py-1.5 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold"
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}

          {/* Game Over Summary Card */}
          {isGameOver && (
            <div className="rounded-xl border border-[#1F5E3B]/40 dark:border-[#B8E08A]/40 bg-[#EFF5EE] dark:bg-[#1B2B20] p-4 space-y-3">
              <div>
                <div className="text-xs font-semibold text-[#1F5E3B] dark:text-[#B8E08A]">
                  Match finished · {gameResult.result}
                </div>
                <div className="text-base font-semibold mt-0.5">{gameResult.label}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {!isOnlineSession ? (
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
                    className="px-3.5 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold"
                  >
                    Play again
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleCreateFriendRoom('private')}
                    className="px-3.5 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411] text-xs font-semibold"
                  >
                    Rematch room
                  </button>
                )}
                {!customGame && (
                  <button
                    type="button"
                    onClick={() => openGameInAnalysis(displayChess.pgn())}
                    disabled={!displayChess.pgn()}
                    className="px-3.5 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] bg-white dark:bg-[#151D19] text-xs font-semibold disabled:opacity-40"
                  >
                    Analyze game
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Move List Panel */}
          <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold">Move History</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPgn}
                  disabled={moveHistory.length === 0}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#55635B] dark:text-[#9AA89F] hover:text-[#141D18] dark:hover:text-white disabled:opacity-40"
                >
                  <Download size={13} />
                  PGN
                </button>
                <span className="font-mono-num text-xs text-[#55635B] dark:text-[#9AA89F]">
                  {moveHistory.length} plies
                </span>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-[#EFF2EC] dark:divide-[#222E27]">
              {movePairs.length === 0 ? (
                <p className="text-xs text-[#55635B] dark:text-[#9AA89F] py-8 text-center">
                  Make the first move to begin the game record.
                </p>
              ) : (
                movePairs.map((row) => (
                  <div
                    key={row.num}
                    className="grid grid-cols-12 py-1.5 px-2 text-xs font-mono-num odd:bg-[#F7F8F5] dark:odd:bg-[#1A241F]"
                  >
                    <span className="col-span-2 text-[#6B7A70] dark:text-[#7E8E84]">{row.num}.</span>
                    <span className="col-span-5 font-medium">{row.white}</span>
                    <span className="col-span-5 font-medium">{row.black}</span>
                  </div>
                ))
              )}
            </div>

            {/* Game Action Buttons */}
            <div className="mt-4 pt-3 border-t border-[#E7ECE5] dark:border-[#24312A] flex flex-wrap gap-2">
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
                    className="flex-1 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold hover:bg-[#F6F7F4] dark:hover:bg-[#1C2620]"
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
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-500/10"
                    >
                      <Flag size={13} />
                      Resign
                    </button>
                  )}
                </>
              ) : (
                onlineGame &&
                profile &&
                myOnlineColor &&
                onlineGame.status === 'active' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void offerOnlineDraw(onlineGame.id, profile.uid)}
                      disabled={onlineGame.drawOfferBy === profile.uid}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold disabled:opacity-50"
                    >
                      <Handshake size={14} />
                      {onlineGame.drawOfferBy === profile.uid ? 'Draw offered' : 'Offer draw'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void resignOnlineGame(onlineGame, profile.uid, profile)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-semibold"
                    >
                      <Flag size={14} />
                      Resign
                    </button>
                    {!isUnlimitedTime &&
                      ((myOnlineColor === 'w' && blackTimeMs <= 0) ||
                        (myOnlineColor === 'b' && whiteTimeMs <= 0)) && (
                        <button
                          type="button"
                          onClick={() =>
                            void claimOnlineTimeout(
                              onlineGame,
                              myOnlineColor === 'w' ? 'b' : 'w',
                              profile,
                            )
                          }
                          className="px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold"
                        >
                          Claim timeout
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      aria-label="Report player"
                      title="Report player"
                      className="ml-auto p-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-[#55635B] dark:text-[#9AA89F] hover:text-red-500"
                    >
                      <ShieldAlert size={15} />
                    </button>
                  </>
                )
              )}
            </div>
          </div>

          {/* Live In-Game Chat (Online Games) */}
          {onlineGame && (
            <div className="rounded-xl border border-[#DCE3DA] dark:border-[#28352E] bg-white dark:bg-[#151D19] p-4 flex flex-col">
              <h3 className="text-sm font-semibold mb-2">Match Chat</h3>
              <div className="max-h-44 overflow-y-auto space-y-2 mb-3 pr-1">
                {chatMessages.length === 0 ? (
                  <p className="text-xs text-[#55635B] dark:text-[#9AA89F]">
                    Say hello or good luck. Links and spam are automatically blocked.
                  </p>
                ) : (
                  chatMessages.map((m) => (
                    <div key={m.id} className="text-xs leading-relaxed">
                      <span className="font-semibold text-[#1F5E3B] dark:text-[#B8E08A] mr-1.5">
                        {m.senderName}:
                      </span>
                      <span>{m.text}</span>
                    </div>
                  ))
                )}
              </div>
              {myOnlineColor && (
                <form onSubmit={handleSendChat} className="flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    maxLength={280}
                    placeholder="Type a message..."
                    className="flex-1 px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] text-xs"
                  />
                  <button
                    type="submit"
                    aria-label="Send chat message"
                    className="px-3 py-2 rounded-lg bg-[#1F5E3B] dark:bg-[#B8E08A] text-white dark:text-[#0E1411]"
                  >
                    <Send size={14} />
                  </button>
                </form>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Report Modal */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Report player"
        >
          <form
            onSubmit={handleReportSubmit}
            className="w-full max-w-md rounded-2xl border border-[#DCE3DA] dark:border-[#2E3C34] bg-white dark:bg-[#151D19] p-6 space-y-4"
          >
            <h2 className="font-display text-xl font-semibold">Report Fair Play or Chat Abuse</h2>
            <div>
              <label htmlFor="rep-cat" className="block text-xs font-semibold mb-1.5">
                Category
              </label>
              <select
                id="rep-cat"
                value={reportCategory}
                onChange={(e) =>
                  setReportCategory(e.target.value as 'cheating' | 'chat_abuse' | 'harassment' | 'other')
                }
                className="w-full px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] text-sm"
              >
                <option value="cheating">Suspected engine assistance</option>
                <option value="chat_abuse">Chat abuse or spam</option>
                <option value="harassment">Harassment</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="rep-details" className="block text-xs font-semibold mb-1.5">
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
                className="w-full px-3 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#F7F8F5] dark:bg-[#1B2520] text-sm resize-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#CFD8CB] dark:border-[#314138] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold"
              >
                Submit report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
