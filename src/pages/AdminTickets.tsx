import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Link2,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import type { DocumentSnapshot } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import {
  addTicketReply,
  adminBanUserFromTickets,
  adminFindUserByUsernameForTicket,
  adminLinkTicketToUid,
  adminUpdateTicketStatus,
  fetchAdminTicketsPage,
  subscribeToSingleTicket,
} from '../lib/ticketService';
import type {
  Ticket,
  TicketPriority,
  TicketReply,
  TicketStatus,
  TicketType,
} from '../types/tickets';

function formatTs(val: unknown): string {
  if (!val) return 'Just now';
  const ms =
    typeof (val as { toMillis?: () => number }).toMillis === 'function'
      ? (val as { toMillis: () => number }).toMillis()
      : typeof (val as { seconds?: number }).seconds === 'number'
        ? (val as { seconds: number }).seconds * 1000
        : 0;
  return ms ? new Date(ms).toLocaleString() : 'Just now';
}

export function AdminTickets() {
  const { firebaseUser, profile, notify } = useApp();
  const [typeFilter, setTypeFilter] = useState<TicketType | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<TicketStatus | 'ALL'>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<TicketPriority | 'ALL'>('ALL');

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [cursor, setCursor] = useState<DocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [liveTicket, setLiveTicket] = useState<Ticket | null>(null);
  const [liveReplies, setLiveReplies] = useState<TicketReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const [linkSearchUsername, setLinkSearchUsername] = useState('');
  const [linkingBusy, setLinkingBusy] = useState(false);

  const loadPage = useCallback(
    async (append: boolean = false) => {
      setLoading(true);
      try {
        const res = await fetchAdminTicketsPage({
          typeFilter,
          statusFilter,
          priorityFilter,
          cursor: append ? cursor : null,
          pageSize: 20,
        });
        setTickets((prev) => (append ? [...prev, ...res.tickets] : res.tickets));
        setCursor(res.lastCursor);
        setHasMore(res.hasMore);
      } finally {
        setLoading(false);
      }
    },
    [typeFilter, statusFilter, priorityFilter, cursor],
  );

  useEffect(() => {
    void loadPage(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeFilter, statusFilter, priorityFilter]);

  // Single-ticket realtime listener ONLY when inspecting one ticket
  useEffect(() => {
    if (!selectedId) {
      setLiveTicket(null);
      setLiveReplies([]);
      return;
    }
    const unsub = subscribeToSingleTicket(
      selectedId,
      (t) => setLiveTicket(t),
      (r) => setLiveReplies(r),
    );
    return () => unsub();
  }, [selectedId]);

  const activeTicket = liveTicket ?? tickets.find((t) => t.id === selectedId) ?? null;

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !activeTicket || !replyText.trim()) return;
    setBusyAction(true);
    try {
      await addTicketReply(activeTicket.id, {
        senderUid: firebaseUser.uid,
        senderName: profile?.username || firebaseUser.email || 'Admin',
        senderRole: 'admin',
        message: replyText,
      });
      setReplyText('');
      notify('Reply sent to user.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to send reply.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleStatusUpdate(nextStatus: TicketStatus) {
    if (!firebaseUser || !activeTicket) return;
    setBusyAction(true);
    try {
      await adminUpdateTicketStatus({
        ticket: activeTicket,
        status: nextStatus,
        adminUid: firebaseUser.uid,
        adminReply: replyText.trim() || undefined,
      });
      notify(`Ticket marked as ${nextStatus.replace('_', ' ')}.`, 'success');
      await loadPage(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleLinkUsername() {
    if (!activeTicket || !linkSearchUsername.trim()) return;
    setLinkingBusy(true);
    try {
      const found = await adminFindUserByUsernameForTicket(linkSearchUsername);
      if (!found) {
        notify(`No player found with username @${linkSearchUsername.replace(/^@/, '')}.`, 'error');
        return;
      }
      await adminLinkTicketToUid(activeTicket.id, found.uid);
      notify(`Linked appeal ticket to @${found.username} (${found.uid}).`, 'success');
      setLinkSearchUsername('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not link UID.', 'error');
    } finally {
      setLinkingBusy(false);
    }
  }

  async function handleTicketSpamBan() {
    if (!activeTicket?.userId) return;
    setBusyAction(true);
    try {
      await adminBanUserFromTickets(activeTicket.userId, 7);
      notify('User restricted from opening new tickets for 7 days.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to restrict ticket user.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Filters Bar */}
      <div className="rounded-xl border border-[#E5E5E2] dark:border-[#1F3F32] bg-white dark:bg-[#0D1C16] p-4 flex flex-wrap items-center gap-3">
        <div>
          <label htmlFor="adm-tkt-type" className="block text-[11px] font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
            Type
          </label>
          <select
            id="adm-tkt-type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TicketType | 'ALL')}
            className="px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#0A1712] text-xs font-semibold"
          >
            <option value="ALL">All Types</option>
            <option value="BANNED_APPEAL">BANNED_APPEAL</option>
            <option value="BUG_REPORT">BUG_REPORT</option>
            <option value="COLLAB">COLLAB</option>
            <option value="DONATION">DONATION</option>
          </select>
        </div>

        <div>
          <label htmlFor="adm-tkt-status" className="block text-[11px] font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
            Status
          </label>
          <select
            id="adm-tkt-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as TicketStatus | 'ALL')}
            className="px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#0A1712] text-xs font-semibold"
          >
            <option value="ALL">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_review">In Review</option>
            <option value="resolved">Resolved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        <div>
          <label htmlFor="adm-tkt-prio" className="block text-[11px] font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
            Priority
          </label>
          <select
            id="adm-tkt-prio"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as TicketPriority | 'ALL')}
            className="px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#0A1712] text-xs font-semibold"
          >
            <option value="ALL">All Priority</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => void loadPage(false)}
          disabled={loading}
          className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#1F3F32] text-xs font-semibold"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Master-Detail View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Ticket Queue List */}
        <div className="lg:col-span-5 rounded-xl border border-[#E5E5E2] dark:border-[#1F3F32] bg-white dark:bg-[#0D1C16] divide-y divide-[#ECECE8] dark:divide-[#1F3F32] overflow-hidden">
          {tickets.length === 0 ? (
            <p className="p-6 text-xs text-[#52555E] dark:text-[#9CA3AF]">
              No tickets match the selected filters.
            </p>
          ) : (
            tickets.map((t) => {
              const selected = t.id === selectedId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(t.id);
                    setLinkSearchUsername(t.username || '');
                  }}
                  className={`w-full text-left p-4 space-y-1.5 transition-colors ${
                    selected
                      ? 'bg-[#DFB247]/10 border-l-2 border-[#DFB247]'
                      : 'hover:bg-[#F8F8F6] dark:hover:bg-[#12261E]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
                    <span className="font-bold text-[#B58900] dark:text-[#DFB247]">{t.type}</span>
                    <div className="flex items-center gap-1.5">
                      {t.priority === 'high' && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 font-bold uppercase">
                          HIGH
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-[#EAEAE6] dark:bg-[#242424] uppercase font-semibold">
                        {t.status}
                      </span>
                    </div>
                  </div>
                  <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7] truncate">
                    {t.title}
                  </div>
                  <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] truncate">
                    @{t.username} · {t.email}
                  </div>
                </button>
              );
            })
          )}

          {hasMore && (
            <div className="p-3 text-center">
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadPage(true)}
                className="px-4 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#1F3F32] text-xs font-semibold"
              >
                {loading ? 'Loading...' : 'Load next 20'}
              </button>
            </div>
          )}
        </div>

        {/* Single Ticket Inspection & Replies */}
        <div className="lg:col-span-7 rounded-xl border border-[#E5E5E2] dark:border-[#1F3F32] bg-white dark:bg-[#0D1C16] p-5 space-y-5">
          {!activeTicket ? (
            <div className="py-12 text-center text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Select a ticket from the queue to inspect details, reply, or change status.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#ECECE8] dark:border-[#1F3F32]">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
                    <span className="font-bold text-[#B58900] dark:text-[#DFB247]">{activeTicket.type}</span>
                    <span>·</span>
                    <span className="uppercase font-semibold">{activeTicket.status}</span>
                    <span>·</span>
                    <span className="uppercase">{activeTicket.priority} priority</span>
                  </div>
                  <h3 className="text-lg font-bold mt-1 text-[#141518] dark:text-[#F4F5F7]">
                    {activeTicket.title}
                  </h3>
                  <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
                    @{activeTicket.username} ({activeTicket.email}) · UID: {activeTicket.userId || 'unlinked'} ·{' '}
                    {formatTs(activeTicket.createdAt)}
                  </div>
                </div>
              </div>

              <div className="text-sm text-[#141518] dark:text-[#E5E7EB] whitespace-pre-wrap leading-relaxed bg-[#F8F8F6] dark:bg-[#0A1712] p-4 rounded-lg border border-[#ECECE8] dark:border-[#1F3F32]">
                {activeTicket.description}
              </div>

              {/* Ticket Metadata */}
              {(activeTicket.gameId ||
                activeTicket.metadata?.deviceInfo ||
                activeTicket.metadata?.channelLink ||
                activeTicket.metadata?.paymentMethod ||
                activeTicket.metadata?.transactionId ||
                activeTicket.metadata?.screenshotUrl) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs bg-[#F8F8F6] dark:bg-[#0A1712] p-3.5 rounded-lg border border-[#ECECE8] dark:border-[#1F3F32]">
                  {activeTicket.gameId && (
                    <div>
                      <span className="text-[#8E93A0]">Game ID:</span>{' '}
                      <span className="font-mono-num font-semibold">{activeTicket.gameId}</span>
                    </div>
                  )}
                  {activeTicket.metadata?.deviceInfo && (
                    <div>
                      <span className="text-[#8E93A0]">Device:</span> {activeTicket.metadata.deviceInfo}
                    </div>
                  )}
                  {activeTicket.metadata?.channelLink && (
                    <div>
                      <span className="text-[#8E93A0]">Channel:</span> {activeTicket.metadata.channelLink} (
                      {(activeTicket.metadata.followers ?? 0).toLocaleString()} followers)
                    </div>
                  )}
                  {activeTicket.metadata?.paymentMethod && (
                    <div>
                      <span className="text-[#8E93A0]">Donation:</span> {activeTicket.metadata.paymentMethod}{' '}
                      {activeTicket.metadata.amount ? `· ${activeTicket.metadata.amount}` : ''}{' '}
                      {activeTicket.metadata.transactionId ? `· Tx: ${activeTicket.metadata.transactionId}` : ''}
                    </div>
                  )}
                  {activeTicket.metadata?.screenshotUrl && (
                    <div className="sm:col-span-2 pt-1">
                      <div className="text-[#8E93A0] mb-1">Attached Screenshot:</div>
                      <img
                        src={activeTicket.metadata.screenshotUrl}
                        alt="Ticket attachment"
                        className="max-h-56 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] object-contain"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Link unauthenticated banned_* appeal to real UID */}
              {activeTicket.userId?.startsWith('banned_') && (
                <div className="p-3 rounded-lg border border-[#DFB247]/40 bg-[#DFB247]/10 space-y-2">
                  <div className="text-xs font-bold text-[#B58900] dark:text-[#DFB247] flex items-center gap-1.5">
                    <Link2 size={14} /> Link Guest Appeal to Player UID
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={linkSearchUsername}
                      onChange={(e) => setLinkSearchUsername(e.target.value)}
                      placeholder="Enter exact @username"
                      className="flex-1 px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-white dark:bg-[#0A1712] text-xs"
                    />
                    <button
                      type="button"
                      disabled={linkingBusy}
                      onClick={() => void handleLinkUsername()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#DFB247] text-[#0A1712] text-xs font-bold disabled:opacity-40"
                    >
                      <Search size={12} /> Link UID
                    </button>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyAction || activeTicket.status === 'in_review'}
                  onClick={() => void handleStatusUpdate('in_review')}
                  className="px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#1F3F32] text-xs font-semibold disabled:opacity-40"
                >
                  Mark In Review
                </button>
                <button
                  type="button"
                  disabled={busyAction || activeTicket.status === 'resolved'}
                  onClick={() => void handleStatusUpdate('resolved')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#DFB247] hover:bg-[#C99B32] text-[#0A1712] text-xs font-bold disabled:opacity-40"
                >
                  <CheckCircle2 size={13} /> Mark Resolved
                </button>
                <button
                  type="button"
                  disabled={busyAction || activeTicket.status === 'rejected'}
                  onClick={() => void handleStatusUpdate('rejected')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-400/60 text-rose-600 dark:text-rose-400 text-xs font-bold disabled:opacity-40"
                >
                  <XCircle size={13} /> Reject
                </button>
                {activeTicket.userId && !activeTicket.userId.startsWith('banned_') && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleTicketSpamBan()}
                    className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/50 text-rose-600 dark:text-rose-400 text-xs font-semibold disabled:opacity-40"
                  >
                    <Ban size={13} /> Ban from Tickets (7d)
                  </button>
                )}
              </div>

              {/* Single-Ticket Live Replies Thread */}
              <div className="space-y-3 pt-2 border-t border-[#ECECE8] dark:border-[#1F3F32]">
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <MessageSquare size={14} className="text-[#DFB247]" /> Conversation ({liveReplies.length})
                </div>

                {liveReplies.length === 0 ? (
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                    No replies posted yet.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {liveReplies.map((r) => (
                      <div
                        key={r.id}
                        className={`p-3 rounded-lg text-xs border ${
                          r.senderRole === 'admin'
                            ? 'bg-[#DFB247]/10 border-[#DFB247]/40'
                            : 'bg-[#F8F8F6] dark:bg-[#0A1712] border-[#ECECE8] dark:border-[#1F3F32]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold mb-1">
                          <span>
                            {r.senderName}{' '}
                            {r.senderRole === 'admin' && (
                              <span className="text-[#B58900] dark:text-[#DFB247] uppercase text-[10px]">
                                [ADMIN]
                              </span>
                            )}
                          </span>
                          <span className="font-mono-num text-[10px] text-[#8E93A0]">
                            {formatTs(r.createdAt)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap">{r.message}</p>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleSendReply} className="flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write official admin reply..."
                    maxLength={1500}
                    className="flex-1 px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#0A1712] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busyAction || replyText.trim().length < 2}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#DFB247] hover:bg-[#C99B32] text-[#0A1712] text-xs font-bold disabled:opacity-40"
                  >
                    {busyAction ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    Reply
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
