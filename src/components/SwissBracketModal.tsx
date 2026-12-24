import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Plus, RotateCcw, Trophy, Trash2, X } from 'lucide-react';
import {
  createSwissTournament,
  formatSwissStandingsText,
  generateNextSwissRound,
  isSwissRoundComplete,
  setSwissMatchResult,
  type SwissMatchResult,
  type SwissTournamentState,
} from '../chess/swissBracket';
import { chessSound } from '../chess/sound';

const STORAGE_KEY = 'indchess_swiss_bracket_v1';

function loadSavedBracket(): SwissTournamentState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SwissTournamentState) : null;
  } catch {
    return null;
  }
}

interface SwissBracketModalProps {
  onClose: () => void;
  onNotify: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export function SwissBracketModal({ onClose, onNotify }: SwissBracketModalProps) {
  const [tournament, setTournament] = useState<SwissTournamentState | null>(() => loadSavedBracket());
  const [title, setTitle] = useState('Friday Club Swiss');
  const [playerInput, setPlayerInput] = useState('');
  const [roster, setRoster] = useState<{ name: string; rating: number }[]>([
    { name: 'Player 1', rating: 1200 },
    { name: 'Player 2', rating: 1200 },
    { name: 'Player 3', rating: 1200 },
    { name: 'Player 4', rating: 1200 },
  ]);

  useEffect(() => {
    try {
      if (tournament) localStorage.setItem(STORAGE_KEY, JSON.stringify(tournament));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage quota errors
    }
  }, [tournament]);

  function addPlayer() {
    const trimmed = playerInput.trim();
    if (!trimmed) return;
    if (roster.length >= 16) {
      onNotify('Maximum 16 players per Swiss bracket.', 'info');
      return;
    }
    setRoster((prev) => [...prev, { name: trimmed, rating: 1200 }]);
    setPlayerInput('');
  }

  function handleStartBracket() {
    if (roster.length < 3) {
      onNotify('Add at least 3 players to generate a Swiss bracket.', 'info');
      return;
    }
    const created = createSwissTournament(title, roster);
    const withRound1 = generateNextSwissRound(created);
    setTournament(withRound1);
    chessSound.playUiClick();
  }

  function handleSetResult(pairingId: string, res: SwissMatchResult) {
    if (!tournament) return;
    setTournament(setSwissMatchResult(tournament, pairingId, res));
    chessSound.playMove();
  }

  function handleNextRound() {
    if (!tournament) return;
    if (!isSwissRoundComplete(tournament)) {
      onNotify('Record all match results for the current round first.', 'info');
      return;
    }
    setTournament(generateNextSwissRound(tournament));
    chessSound.playUiClick();
  }

  async function handleCopyStandings() {
    if (!tournament) return;
    const text = formatSwissStandingsText(tournament);
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Standings copied to clipboard!', 'success');
    } catch {
      onNotify('Could not copy standings.', 'error');
    }
  }

  const getPlayerName = (id: string | null) =>
    id === null ? 'BYE' : tournament?.players.find((p) => p.id === id)?.name ?? id;

  const currentPairings = tournament
    ? tournament.pairings.filter((p) => p.round === tournament.currentRound)
    : [];

