import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Clock,
  Globe,
  Loader2,
  Swords,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { COUNTRIES, type FriendRequestDoc, type FriendshipDoc, type UserPublicProfile } from '../chess/types';
import { calculateWinRate } from '../chess/elo';
import { isPlayerOnline } from '../chess/hardening';
import { computeHeadToHeadStats, type HeadToHeadStats } from '../chess/headToHead';
import { loadLocalGames } from '../lib/localStore';
import { VerifiedBadge } from './VerifiedBadge';
import { CreatorBadge } from './CreatorBadge';
import { AvatarDisplay } from './AvatarDisplay';

const CHALLENGE_PRESETS = ['1+0', '3+0', '5+0', '10+0', '15+10', '∞'] as const;

interface PlayerProfileModalProps {
  player: UserPublicProfile;
  currentUid?: string;
  streakStats?: { currentStreak: number; bestStreak: number };
  headToHead?: HeadToHeadStats;
  friendship?: FriendshipDoc;
  incomingReq?: FriendRequestDoc;
  outgoingReq?: FriendRequestDoc;
  onClose: () => void;
  onAddFriend?: (player: UserPublicProfile) => Promise<void>;
  onAcceptRequest?: (req: FriendRequestDoc) => Promise<void>;
  onRejectRequest?: (req: FriendRequestDoc) => Promise<void>;
  onCancelRequest?: (req: FriendRequestDoc) => Promise<void>;
  onRemoveFriend?: (friendship: FriendshipDoc) => Promise<void>;
  onChallenge?: (
    player: UserPublicProfile,
    options: { timeControl: string; rated: boolean },
  ) => Promise<void>;
}

