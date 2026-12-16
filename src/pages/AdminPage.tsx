import { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  ClipboardList,
  Flag,
  Loader2,
  Megaphone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  adminPublishAnnouncement,
  adminResolveReport,
  adminSetUserStatus,
  adminSetUserVerified,
  adminUpdateActiveEvents,
  cancelFriendRequest,
  fetchAdminDashboardData,
  fetchFriendsAndRequests,
  removeFriendship,
  respondFriendRequest,
  sendFriendRequest,
  sendMatchInviteNotification,
} from '../lib/socialService';
import { createOnlineRoom } from '../lib/multiplayerService';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { PlayerProfileModal } from '../components/PlayerProfileModal';
import { isPlayerOnline } from '../chess/hardening';
import type {
  AdminLogDoc,
  AnnouncementDoc,
  FriendRequestDoc,
  FriendshipDoc,
  ReportDoc,
  UserPublicProfile,
} from '../chess/types';

type AdminTab = 'users' | 'events' | 'reports' | 'announcements' | 'logs';

export function AdminPage() {
  const {
    isAdmin,
    firebaseUser,
    profile,
    activeEvents,
    refreshEvents,
    refreshSocialCounts,
    notify,
    setActiveOnlineGameId,
    setPage,
  } = useApp();
  const [tab, setTab] = useState<AdminTab>('users');
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState<UserPublicProfile[]>([]);
  const [reports, setReports] = useState<ReportDoc[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>([]);
  const [logs, setLogs] = useState<AdminLogDoc[]>([]);

  const [friends, setFriends] = useState<FriendshipDoc[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestDoc[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestDoc[]>([]);
  const [selectedPlayer, setSelectedPlayer] = useState<UserPublicProfile | null>(null);

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annCategory, setAnnCategory] = useState<AnnouncementDoc['category']>('Release');
  const [publishing, setPublishing] = useState(false);
  const [savingEvents, setSavingEvents] = useState(false);
  const [doubleCoins, setDoubleCoins] = useState(activeEvents.doubleCoins);
  const [doubleExp, setDoubleExp] = useState(activeEvents.doubleExp);
  const [doubleGems, setDoubleGems] = useState(activeEvents.doubleGems);
  const [eventTitle, setEventTitle] = useState(activeEvents.eventTitle);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setDoubleCoins(activeEvents.doubleCoins);
    setDoubleExp(activeEvents.doubleExp);
    setDoubleGems(activeEvents.doubleGems);
    setEventTitle(activeEvents.eventTitle);
  }, [activeEvents]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [data, social] = await Promise.all([
        fetchAdminDashboardData(),
        profile
          ? fetchFriendsAndRequests(profile.uid)
          : Promise.resolve({ friends: [], incoming: [], outgoing: [] }),
      ]);
      setUsers(data.users);
      setReports(data.reports);
      setAnnouncements(data.announcements);
      setLogs(data.logs);
      setFriends(social.friends);
      setIncoming(social.incoming);
      setOutgoing(social.outgoing);
      if (profile) {
        void refreshSocialCounts();
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load admin records.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, profile, refreshSocialCounts]);

  useEffect(() => {
    if (isAdmin) {
      void loadData();
    }
  }, [isAdmin, loadData]);

  if (!isAdmin || !firebaseUser) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-8 text-center space-y-3">
        <ShieldAlert size={30} className="mx-auto text-rose-600 dark:text-rose-400" />
        <h1 className="font-display text-2xl font-semibold text-[#141518] dark:text-[#F4F5F7]">
          Admin Access Required
        </h1>
        <p className="text-sm text-[#52555E] dark:text-[#9CA3AF]">
          This workspace is restricted to authorized IND Chess administrators verified by Firebase Authentication and Firestore security rules.
        </p>
      </div>
    );
  }

  const openReports = reports.filter((r) => r.status === 'open' || r.status === 'reviewing').length;

  async function handleStatusChange(targetUid: string, status: 'active' | 'suspended' | 'banned') {
    if (!firebaseUser) return;
    setBusyId(targetUid);
    try {
      await adminSetUserStatus(firebaseUser.uid, targetUid, status);
      notify(`Updated player status to ${status}.`, 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleVerified(target: UserPublicProfile) {
    if (!firebaseUser) return;
    setBusyId(`verify_${target.uid}`);
    try {
      const next = !target.verified;
      await adminSetUserVerified(firebaseUser.uid, target.uid, next);
      notify(
        next ? `Verified blue tick granted to @${target.username}.` : `Removed verified badge from @${target.username}.`,
        'success',
      );
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update verified badge.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddFriend(target: UserPublicProfile) {
    if (!profile) return;
    try {
      await sendFriendRequest(profile, target);
      notify(`Friend request sent to @${target.username}.`, 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to send friend request.', 'error');
    }
  }

  async function handleChallenge(
    target: UserPublicProfile,
    options: { timeControl: string; rated: boolean },
  ) {
    if (!profile) return;
    if (target.allowChallenges === false) {
      notify(`@${target.username} has disabled direct match challenges.`, 'info');
      return;
    }
    try {
      const { gameId, roomCode } = await createOnlineRoom(profile, {
        mode: 'friend',
        colorChoice: 'random',
        timeControl: options.timeControl,
        rated: options.rated,
        visibility: 'private',
      });
      await sendMatchInviteNotification(profile, target.uid, gameId, roomCode, options.timeControl);
      setActiveOnlineGameId(gameId);
      setPage('Play');
      notify(`Challenge sent to @${target.username} (${options.timeControl}).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to send challenge.', 'error');
    }
  }

  async function handleResolveReport(reportId: string, status: 'resolved' | 'dismissed') {
    if (!firebaseUser) return;
    setBusyId(reportId);
    try {
      await adminResolveReport(
        firebaseUser.uid,
        reportId,
        status,
        status === 'resolved' ? 'Reviewed and actioned by moderator.' : 'Dismissed after review.',
      );
      notify(`Report marked as ${status}.`, 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update report.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handlePublishAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !annTitle.trim() || !annBody.trim()) return;
    setPublishing(true);
    try {
      await adminPublishAnnouncement(firebaseUser.uid, {
        title: annTitle,
        body: annBody,
        category: annCategory,
      });
      setAnnTitle('');
      setAnnBody('');
      notify('Announcement published to home dashboard.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to publish announcement.', 'error');
    } finally {
      setPublishing(false);
    }
  }

  async function handleSaveEvents(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser) return;
    setSavingEvents(true);
    try {
      await adminUpdateActiveEvents(firebaseUser.uid, {
        doubleCoins,
        doubleExp,
        doubleGems,
        eventTitle,
      });
      await refreshEvents();
      await loadData();
      notify('Live event multipliers updated for all players.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save event settings.', 'error');
    } finally {
      setSavingEvents(false);
    }
  }

  async function handleEndAllEvents() {
    if (!firebaseUser) return;
    setSavingEvents(true);
    try {
      await adminUpdateActiveEvents(firebaseUser.uid, {
        doubleCoins: false,
        doubleExp: false,
        doubleGems: false,
        eventTitle: '',
      });
      await refreshEvents();
      await loadData();
      notify('All live 2x events ended.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to end events.', 'error');
    } finally {
      setSavingEvents(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B58900] dark:text-[#E8B400] mb-1">
            <ShieldCheck size={14} /> Verified administrator
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#141518] dark:text-[#F4F5F7]">
            Moderation &amp; Operations
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-xs font-semibold hover:border-[#E8B400] self-start"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh data
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-4">
          <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">Registered accounts</div>
          <div className="font-mono-num text-2xl font-semibold mt-1">{users.length}</div>
        </div>
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-4">
          <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">Open reports</div>
          <div className="font-mono-num text-2xl font-semibold mt-1">{openReports}</div>
        </div>
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-4">
          <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">Announcements</div>
          <div className="font-mono-num text-2xl font-semibold mt-1">{announcements.length}</div>
        </div>
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-4">
          <div className="text-xs text-[#52555E] dark:text-[#9CA3AF]">Audit entries</div>
          <div className="font-mono-num text-2xl font-semibold mt-1">{logs.length}</div>
        </div>
      </div>

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5E5E2] dark:border-[#242424] pb-3">
        {[
          { id: 'users' as AdminTab, label: 'Players', icon: Users },
          { id: 'events' as AdminTab, label: '2x Events', icon: Sparkles },
          { id: 'reports' as AdminTab, label: `Reports (${openReports})`, icon: Flag },
          { id: 'announcements' as AdminTab, label: 'Announcements', icon: Megaphone },
          { id: 'logs' as AdminTab, label: 'Audit Logs', icon: ClipboardList },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                active
                  ? 'bg-[#E8B400] text-[#0F0F0F]'
                  : 'border border-[#D8D8D4] dark:border-[#2C2C2C] text-[#141518] dark:text-[#F4F5F7]'
              }`}
            >
              <Icon size={14} /> {item.label}
            </button>
          );
        })}
      </div>

      {/* Live 2x Events Manager */}
      {tab === 'events' && (
        <form
          onSubmit={handleSaveEvents}
          className="max-w-2xl rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 sm:p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-bold text-[#141518] dark:text-[#F4F5F7]">
              Global 2x Reward Events
            </h2>
            <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] mt-0.5">
              Enable 2x multipliers for Coins, Level EXP, or Gems (for Shop animations &amp; sound packs). Changes update all players cleanly via Firestore.
            </p>
          </div>

          <div>
            <label htmlFor="admin-event-title" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
              Event Banner Title
            </label>
            <input
              id="admin-event-title"
              type="text"
              maxLength={80}
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="Weekend 2x Arena Festival"
              className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#121212] text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="p-3.5 rounded-xl border border-[#E5E5E2] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#121212] flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <div className="text-sm font-bold">2x Coins</div>
                <div className="text-[11px] text-[#52555E] dark:text-[#9CA3AF]">Boards &amp; pieces</div>
              </div>
              <input
                type="checkbox"
                checked={doubleCoins}
                onChange={(e) => setDoubleCoins(e.target.checked)}
                className="accent-[#E8B400] w-4 h-4"
              />
            </label>

            <label className="p-3.5 rounded-xl border border-[#E5E5E2] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#121212] flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <div className="text-sm font-bold">2x EXP</div>
                <div className="text-[11px] text-[#52555E] dark:text-[#9CA3AF]">Faster level up</div>
              </div>
              <input
                type="checkbox"
                checked={doubleExp}
                onChange={(e) => setDoubleExp(e.target.checked)}
                className="accent-[#E8B400] w-4 h-4"
              />
            </label>

            <label className="p-3.5 rounded-xl border border-[#E5E5E2] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#121212] flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <div className="text-sm font-bold">2x Gems</div>
                <div className="text-[11px] text-[#52555E] dark:text-[#9CA3AF]">Sounds &amp; reels</div>
              </div>
              <input
                type="checkbox"
                checked={doubleGems}
                onChange={(e) => setDoubleGems(e.target.checked)}
                className="accent-[#E8B400] w-4 h-4"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={savingEvents}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold shadow-[0_2px_0_#A67F00] disabled:opacity-50"
            >
              {savingEvents && <Loader2 size={14} className="animate-spin" />}
              Save Event Settings
            </button>
            <button
              type="button"
              disabled={savingEvents}
              onClick={() => void handleEndAllEvents()}
              className="px-4 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-xs font-semibold"
            >
              End All Events
            </button>
          </div>
        </form>
      )}

      {/* Users Moderation + Profile + Verified Tick + Friend/Challenge */}
      {tab === 'users' && (
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] divide-y divide-[#ECECE8] dark:divide-[#242424]">
          {users.length === 0 ? (
            <p className="p-6 text-sm text-[#52555E] dark:text-[#9CA3AF]">No user profiles found yet.</p>
          ) : (
            users.map((u) => {
              const isSelf = u.uid === firebaseUser.uid;
              const isAlreadyFriend = friends.some((f) => f.uidA === u.uid || f.uidB === u.uid);
              return (
                <div
                  key={u.uid}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7] flex items-center gap-1.5 flex-wrap">
                      <span>{u.displayName}</span>
                      {u.verified && <VerifiedBadge size={16} />}
                      <span className="font-mono-num font-normal text-xs text-[#52555E] dark:text-[#9CA3AF]">
                        @{u.username}
                      </span>
                    </div>
                    <div className="text-xs text-[#52555E] dark:text-[#9CA3AF] font-mono-num">
                      {u.rating} ELO · {u.gamesPlayed} games · Account: {u.status} ·{' '}
                      <span
                        className={
                          isPlayerOnline(u.isOnline, u.lastSeenAt)
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : ''
                        }
                      >
                        {isPlayerOnline(u.isOnline, u.lastSeenAt) ? 'Online' : 'Offline'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedPlayer(u)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2C303C] text-xs font-semibold"
                    >
                      <UserRound size={12} /> Profile
                    </button>

                    {!isSelf && profile && !isAlreadyFriend && (
                      <button
                        type="button"
                        onClick={() => void handleAddFriend(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E8B400] text-[#B58900] dark:text-[#E8B400] text-xs font-semibold"
                      >
                        <UserPlus size={12} /> Add friend
                      </button>
                    )}

                    {!isSelf && profile && (
                      <button
                        type="button"
                        onClick={() => void handleChallenge(u, { timeControl: '5+0', rated: true })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E8B400] text-[#0F0F0F] text-xs font-bold"
                      >
                        <Swords size={12} /> Challenge
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyId === `verify_${u.uid}`}
                      onClick={() => void handleToggleVerified(u)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold disabled:opacity-40 ${
                        u.verified
                          ? 'border-[#1D9BF0] text-[#1D9BF0]'
                          : 'border-[#D8D8D4] dark:border-[#2C303C]'
                      }`}
                    >
                      <BadgeCheck size={13} />
                      {u.verified ? 'Verified' : 'Verify tick'}
                    </button>

                    {(['active', 'suspended', 'banned'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        disabled={busyId === u.uid || u.status === status || isSelf}
                        onClick={() => void handleStatusChange(u.uid, status)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold capitalize disabled:opacity-40 ${
                          status === 'banned'
                            ? 'border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400'
                            : 'border-[#D8D8D4] dark:border-[#2C303C]'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Reports Queue */}
      {tab === 'reports' && (
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] divide-y divide-[#ECECE8] dark:divide-[#242424]">
          {reports.length === 0 ? (
            <p className="p-6 text-sm text-[#52555E] dark:text-[#9CA3AF]">
              No abuse or fair-play reports submitted.
            </p>
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">
                    {r.category.replace(/_/g, ' ')} · Status: {r.status}
                  </div>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF]">{r.details}</p>
                  <div className="text-xs font-mono-num text-[#52555E] dark:text-[#9CA3AF]">
                    Reported: {r.reportedUid || 'N/A'} · Game: {r.gameId || 'N/A'}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === r.id || r.status === 'resolved'}
                    onClick={() => void handleResolveReport(r.id, 'resolved')}
                    className="px-3 py-1.5 rounded-lg bg-[#E8B400] text-[#0F0F0F] text-xs font-bold disabled:opacity-40"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id || r.status === 'dismissed'}
                    onClick={() => void handleResolveReport(r.id, 'dismissed')}
                    className="px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-xs font-semibold disabled:opacity-40"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Announcements */}
      {tab === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handlePublishAnnouncement}
            className="lg:col-span-5 rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-5 space-y-3"
          >
            <h2 className="text-base font-semibold">Publish announcement</h2>
            <div>
              <label className="block text-xs text-[#52555E] dark:text-[#9CA3AF] mb-1">Title</label>
              <input
                type="text"
                required
                maxLength={100}
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Weekend Blitz Arena"
                className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#121212] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[#52555E] dark:text-[#9CA3AF] mb-1">Category</label>
              <select
                value={annCategory}
                onChange={(e) => setAnnCategory(e.target.value as AnnouncementDoc['category'])}
                className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#121212] text-sm"
              >
                <option value="Release">Release</option>
                <option value="Tournament">Tournament</option>
                <option value="Maintenance">Maintenance</option>
                <option value="Community">Community</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#52555E] dark:text-[#9CA3AF] mb-1">Message</label>
              <textarea
                rows={4}
                required
                maxLength={1000}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Write a clear update for players..."
                className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#121212] text-sm resize-none"
              />
            </div>
            <button
              type="submit"
              disabled={publishing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold disabled:opacity-50"
            >
              {publishing && <Loader2 size={14} className="animate-spin" />}
              Publish now
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] divide-y divide-[#ECECE8] dark:divide-[#242424]">
            {announcements.length === 0 ? (
              <p className="p-6 text-sm text-[#52555E] dark:text-[#9CA3AF]">No announcements published yet.</p>
            ) : (
              announcements.map((a) => (
                <div key={a.id} className="p-4 space-y-1">
                  <div className="text-sm font-semibold">
                    {a.title} <span className="text-xs font-normal text-[#52555E] dark:text-[#9CA3AF]">· {a.category}</span>
                  </div>
                  <p className="text-xs text-[#52555E] dark:text-[#9CA3AF] leading-relaxed">{a.body}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Immutable Audit Logs */}
      {tab === 'logs' && (
        <div className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] divide-y divide-[#ECECE8] dark:divide-[#242424]">
          {logs.length === 0 ? (
            <p className="p-6 text-sm text-[#52555E] dark:text-[#9CA3AF]">No admin actions logged yet.</p>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="p-4 space-y-0.5">
                <div className="font-mono-num text-xs font-semibold text-[#B58900] dark:text-[#E8B400]">
                  {l.action} · Target {l.targetId}
                </div>
                <div className="text-sm text-[#141518] dark:text-[#F4F5F7]">{l.summary}</div>
              </div>
            ))
          )}
        </div>
      )}

      {selectedPlayer && (
        <PlayerProfileModal
          player={selectedPlayer}
          currentUid={profile?.uid}
          friendship={friends.find((f) => f.uidA === selectedPlayer.uid || f.uidB === selectedPlayer.uid)}
          incomingReq={incoming.find((r) => r.fromUid === selectedPlayer.uid)}
          outgoingReq={outgoing.find((r) => r.toUid === selectedPlayer.uid)}
          onClose={() => setSelectedPlayer(null)}
          onAddFriend={handleAddFriend}
          onAcceptRequest={async (req) => {
            await respondFriendRequest(req, true);
            notify(`Connected with @${req.fromUsername}.`, 'success');
            await loadData();
          }}
          onRejectRequest={async (req) => {
            await respondFriendRequest(req, false);
            notify('Request declined.', 'info');
            await loadData();
          }}
          onCancelRequest={async (req) => {
            await cancelFriendRequest(req.id);
            notify('Friend request cancelled.', 'info');
            await loadData();
          }}
          onRemoveFriend={async (f) => {
            await removeFriendship(f.id);
            notify('Removed friend.', 'info');
            await loadData();
          }}
          onChallenge={handleChallenge}
        />
      )}
    </div>
  );
}