  return createPortal(
    <div
      className="fixed inset-0 z-[115] bg-[#050C09]/72 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Swiss bracket generator"
        data-testid="swiss-bracket-modal"
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#DFB247]/35 bg-[#FBF8F1] dark:bg-[#0B1B15] text-[#141518] dark:text-[#FAF5E8] shadow-2xl p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#8C6C2A]/20 dark:border-[#D8B24C]/18 pb-3">
          <div className="flex items-center gap-2.5">
            <Trophy size={20} className="text-[#DFB247] shrink-0" />
            <div>
              <h2 className="font-display text-xl font-semibold">Swiss Bracket Generator</h2>
              <p className="text-xs text-[#52555E] dark:text-[#A9B8B0]">
                Run local pass-and-play or friend club events with auto-pairings and Buchholz tie-breaks.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Swiss bracket modal"
            className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {!tournament ? (
          <div className="space-y-4">
            <div>
              <label htmlFor="swiss-title" className="block text-xs font-medium text-[#52555E] dark:text-[#A9B8B0] mb-1">
                Event name
              </label>
              <input
                id="swiss-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={50}
                className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#1F3F32] bg-white dark:bg-[#0A1712] text-sm"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#52555E] dark:text-[#A9B8B0]">
                  Players ({roster.length}/16)
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={playerInput}
                  onChange={(e) => setPlayerInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addPlayer();
                    }
                  }}
                  placeholder="Add player name..."
                  aria-label="New tournament player name"
                  className="flex-1 px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#1F3F32] bg-white dark:bg-[#0A1712] text-sm"
                />
                <button
                  type="button"
                  data-testid="swiss-add-player-btn"
                  onClick={addPlayer}
                  className="ind-btn-glass inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer"
                >
                  <Plus size={14} /> Add
                </button>
              </div>
              <div className="divide-y divide-[#ECECE8] dark:divide-[#1F3F32] max-h-52 overflow-y-auto border-t border-[#ECECE8] dark:border-[#1F3F32]">
                {roster.map((p, idx) => (
                  <div key={`${p.name}-${idx}`} className="py-2 flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium">
                      <span className="font-mono-num text-xs text-[#9E7412] dark:text-[#F2CF6C] mr-2">
                        {idx + 1}.
                      </span>
                      {p.name}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => setRoster((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-[#52555E] hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              data-testid="swiss-generate-btn"
              onClick={handleStartBracket}
              className="w-full ind-cta-brass min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
            >
              Generate Round 1 Pairings
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="text-base font-bold">{tournament.title}</div>
                <div className="font-mono-num text-[#52555E] dark:text-[#A9B8B0]">
                  Round {tournament.currentRound} of {tournament.totalRounds} ·{' '}
                  {tournament.status === 'completed' ? 'Tournament finished' : 'In progress'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyStandings()}
                  className="ind-btn-glass inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <Copy size={13} /> Copy
                </button>
                <button
                  type="button"
                  onClick={() => setTournament(null)}
                  className="ind-btn-glass inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw size={13} /> New Event
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#9E7412] dark:text-[#F2CF6C]">
                Round {tournament.currentRound} Pairings
              </h3>
              <div className="space-y-2">
                {currentPairings.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-[#E5E5E2] dark:border-[#1F3F32] bg-white dark:bg-[#0D1C16] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="font-semibold truncate">
                      {m.blackId === null ? (
                        <span>
                          {getPlayerName(m.whiteId)} <span className="text-[#9E7412] dark:text-[#F2CF6C]">· BYE (+1)</span>
                        </span>
                      ) : (
                        <span>
                          <span className="font-mono-num text-[#8E93A0] mr-1.5">B{m.board}</span>
                          {getPlayerName(m.whiteId)} vs {getPlayerName(m.blackId)}
                        </span>
                      )}
                    </div>
                    {m.blackId !== null && (
                      <div className="flex items-center gap-1 shrink-0">
                        {(['1-0', '1/2-1/2', '0-1'] as const).map((res) => (
                          <button
                            key={res}
                            type="button"
                            onClick={() => handleSetResult(m.id, res)}
                            className={`px-2.5 py-1 rounded-md font-mono-num text-[11px] font-bold transition-colors cursor-pointer ${
                              m.result === res
                                ? 'bg-[#DFB247] text-[#111610]'
                                : 'bg-[#ECE6D8] dark:bg-[#132920] text-[#52555E] dark:text-[#CBD5E1] hover:bg-[#DFB247]/25'
                            }`}
                          >
                            {res === '1/2-1/2' ? '½–½' : res}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {tournament.status !== 'completed' && (
                <button
                  type="button"
                  data-testid="swiss-next-round-btn"
                  disabled={!isSwissRoundComplete(tournament)}
                  onClick={handleNextRound}
                  className="w-full ind-cta-brass min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-45 cursor-pointer"
                >
                  {tournament.currentRound < tournament.totalRounds
                    ? `Pair Round ${tournament.currentRound + 1}`
                    : 'Finalize Standings'}
                </button>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#52555E] dark:text-[#A9B8B0]">
                Live Standings
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left font-mono-num">
                  <thead>
                    <tr className="border-b border-[#E5E5E2] dark:border-[#1F3F32] text-[#52555E] dark:text-[#98A69E]">
                      <th className="py-1.5 pr-2">#</th>
                      <th className="py-1.5 pr-2 font-sans">Player</th>
                      <th className="py-1.5 px-2 text-right">Pts</th>
                      <th className="py-1.5 px-2 text-right">BH</th>
                      <th className="py-1.5 pl-2 text-right">W-D-L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECECE8] dark:divide-[#1F3F32]">
                    {tournament.players.map((p, idx) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-2 font-bold text-[#9E7412] dark:text-[#F2CF6C]">
                          {idx + 1}
                        </td>
                        <td className="py-2 pr-2 font-sans font-semibold truncate max-w-[160px]">
                          {p.name}
                        </td>
                        <td className="py-2 px-2 text-right font-bold">{p.score}</td>
                        <td className="py-2 px-2 text-right text-[#52555E] dark:text-[#A9B8B0]">
                          {p.buchholz.toFixed(1)}
                        </td>
                        <td className="py-2 pl-2 text-right text-[#52555E] dark:text-[#A9B8B0]">
                          {p.wins}-{p.draws}-{p.losses}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
