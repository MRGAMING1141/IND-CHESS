import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  History,
  Microscope,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { DocumentSnapshot } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { fetchUserGameHistory } from '../lib/multiplayerService';
import { resolveLocalHistoryOutcome } from '../chess/hardening';
import type { ChessGameDoc, GameMode } from '../chess/types';

interface UnifiedGameRow {
  id: string;
  source: 'cloud' | 'local';
  mode: GameMode;
  whiteName: string;
  blackName: string;
  timeControl: string;
  result: '*' | '1-0' | '0-1' | '1/2-1/2';
  resultReason: string;
  moveCount: number;
  pgn: string;
  ratingDelta: number;
  dateMs: number;
  outcomeForMe: 'win' | 'loss' | 'draw' | 'other';
}

function formatModeLabel(mode: GameMode): string {
  switch (mode) {
    case 'online':
      return 'Online';
    case 'friend':
      return 'Friend';
    case 'custom':
      return 'Custom';
    case 'ai':
      return 'vs Computer';
    case 'local':
      return 'Local 2P';
    case 'ai_vs_ai':
      return 'AI vs AI';
  }
}

function formatDateLabel(ms: number): string {
  if (!ms) return 'Recent';
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'Recent';
  }
}

export function HistoryPage() {
  const { profile, localGames, openGameInAnalysis, notify, setPage } = useApp();
  const [cloudGames, setCloudGames] = useState<ChessGameDoc[]>([]);
  const [historyCursor, setHistoryCursor] = useState<DocumentSnapshot | null>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | GameMode>('all');
  const [resultFilter, setResultFilter] = useState<'all' | 'win' | 'loss' | 'draw'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadCloudHistory = useCallback(async (uid: string) => {
    setLoading(true);
    try {
      const res = await fetchUserGameHistory(uid, { cursor: null, pageSize: 20 });
      setCloudGames(res.games);
      setHistoryCursor(res.lastCursor);
      setHasMoreHistory(res.hasMore);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOlderHistory = useCallback(async (uid: string) => {
    if (!historyCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchUserGameHistory(uid, { cursor: historyCursor, pageSize: 20 });
      setCloudGames((prev) => {
        const seen = new Set(prev.map((g) => g.id));
        const next = [...prev];
        for (const g of res.games) {
          if (!seen.has(g.id)) next.push(g);
        }
        return next;
      });
      setHistoryCursor(res.lastCursor);
      setHasMoreHistory(res.hasMore);
    } catch {
      // Non-fatal
    } finally {
      setLoadingMore(false);
    }
  }, [historyCursor, loadingMore]);

  useEffect(() => {
    if (!profile?.uid) {
      setCloudGames([]);
      setHistoryCursor(null);
      setHasMoreHistory(false);
      return;
    }
    void loadCloudHistory(profile.uid);
  }, [profile?.uid, loadCloudHistory]);

  const rows = useMemo<UnifiedGameRow[]>(() => {
    const myUid = profile?.uid;
    const mappedCloud: UnifiedGameRow[] = cloudGames
      .filter((g) => g.status === 'completed' || g.status === 'aborted')
      .map((g) => {
        const isWhite = Boolean(myUid && g.whiteUid === myUid);
        const isBlack = Boolean(myUid && g.blackUid === myUid);
        let outcomeForMe: UnifiedGameRow['outcomeForMe'] = 'other';
        if (g.result === '1/2-1/2') outcomeForMe = 'draw';
        else if (isWhite) outcomeForMe = g.result === '1-0' ? 'win' : g.result === '0-1' ? 'loss' : 'other';
        else if (isBlack) outcomeForMe = g.result === '0-1' ? 'win' : g.result === '1-0' ? 'loss' : 'other';

        const delta = isWhite ? g.ratingDeltaWhite : isBlack ? g.ratingDeltaBlack : 0;
        const ts = g.updatedAt as { toMillis?: () => number } | undefined;
        return {
          id: `cloud_${g.id}`,
          source: 'cloud',
          mode: g.mode,
          whiteName: g.whiteName,
          blackName: g.blackName,
          timeControl: g.timeControl,
          result: g.result,
          resultReason: g.resultReason || 'finished',
          moveCount: g.moveCount,
          pgn: g.pgn,
          ratingDelta: delta,
          dateMs: ts?.toMillis?.() ?? 0,
          outcomeForMe,
        };
      });

    const mappedLocal: UnifiedGameRow[] = localGames.map((g) => {
      const outcomeForMe = resolveLocalHistoryOutcome(g, profile?.username);
      return {
        id: `local_${g.id}`,
        source: 'local',
        mode: g.mode,
        whiteName: g.whiteName,
        blackName: g.blackName,
        timeControl: g.timeControl,
        result: g.result,
        resultReason: g.resultReason || 'finished',
        moveCount: g.moveCount,
        pgn: g.pgn,
        ratingDelta: g.ratingDelta,
        dateMs: Date.parse(g.dateIso) || 0,
        outcomeForMe,
      };
    });

    const combined = [...mappedCloud, ...mappedLocal];
    combined.sort((a, b) => b.dateMs - a.dateMs);
    return combined;
  }, [cloudGames, localGames, profile?.uid, profile?.username]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (modeFilter !== 'all' && row.mode !== modeFilter) return false;
      if (resultFilter !== 'all' && row.outcomeForMe !== resultFilter) return false;
      if (q) {
        const hay = `${row.whiteName} ${row.blackName} ${row.timeControl} ${row.resultReason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, modeFilter, resultFilter]);

  async function handleCopyPgn(row: UnifiedGameRow) {
    if (!row.pgn) {
      notify('No PGN moves recorded for this match.', 'info');
      return;
    }
    try {
      await navigator.clipboard.writeText(row.pgn);
      setCopiedId(row.id);
      notify('PGN copied to clipboard.', 'success');
      setTimeout(() => setCopiedId((prev) => (prev === row.id ? null : prev)), 2000);
    } catch {
      notify('Unable to access clipboard.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#141518] dark:text-[#F4F5F7]">
            Game History
          </h1>
          <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] mt-1">
            Review every completed match, export PGN notation, or launch engine analysis in one click.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {profile && (
            <button
              type="button"
              onClick={() => void loadCloudHistory(profile.uid)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-xs font-semibold hover:border-[#E8B400] disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Sync cloud games
            </button>
          )}
          <button
            type="button"
            onClick={() => setPage('Play')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold whitespace-nowrap"
          >
            Play new game
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#717580]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by opponent, time control, or finish..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] bg-[#F8F8F6] dark:bg-[#101010] text-sm text-[#141518] dark:text-[#F4F5F7] focus:outline-none focus:border-[#E8B400]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by game mode"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'all' | GameMode)}
            className="px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] bg-[#F8F8F6] dark:bg-[#12141A] text-xs font-medium text-[#141518] dark:text-[#F4F5F7]"
          >
            <option value="all">All modes</option>
            <option value="online">Online</option>
            <option value="friend">Friend</option>
            <option value="ai">vs Computer</option>
            <option value="local">Local 2P</option>
            <option value="custom">Custom</option>
            <option value="ai_vs_ai">AI vs AI</option>
          </select>
          <select
            aria-label="Filter by result"
            value={resultFilter}
            onChange={(e) => setResultFilter(e.target.value as 'all' | 'win' | 'loss' | 'draw')}
            className="px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] bg-[#F8F8F6] dark:bg-[#12141A] text-xs font-medium text-[#141518] dark:text-[#F4F5F7]"
          >
            <option value="all">All results</option>
            <option value="win">Wins</option>
            <option value="draw">Draws</option>
            <option value="loss">Losses</option>
          </select>
        </div>
      </div>

      {/* Game Archive Table / Cards */}
      <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <History size={28} className="mx-auto text-[#7B8A80]" />
            <div className="text-base font-semibold text-[#141518] dark:text-[#F4F5F7]">
              {rows.length === 0 ? 'No completed games yet' : 'No games match your filters'}
            </div>
            <p className="text-sm text-[#52555E] dark:text-[#9CA3AF] max-w-md mx-auto">
              {rows.length === 0
                ? 'Finish an online, friend, computer, or local match and it will be archived automatically with full PGN notation.'
                : 'Try clearing your search or switching mode and result filters.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#242424]">
            {filtered.map((row) => (
              <div
                key={row.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F9F5] dark:hover:bg-[#1C1C1C] transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-[#141518] dark:text-[#F4F5F7] truncate">
                      {row.whiteName} vs {row.blackName}
                    </span>
                    <span className="font-mono-num text-xs font-bold text-[#8F6A00] dark:text-[#E8B400]">
                      {row.result}
                    </span>
                    {row.ratingDelta !== 0 && (
                      <span
                        className={`font-mono-num text-xs font-semibold ${
                          row.ratingDelta > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {row.ratingDelta > 0 ? `+${row.ratingDelta}` : row.ratingDelta} ELO
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] flex flex-wrap items-center gap-1.5">
                    <span>{formatModeLabel(row.mode)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{row.timeControl}</span>
                    <span aria-hidden="true">·</span>
                    <span>{row.resultReason.replace(/_/g, ' ')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{row.moveCount} plies</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateLabel(row.dateMs)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{row.source === 'cloud' ? 'Cloud' : 'Local'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openGameInAnalysis(row.pgn)}
                    disabled={!row.pgn}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold disabled:opacity-40 whitespace-nowrap"
                  >
                    <Microscope size={13} />
                    Analyze
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyPgn(row)}
                    disabled={!row.pgn}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-xs font-semibold text-[#141518] dark:text-[#F4F5F7] hover:border-[#E8B400] disabled:opacity-40 whitespace-nowrap"
                  >
                    {copiedId === row.id ? <Check size={13} /> : <Copy size={13} />}
                    PGN
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {profile && hasMoreHistory && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadOlderHistory(profile.uid)}
            className="px-4 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-xs font-semibold hover:border-[#E8B400] disabled:opacity-50"
          >
            {loadingMore ? 'Loading older games...' : 'Load older games'}
          </button>
        </div>
      )}
    </div>
  );
}