export function PlayerProfileModal({
  player,
  currentUid,
  streakStats,
  headToHead,
  friendship,
  incomingReq,
  outgoingReq,
  onClose,
  onAddFriend,
  onAcceptRequest,
  onRejectRequest,
  onCancelRequest,
  onRemoveFriend,
  onChallenge,
}: PlayerProfileModalProps) {
  const [timeControl, setTimeControl] = useState<string>('5+0');
  const [rated, setRated] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const isSelf = Boolean(currentUid && currentUid === player.uid);
  const countryName = COUNTRIES.find((c) => c.code === player.country)?.name ?? player.country;
  const winRate = calculateWinRate(player.wins, player.losses, player.draws);

  const resolvedH2H = useMemo<HeadToHeadStats | null>(() => {
    if (isSelf || !currentUid) return null;
    if (headToHead) return headToHead;
    try {
      const cached = loadLocalGames();
      const targetNames = new Set([
        player.displayName.trim().toLowerCase(),
        player.username.trim().toLowerCase(),
        `@${player.username.trim().toLowerCase()}`,
      ]);
      const mapped = cached.map((g) => {
        const wLower = (g.whiteName ?? '').trim().toLowerCase();
        const bLower = (g.blackName ?? '').trim().toLowerCase();
        const oppIsWhite = targetNames.has(wLower);
        const oppIsBlack = targetNames.has(bLower);
        const playedAt = Date.parse(g.dateIso);
        return {
          whiteUid: oppIsWhite ? player.uid : oppIsBlack ? currentUid : null,
          blackUid: oppIsBlack ? player.uid : oppIsWhite ? currentUid : null,
          result: g.result,
          playedAt: Number.isFinite(playedAt) ? playedAt : 0,
        };
      });
      return computeHeadToHeadStats(mapped, currentUid, player.uid);
    } catch {
      return null;
    }
  }, [currentUid, headToHead, isSelf, player.displayName, player.uid, player.username]);

  async function runAction(key: string, fn?: () => Promise<void>) {
    if (!fn) return;
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[120] ind-modal-backdrop flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-profile-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border ind-modal-panel p-5 sm:p-6 space-y-5 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <AvatarDisplay avatar={player.avatar} alt={player.displayName} sizeClass="w-14 h-14" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2
                  id="player-profile-modal-title"
                  className="font-display text-xl font-semibold text-[#141518] dark:text-[#F4F5F7] truncate"
                >
                  {player.displayName}
                </h2>
                {player.verified && <VerifiedBadge size={18} />}
                {player.creatorTick && <CreatorBadge size={18} />}
              </div>
              <div className="text-xs text-[#52555E] dark:text-[#A9B8B0] flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className="font-mono-num">@{player.username}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Globe size={12} /> {countryName}
                </span>
                <span aria-hidden="true">·</span>
                {(() => {
                  const online = isPlayerOnline(player.isOnline, player.lastSeenAt);
                  return (
                    <span className={online ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''}>
                      {online ? 'Online' : 'Offline'}
                    </span>
                  );
                })()}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close player profile"
            className="p-1.5 rounded-lg border border-transparent hover:border-[#DFB247]/25 text-[#52555E] dark:text-[#A9B8B0] hover:text-[#141518] dark:hover:text-[#FAF5E8] hover:bg-black/5 dark:hover:bg-[#173329] transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {player.bio && (
          <p className="text-sm text-[#39463F] dark:text-[#BAC6BD] leading-relaxed">
            {player.bio}
          </p>
        )}

        {/* Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border ind-modal-well p-3.5 space-y-0.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C665F] dark:text-[#9CB0A6]">Rating</div>
            <div className="font-mono-num text-lg font-semibold text-[#141518] dark:text-[#FAF5E8]">
              {player.rating}
            </div>
            <div className="text-[11px] text-[#9B7210] dark:text-[#E9C974] font-mono-num font-semibold">
              Peak {player.highestRating}
            </div>
          </div>
          <div className="rounded-xl border ind-modal-well p-3.5 space-y-0.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C665F] dark:text-[#9CB0A6]">Record</div>
            <div className="font-mono-num text-lg font-semibold text-[#141518] dark:text-[#FAF5E8]">
              {player.wins}-{player.losses}-{player.draws}
            </div>
            <div className="text-[11px] text-[#5C665F] dark:text-[#9CB0A6] font-mono-num">
              {winRate}% score
            </div>
          </div>
          <div className="rounded-xl border ind-modal-well p-3.5 space-y-0.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C665F] dark:text-[#9CB0A6]">Win Streak</div>
            <div className="font-mono-num text-lg font-semibold text-[#9B7210] dark:text-[#E9C974]">
              {streakStats ? streakStats.bestStreak : '—'}
            </div>
            <div className="text-[11px] text-[#5C665F] dark:text-[#9CB0A6] font-mono-num">
              {streakStats ? `Now ${streakStats.currentStreak}` : 'Best online'}
            </div>
          </div>
          <div className="rounded-xl border ind-modal-well p-3.5 space-y-0.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C665F] dark:text-[#9CB0A6]">Puzzles</div>
            <div className="font-mono-num text-lg font-semibold text-[#141518] dark:text-[#FAF5E8]">
              {player.puzzleRating}
            </div>
            <div className="text-[11px] text-[#5C665F] dark:text-[#9CB0A6] font-mono-num">
              {player.puzzlesSolved} solved
            </div>
          </div>
        </div>

        {/* Head-to-Head Stats (zero extra Firestore reads) */}
        {!isSelf && currentUid && resolvedH2H && (
          <div
            data-testid="player-h2h-card"
            className="rounded-xl border ind-modal-well px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-1.5 font-semibold text-[#141518] dark:text-[#FAF5E8]">
              <Swords size={13} className="text-[#9E7412] dark:text-[#F2CF6C]" />
              <span>Head-to-Head</span>
            </div>
            {resolvedH2H.games > 0 ? (
              <div className="flex items-center gap-2 font-mono-num">
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{resolvedH2H.wins}W</span>
                <span className="font-bold text-rose-600 dark:text-rose-400">{resolvedH2H.losses}L</span>
                <span className="font-bold text-[#52555E] dark:text-[#A9B8B0]">{resolvedH2H.draws}D</span>
                <span className="text-[#5C665F] dark:text-[#9CB0A6]">({resolvedH2H.scorePct}%)</span>
              </div>
            ) : (
              <span className="text-[#5C665F] dark:text-[#9CB0A6]">No local games yet</span>
            )}
          </div>
        )}

        {/* Friend Actions */}
        {!isSelf && currentUid && (
          <div className="pt-4 border-t ind-modal-divider space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#52555E] dark:text-[#A9B8B0]">
                Friendship
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {friendship ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <Check size={14} /> Friends
                    </span>
                    {onRemoveFriend && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void runAction('remove', () => onRemoveFriend(friendship))}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
                      >
                        <UserMinus size={13} />
                        Remove
                      </button>
                    )}
                  </>
                ) : incomingReq ? (
                  <>
                    {onAcceptRequest && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void runAction('accept', () => onAcceptRequest(incomingReq))}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DFB247] hover:bg-[#C99B32] text-[#0A1712] text-xs font-bold disabled:opacity-50"
                      >
                        <Check size={13} /> Accept request
                      </button>
                    )}
                    {onRejectRequest && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void runAction('reject', () => onRejectRequest(incomingReq))}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#244A3B] text-xs font-semibold hover:border-[#DFB247]/50 disabled:opacity-50"
                      >
                        Decline
                      </button>
                    )}
                  </>
                ) : outgoingReq ? (
                  <>
                    <span className="text-xs text-[#52555E] dark:text-[#A9B8B0]">Request pending</span>
                    {onCancelRequest && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void runAction('cancel', () => onCancelRequest(outgoingReq))}
                        className="px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#244A3B] text-xs font-semibold hover:border-[#DFB247]/50 disabled:opacity-50"
                      >
                        Cancel request
                      </button>
                    )}
                  </>
                ) : (
                  onAddFriend && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void runAction('add', () => onAddFriend(player))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#DFB247] text-[#C99B32] dark:text-[#DFB247] text-xs font-semibold hover:bg-[#DFB247]/10 disabled:opacity-50"
                    >
                      {busyAction === 'add' ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
                      Add friend
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Direct Match Challenge */}
            {onChallenge && (
              <div className="rounded-xl border ind-modal-well p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141518] dark:text-[#FAF5E8]">
                    <Clock size={14} className="text-[#A87B16] dark:text-[#E9C974]" />
                    Challenge to a match
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#52555E] dark:text-[#A9B8B0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rated}
                      onChange={(e) => setRated(e.target.checked)}
                      className="accent-[#DFB247]"
                    />
                    Rated
                  </label>
                </div>

                {!player.allowChallenges ? (
                  <p className="text-xs text-[#52555E] dark:text-[#A9B8B0]">
                    This player has disabled direct match challenges in their privacy settings.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                      {CHALLENGE_PRESETS.map((tc) => (
                        <button
                          key={tc}
                          type="button"
                          onClick={() => setTimeControl(tc)}
                          className={`py-1.5 rounded-lg font-mono-num text-xs font-semibold transition-all cursor-pointer ${
                            timeControl === tc
                              ? 'ind-tab-active font-bold'
                              : 'ind-btn-glass'
                          }`}
                        >
                          {tc}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runAction('challenge', async () => {
                          await onChallenge(player, { timeControl, rated });
                          onClose();
                        })
                      }
                      className="ind-cta-brass w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {busyAction === 'challenge' ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Swords size={14} />
                      )}
                      Send {timeControl} {rated ? 'Rated' : 'Casual'} Challenge
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
