import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bug,
  Coins,
  FileCheck2,
  Handshake,
  LifeBuoy,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type { DocumentSnapshot } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import {
  addTicketReply,
  collectDeviceInfo,
  compressScreenshotToDataUrl,
  createTicket,
  fetchUserTicketsPage,
  lookupBannedAppealByIdOrEmail,
  subscribeToSingleTicket,
} from '../lib/ticketService';
import type { PublicAppealStatus } from '../chess/ticketsLogic';
import type { Ticket, TicketReply, TicketType } from '../types/tickets';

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

export function TicketsPage() {
  const {
    firebaseUser,
    profile,
    privateSettings,
    ticketRoute,
    navigateTicket,
    notify,
    handleGoogleLogin,
  } = useApp();

  const isRestrictedUser =
    profile?.status === 'banned' || profile?.status === 'suspended';
  const isGuestForAppeal = !firebaseUser;
  const appealOnlyMode = isRestrictedUser || isGuestForAppeal;

  const [myTickets, setMyTickets] = useState<Ticket[]>([]);
  const [cursor, setCursor] = useState<DocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingList, setLoadingList] = useState(false);

  // Create form state
  const [ticketType, setTicketType] = useState<TicketType>(() => {
    if (appealOnlyMode) return 'BANNED_APPEAL';
    return ticketRoute.prefillType && ticketRoute.prefillType !== 'BANNED_APPEAL'
      ? ticketRoute.prefillType
      : 'BUG_REPORT';
  });
  const [username, setUsername] = useState(profile?.username || '');
  const [email, setEmail] = useState(privateSettings?.email || firebaseUser?.email || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [gameId, setGameId] = useState(ticketRoute.prefillGameId || '');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [screenshotError, setScreenshotError] = useState('');
  const [deviceInfo] = useState(() => collectDeviceInfo());
  const [channelLink, setChannelLink] = useState('');
  const [followers, setFollowers] = useState('');
  const [donationAmount, setDonationAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'Card' | 'Other'>('UPI');
  const [transactionId, setTransactionId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Status lookup state (for banned users without login session)
  const [lookupId, setLookupId] = useState('');
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupResult, setLookupResult] = useState<PublicAppealStatus | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupAttempted, setLookupAttempted] = useState(false);

  // Detail state (single ticket subscription)
  const [detailTicket, setDetailTicket] = useState<Ticket | null>(null);
  const [detailReplies, setDetailReplies] = useState<TicketReply[]>([]);
  const [replyInput, setReplyInput] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);

  useEffect(() => {
    if (appealOnlyMode) {
      setTicketType('BANNED_APPEAL');
    } else if (ticketRoute.prefillType && ticketRoute.prefillType !== 'BANNED_APPEAL') {
      setTicketType(ticketRoute.prefillType);
    }
    if (ticketRoute.prefillGameId) {
      setGameId(ticketRoute.prefillGameId);
    }
  }, [appealOnlyMode, ticketRoute.prefillType, ticketRoute.prefillGameId]);

  useEffect(() => {
    if (profile?.username) setUsername(profile.username);
    if (privateSettings?.email || firebaseUser?.email) {
      setEmail(privateSettings?.email || firebaseUser?.email || '');
    }
  }, [profile?.username, privateSettings?.email, firebaseUser?.email]);

  const loadMyTickets = useCallback(
    async (append: boolean = false) => {
      if (!firebaseUser?.uid) {
        setMyTickets([]);
        return;
      }
      setLoadingList(true);
      try {
        const page = await fetchUserTicketsPage(firebaseUser.uid, {
          cursor: append ? cursor : null,
          pageSize: 20,
        });
        setMyTickets((prev) => (append ? [...prev, ...page.tickets] : page.tickets));
        setCursor(page.lastCursor);
        setHasMore(page.hasMore);
      } finally {
        setLoadingList(false);
      }
    },
    [firebaseUser?.uid, cursor],
  );

  useEffect(() => {
    if (ticketRoute.view === 'list' && firebaseUser?.uid) {
      void loadMyTickets(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketRoute.view, firebaseUser?.uid]);

  useEffect(() => {
    if (ticketRoute.view !== 'detail' || !ticketRoute.ticketId) {
      setDetailTicket(null);
      setDetailReplies([]);
      return;
    }
    const unsub = subscribeToSingleTicket(
      ticketRoute.ticketId,
      (t) => setDetailTicket(t),
      (r) => setDetailReplies(r),
    );
    return () => unsub();
  }, [ticketRoute.view, ticketRoute.ticketId]);

  async function handleScreenshotPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setScreenshotError('');
    if (!file) return;
    try {
      const url = await compressScreenshotToDataUrl(file);
      setScreenshotUrl(url);
    } catch (err) {
      setScreenshotError(err instanceof Error ? err.message : 'Unable to attach screenshot.');
    }
  }

  async function handleSubmitTicket(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const activeType: TicketType = appealOnlyMode ? 'BANNED_APPEAL' : ticketType;
      const effectiveTitle =
        activeType === 'BANNED_APPEAL'
          ? title.trim() || `Ban Appeal — @${username.trim() || 'player'}`
          : activeType === 'COLLAB'
            ? title.trim() || `Collab Proposal — ${username.trim()}`
            : activeType === 'DONATION'
              ? title.trim() || `Donation Inquiry (${paymentMethod})`
              : title.trim();

      const created = await createTicket({
        type: activeType,
        uid: firebaseUser?.uid ?? null,
        userStatus: profile?.status ?? (isGuestForAppeal ? 'banned' : 'active'),
        ticketBanUntil: profile?.ticketBanUntil,
        username: username.trim(),
        email: email.trim(),
        title: effectiveTitle,
        description: description.trim(),
        gameId: gameId.trim() || undefined,
        metadata: {
          deviceInfo,
          ...(screenshotUrl ? { screenshotUrl } : {}),
          ...(activeType === 'COLLAB'
            ? {
                channelLink: channelLink.trim(),
                followers: Number(followers) || 0,
              }
            : {}),
          ...(activeType === 'DONATION'
            ? {
                paymentMethod,
                amount: donationAmount.trim(),
                transactionId: transactionId.trim(),
              }
            : {}),
        },
      });

      notify(`Ticket ${created.id} submitted successfully.`, 'success');
      setTitle('');
      setDescription('');
      setScreenshotUrl('');
      setChannelLink('');
      setFollowers('');
      setDonationAmount('');
      setTransactionId('');
      navigateTicket(`/ticket/${created.id}`, { ticketId: created.id });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit ticket.';
      setFormError(msg);
      notify(msg, 'error');
      if (msg.includes('wait 24h') && email.trim()) {
        const existing = await lookupBannedAppealByIdOrEmail('', email.trim());
        if (existing) {
          setLookupResult(existing);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusLookup(e: React.FormEvent) {
    e.preventDefault();
    setLookupBusy(true);
    setLookupAttempted(true);
    try {
      const res = await lookupBannedAppealByIdOrEmail(lookupId, lookupEmail);
      setLookupResult(res);
      if (!res) {
        notify('No appeal found matching that Ticket ID or email.', 'info');
      }
    } finally {
      setLookupBusy(false);
    }
  }

  async function handleUserReply(e: React.FormEvent) {
    e.preventDefault();
    if (!detailTicket || !replyInput.trim()) return;
    setReplyBusy(true);
    try {
      await addTicketReply(detailTicket.id, {
        senderUid: firebaseUser?.uid || detailTicket.userId || 'guest',
        senderName: profile?.username || detailTicket.username || 'Player',
        senderRole: 'user',
        message: replyInput,
      });
      setReplyInput('');
      notify('Reply sent.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to send reply.', 'error');
    } finally {
      setReplyBusy(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header & Route Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E2] dark:border-[#D8B24C]/15 pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E7412] dark:text-[#DFB247] mb-1">
            <LifeBuoy size={14} /> IND Chess Support Center
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#141518] dark:text-[#F4F5F7]">
            {appealOnlyMode ? 'Account Appeal & Status' : 'Support Tickets'}
          </h1>
          <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-1">
            {isRestrictedUser
              ? 'Your account is currently restricted. You may submit 1 appeal every 24 hours and track its status here.'
              : appealOnlyMode
                ? 'Submit 1 ban appeal every 24 hours and track its status here, or sign in to submit bug reports, collabs, or donation inquiries.'
                : 'Submit bug reports, creator collaborations, donation inquiries, or review your ticket replies.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {firebaseUser && !isRestrictedUser && (
            <button
              type="button"
              onClick={() => navigateTicket('/tickets')}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                ticketRoute.view === 'list'
                  ? 'border-[#DFB247] bg-[#DFB247] text-[#111610]'
                  : 'border-[#D8D8D4] dark:border-[#D8B24C]/18'
              }`}
            >
              My Tickets
            </button>
          )}
          <button
            type="button"
            onClick={() => navigateTicket(appealOnlyMode ? '/ticket' : '/ticket/new')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap ${
              ticketRoute.view === 'new'
                ? 'bg-[#DFB247] text-[#111610]'
                : 'border border-[#D8D8D4] dark:border-[#D8B24C]/18'
            }`}
          >
            <Plus size={13} /> {appealOnlyMode ? 'Submit Appeal' : 'New Ticket'}
          </button>
          <button
            type="button"
            onClick={() => navigateTicket('/ticket/status')}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap ${
              ticketRoute.view === 'status'
                ? 'border-[#DFB247] bg-[#DFB247] text-[#111610]'
                : 'border-[#D8D8D4] dark:border-[#D8B24C]/18'
            }`}
          >
            Check Appeal Status
          </button>
        </div>
      </div>

      {/* VIEW: /tickets (Signed-in My Tickets list) */}
      {ticketRoute.view === 'list' && (
        <section className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 divide-y divide-[#ECECE8] dark:divide-[#D8B24C]/12">
          {!firebaseUser ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-[#52555E] dark:text-[#9CA3AF]">
                Sign in with Google to view your personal support history, or use Submit Appeal / Check Appeal Status above if your account is restricted.
              </p>
              <button
                type="button"
                onClick={() => void handleGoogleLogin()}
                className="px-4 py-2 rounded-lg bg-[#DFB247] text-[#111610] text-xs font-bold"
              >
                Sign in with Google
              </button>
            </div>
          ) : loadingList && myTickets.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Loading your tickets...
            </div>
          ) : myTickets.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-[#52555E] dark:text-[#9CA3AF]">
                You haven&apos;t created any support tickets yet.
              </p>
              <button
                type="button"
                onClick={() => navigateTicket(appealOnlyMode ? '/ticket' : '/ticket/new')}
                className="px-4 py-2 rounded-lg bg-[#DFB247] text-[#111610] text-xs font-bold"
              >
                Create Ticket
              </button>
            </div>
          ) : (
            <>
              {myTickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigateTicket(`/ticket/${t.id}`, { ticketId: t.id })}
                  className="w-full text-left p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#F8F8F6] dark:hover:bg-[#162E25]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-[11px] font-mono-num">
                      <span className="font-bold text-[#9E7412] dark:text-[#DFB247]">{t.type}</span>
                      <span className="px-1.5 py-0.5 rounded bg-[#EAEAE6] dark:bg-[#132920] uppercase font-semibold">
                        {t.status}
                      </span>
                      <span className="text-[#8E93A0]">{t.id}</span>
                    </div>
                    <div className="text-sm font-semibold truncate">{t.title}</div>
                    {t.adminReply && (
                      <div className="text-xs text-[#9E7412] dark:text-[#DFB247] truncate">
                        Admin reply: {t.adminReply}
                      </div>
                    )}
                  </div>
                  <div className="text-xs font-mono-num text-[#8E93A0] shrink-0">
                    {formatTs(t.updatedAt || t.createdAt)}
                  </div>
                </button>
              ))}
              {hasMore && (
                <div className="p-3 text-center">
                  <button
                    type="button"
                    disabled={loadingList}
                    onClick={() => void loadMyTickets(true)}
                    className="px-4 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 text-xs font-semibold"
                  >
                    Load more
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* VIEW: /ticket/status (Appeal Status Lookup) */}
      {ticketRoute.view === 'status' && (
        <section className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold">Check Ban Appeal Status</h2>
          <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
            Enter your Ticket ID or the Email used on your appeal submission.
          </p>
          <form onSubmit={handleStatusLookup} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={lookupId}
              onChange={(e) => setLookupId(e.target.value)}
              placeholder="Ticket ID (e.g. tkt_...)"
              className="px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-xs font-mono-num"
            />
            <input
              type="email"
              value={lookupEmail}
              onChange={(e) => setLookupEmail(e.target.value)}
              placeholder="Email address"
              className="px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-xs"
            />
            <button
              type="submit"
              disabled={lookupBusy || (!lookupId.trim() && !lookupEmail.trim())}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold disabled:opacity-40"
            >
              {lookupBusy ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              Lookup Appeal
            </button>
          </form>

          {lookupResult && (
            <div className="p-4 rounded-xl border border-[#DFB247]/50 bg-[#DFB247]/10 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 font-mono-num">
                <span className="font-bold text-[#9E7412] dark:text-[#DFB247]">
                  {lookupResult.id} · {lookupResult.type}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#0F0F0F] text-[#DFB247] uppercase font-bold">
                  {lookupResult.status}
                </span>
              </div>
              <div className="text-sm font-bold">{lookupResult.title}</div>
              {lookupResult.maskedEmail && (
                <div className="text-[11px] font-mono-num text-[#52555E] dark:text-[#CBD5E1]">
                  Email on file: {lookupResult.maskedEmail}
                </div>
              )}
              <p className="text-[#52555E] dark:text-[#CBD5E1]">{lookupResult.description}</p>
              {lookupResult.adminReply && (
                <div className="pt-1 font-semibold">
                  Moderator response: {lookupResult.adminReply}
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  navigateTicket(`/ticket/${lookupResult.id}`, { ticketId: lookupResult.id })
                }
                className="text-xs font-bold text-[#9E7412] dark:text-[#DFB247] underline"
              >
                Open ticket thread
              </button>
            </div>
          )}

          {lookupAttempted && !lookupResult && !lookupBusy && (
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              No matching appeal record was found.
            </p>
          )}
        </section>
      )}

      {/* VIEW: /ticket or /ticket/new (Create Ticket / Appeal Form) */}
      {ticketRoute.view === 'new' && (
        <form
          onSubmit={handleSubmitTicket}
          className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 sm:p-6 space-y-5"
        >
          {!appealOnlyMode ? (
            <div>
              <label className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-2">
                Ticket Type
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { id: 'BUG_REPORT' as TicketType, label: 'Bug Report', icon: Bug, sub: 'Game, board, or ELO issue' },
                  { id: 'COLLAB' as TicketType, label: 'Creator Collab', icon: Handshake, sub: 'YouTube, Instagram, sponsors' },
                  { id: 'DONATION' as TicketType, label: 'Donation / UPI', icon: Coins, sub: 'UPI / Card inquiry' },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = ticketType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTicketType(opt.id)}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-[#DFB247] bg-[#DFB247]/10'
                          : 'border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-[#F8F8F6] dark:bg-[#091511]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <Icon size={14} className={active ? 'text-[#DFB247]' : ''} />
                        {opt.label}
                      </div>
                      <div className="text-[11px] text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl border border-[#DFB247]/40 bg-[#DFB247]/10 flex items-start gap-2.5">
              <ShieldAlert size={18} className="text-[#DFB247] shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-bold text-[#141518] dark:text-[#F4F5F7]">
                  Banned / Suspended Appeal Form (1 appeal per 24h)
                </div>
                <p className="text-[#52555E] dark:text-[#CBD5E1] mt-0.5">
                  No sign-in session required if you are locked out. Provide your exact username and email so moderators can locate and unban your account.
                </p>
              </div>
            </div>
          )}

          {formError && (
            <div className="p-3 rounded-lg border border-rose-400/60 bg-rose-500/10 text-xs font-semibold text-rose-600 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle size={14} /> {formError}
            </div>
          )}

          {lookupResult && formError.includes('24h') && (
            <div className="p-3 rounded-lg border border-[#DFB247]/40 bg-[#DFB247]/10 text-xs space-y-1">
              <div className="font-bold">Existing Appeal Status: {lookupResult.status}</div>
              <div>Ticket ID: <span className="font-mono-num">{lookupResult.id}</span></div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tkt-username" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                Username *
              </label>
              <input
                id="tkt-username"
                type="text"
                required
                minLength={2}
                maxLength={40}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="your_username"
                className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-sm"
              />
            </div>

            <div>
              <label htmlFor="tkt-email" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                Email Address *
              </label>
              <input
                id="tkt-email"
                type="email"
                required
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tkt-title" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
              {appealOnlyMode ? 'Appeal Subject *' : 'Title *'}
            </label>
            <input
              id="tkt-title"
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                appealOnlyMode
                  ? 'Appeal against account suspension / ban'
                  : ticketType === 'BUG_REPORT'
                    ? 'Brief summary (e.g., ELO did not update after checkmate)'
                    : ticketType === 'COLLAB'
                      ? 'YouTube / Instagram collaboration proposal'
                      : 'UPI / Donation verification inquiry'
              }
              className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-sm"
            />
          </div>

          {ticketType === 'BUG_REPORT' && !appealOnlyMode && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="tkt-gameid" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                  Game ID (Optional)
                </label>
                <input
                  id="tkt-gameid"
                  type="text"
                  maxLength={64}
                  value={gameId}
                  onChange={(e) => setGameId(e.target.value)}
                  placeholder="game_..."
                  className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                  Screenshot (Optional, max 2MB)
                </label>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-xs font-semibold cursor-pointer">
                  <Upload size={13} />
                  {screenshotUrl ? 'Screenshot attached' : 'Upload screenshot'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleScreenshotPick}
                    className="sr-only"
                  />
                </label>
                {screenshotError && (
                  <p className="text-[11px] text-rose-500 mt-1">{screenshotError}</p>
                )}
              </div>
            </div>
          )}

          {ticketType === 'COLLAB' && !appealOnlyMode && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="tkt-channel" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                  Channel Link (Instagram / YouTube) *
                </label>
                <input
                  id="tkt-channel"
                  type="url"
                  required
                  maxLength={200}
                  value={channelLink}
                  onChange={(e) => setChannelLink(e.target.value)}
                  placeholder="https://youtube.com/@yourchannel"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-sm"
                />
              </div>
              <div>
                <label htmlFor="tkt-followers" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                  Followers / Subscribers *
                </label>
                <input
                  id="tkt-followers"
                  type="number"
                  required
                  min={0}
                  value={followers}
                  onChange={(e) => setFollowers(e.target.value)}
                  placeholder="10000"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-sm font-mono-num"
                />
              </div>
            </div>
          )}

          {ticketType === 'DONATION' && !appealOnlyMode && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="tkt-pay-method" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                  Payment Method
                </label>
                <select
                  id="tkt-pay-method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as 'UPI' | 'Card' | 'Other')}
                  className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-sm"
                >
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="tkt-amount" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                  Amount (Optional)
                </label>
                <input
                  id="tkt-amount"
                  type="text"
                  maxLength={32}
                  value={donationAmount}
                  onChange={(e) => setDonationAmount(e.target.value)}
                  placeholder="₹500"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-sm"
                />
              </div>
              <div>
                <label htmlFor="tkt-txid" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                  Transaction ID (Optional)
                </label>
                <input
                  id="tkt-txid"
                  type="text"
                  maxLength={100}
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value)}
                  placeholder="UTR / Ref ID"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-sm font-mono-num"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="tkt-desc" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
              {appealOnlyMode
                ? 'Banned Reason & Explanation *'
                : ticketType === 'COLLAB'
                  ? 'Proposal (min 50 characters) *'
                  : ticketType === 'BUG_REPORT'
                    ? 'Bug Description (min 20 characters) *'
                    : 'Message *'}
            </label>
            <textarea
              id="tkt-desc"
              rows={5}
              required
              minLength={ticketType === 'COLLAB' && !appealOnlyMode ? 50 : ticketType === 'BUG_REPORT' && !appealOnlyMode ? 20 : 10}
              maxLength={3000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                appealOnlyMode
                  ? 'Explain why your ban or suspension should be reviewed...'
                  : ticketType === 'COLLAB'
                    ? 'Share your audience details, content format, and collaboration timeline (min 50 characters)...'
                    : 'Describe exact steps or details...'
              }
              className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-sm resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] font-mono-num text-[#8E93A0]">
              Device info: {deviceInfo}
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold shadow-[0_3px_0_#8A6512] disabled:opacity-50"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <FileCheck2 size={14} />}
              {appealOnlyMode ? 'Submit Appeal' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      )}

      {/* VIEW: /ticket/{id} (Single Ticket Detail + Real-Time Replies) */}
      {ticketRoute.view === 'detail' && (
        <section className="rounded-xl border border-[#E5E5E2] dark:border-[#D8B24C]/15 bg-white dark:bg-[#0D1C16]/88 p-5 sm:p-6 space-y-5">
          <button
            type="button"
            onClick={() => navigateTicket(firebaseUser && !isRestrictedUser ? '/tickets' : '/ticket/status')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] hover:text-[#DFB247]"
          >
            <ArrowLeft size={14} /> Back to tickets
          </button>

          {!detailTicket ? (
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
              Loading ticket or ticket not accessible...
            </p>
          ) : (
            <>
              <div className="border-b border-[#ECECE8] dark:border-[#D8B24C]/15 pb-4 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
                  <span className="font-bold text-[#9E7412] dark:text-[#DFB247]">{detailTicket.type}</span>
                  <span>·</span>
                  <span className="px-2 py-0.5 rounded bg-[#EAEAE6] dark:bg-[#132920] uppercase font-bold">
                    {detailTicket.status}
                  </span>
                  <span>·</span>
                  <span className="text-[#8E93A0]">ID: {detailTicket.id}</span>
                </div>
                <h2 className="text-xl font-bold text-[#141518] dark:text-[#F4F5F7]">
                  {detailTicket.title}
                </h2>
                <p className="text-sm text-[#141518] dark:text-[#E5E7EB] whitespace-pre-wrap pt-2">
                  {detailTicket.description}
                </p>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <MessageSquare size={14} className="text-[#DFB247]" />
                  Live Support Thread ({detailReplies.length})
                </div>

                {detailReplies.length === 0 ? (
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">
                    Waiting for moderator response. Updates appear here live.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {detailReplies.map((r) => (
                      <div
                        key={r.id}
                        className={`p-3.5 rounded-lg text-xs border ${
                          r.senderRole === 'admin'
                            ? 'bg-[#DFB247]/10 border-[#DFB247]/40'
                            : 'bg-[#F8F8F6] dark:bg-[#091511] border-[#ECECE8] dark:border-[#D8B24C]/15'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold mb-1">
                          <span>
                            {r.senderName}{' '}
                            {r.senderRole === 'admin' && (
                              <span className="text-[#9E7412] dark:text-[#DFB247] uppercase text-[10px]">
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

                {firebaseUser && (
                  <form onSubmit={handleUserReply} className="flex gap-2 pt-2">
                    <input
                      type="text"
                      value={replyInput}
                      onChange={(e) => setReplyInput(e.target.value)}
                      placeholder="Add follow-up message..."
                      maxLength={1500}
                      className="flex-1 px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#D8B24C]/18 bg-[#F8F8F6] dark:bg-[#091511] text-xs"
                    />
                    <button
                      type="submit"
                      disabled={replyBusy || replyInput.trim().length < 2}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#DFB247] hover:bg-[#E9C974] text-[#111610] text-xs font-bold disabled:opacity-40"
                    >
                      {replyBusy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                      Send
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
