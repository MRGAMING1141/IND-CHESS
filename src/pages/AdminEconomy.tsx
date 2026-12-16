import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Gem,
  Loader2,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { DocumentSnapshot } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { adminAdjustUserEconomy, fetchEconomyLogsPage } from '../lib/economyModerationService';
import { ECONOMY_REASONS, MAX_ECONOMY_AMOUNT, validateEconomyMutation } from '../chess/ticketsLogic';
import type { UserPublicProfile } from '../chess/types';
import type {
  EconomyActionType,
  EconomyCurrencyType,
  EconomyLog,
  EconomyReason,
} from '../types/tickets';

interface AdminEconomyProps {
  users: UserPublicProfile[];
  onUsersRefresh: () => Promise<void>;
}

function formatTs(val: unknown): string {
  if (!val) return 'Just now';
  const ms =
    typeof (val as { toMillis?: () => number }).toMillis === 'function'
      ? (val as { toMillis: () => number }).toMillis()
      : typeof (val as { seconds?: number }).seconds === 'number'
        ? (val as { seconds: number }).seconds * 1000
        : 0;
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleString();
}

export function AdminEconomy({ users, onUsersRefresh }: AdminEconomyProps) {
  const { firebaseUser, profile, notify } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUid, setSelectedUid] = useState<string>('');
  const [currency, setCurrency] = useState<EconomyCurrencyType>('coins');
  const [action, setAction] = useState<EconomyActionType>('add');
  const [amountInput, setAmountInput] = useState('100');
  const [reasonCategory, setReasonCategory] = useState<EconomyReason>('Reward');
  const [reasonDetails, setReasonDetails] = useState('Event Prize');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [logs, setLogs] = useState<EconomyLog[]>([]);
  const [logsCursor, setLogsCursor] = useState<DocumentSnapshot | null>(null);
  const [logsHasMore, setLogsHasMore] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@/, '');
    if (!q) return users;
    return users.filter(
      (u) =>
        u.usernameLower.includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q),
    );
  }, [users, searchQuery]);

  const selectedUser = useMemo(
    () => users.find((u) => u.uid === selectedUid) ?? null,
    [users, selectedUid],
  );

  useEffect(() => {
    if (!selectedUid && users.length > 0) {
      const nonSelf = users.find((u) => u.uid !== firebaseUser?.uid) ?? users[0];
      if (nonSelf) setSelectedUid(nonSelf.uid);
    }
  }, [users, selectedUid, firebaseUser?.uid]);

  const loadLogs = useCallback(async (append: boolean = false) => {
    setLoadingLogs(true);
    try {
      const page = await fetchEconomyLogsPage({
        cursor: append ? logsCursor : null,
        pageSize: 20,
      });
      setLogs((prev) => (append ? [...prev, ...page.logs] : page.logs));
      setLogsCursor(page.lastCursor);
      setLogsHasMore(page.hasMore);
    } finally {
      setLoadingLogs(false);
    }
  }, [logsCursor]);

  useEffect(() => {
    void loadLogs(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parsedAmount = Number(amountInput);
  const combinedReason = useMemo(() => {
    const detail = reasonDetails.trim();
    if (!detail || detail.toLowerCase() === reasonCategory.toLowerCase()) {
      return reasonCategory;
    }
    return `${reasonCategory}: ${detail}`.slice(0, 200);
  }, [reasonCategory, reasonDetails]);

  const currentTargetBalance = selectedUser
    ? Math.max(0, Math.floor(currency === 'coins' ? (selectedUser.coins ?? 0) : (selectedUser.gems ?? 0)))
    : 0;

  const validation = useMemo(() => {
    if (!firebaseUser || !selectedUser) {
      return { valid: false, newBalance: 0, error: 'Select a target player first.' };
    }
    return validateEconomyMutation({
      adminUid: firebaseUser.uid,
      targetUid: selectedUser.uid,
      currentBalance: currentTargetBalance,
      type: currency,
      action,
      amount: parsedAmount,
      reason: combinedReason,
    });
  }, [firebaseUser, selectedUser, currentTargetBalance, currency, action, parsedAmount, combinedReason]);

  function openActionConfirmation(nextCurrency: EconomyCurrencyType, nextAction: EconomyActionType) {
    setCurrency(nextCurrency);
    setAction(nextAction);
    if (!firebaseUser || !selectedUser) {
      notify('Select a player first.', 'error');
      return;
    }
    const bal = Math.max(
      0,
      Math.floor(nextCurrency === 'coins' ? (selectedUser.coins ?? 0) : (selectedUser.gems ?? 0)),
    );
    const check = validateEconomyMutation({
      adminUid: firebaseUser.uid,
      targetUid: selectedUser.uid,
      currentBalance: bal,
      type: nextCurrency,
      action: nextAction,
      amount: parsedAmount,
      reason: combinedReason,
    });
    if (!check.valid) {
      notify(check.error || 'Please check amount and reason.', 'error');
      return;
    }
    setConfirmOpen(true);
  }

  async function handleConfirmAdjustment() {
    if (!firebaseUser || !selectedUser) return;
    setSubmitting(true);
    try {
      const res = await adminAdjustUserEconomy({
        adminUid: firebaseUser.uid,
        adminName: profile?.username || firebaseUser.email || 'Admin',
        targetUid: selectedUser.uid,
        type: currency,
        action,
        amount: parsedAmount,
        reason: combinedReason,
      });
      setConfirmOpen(false);
      const label = currency === 'gems' ? 'Gems' : 'Coins';
      const verb = action === 'add' ? 'Granted' : 'Removed';
      notify(
        `${verb} ${parsedAmount.toLocaleString()} ${label} (${res.oldBalance} → ${res.newBalance}) for @${selectedUser.username}.`,
        'success',
      );
      await Promise.all([onUsersRefresh(), loadLogs(false)]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Economy transaction failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const confirmText = selectedUser
    ? `${action === 'add' ? 'Give' : 'Remove'} ${Number.isFinite(parsedAmount) ? parsedAmount : 0} ${currency === 'gems' ? 'Gems' : 'Coins'} ${action === 'add' ? 'to' : 'from'} @${selectedUser.username}? Reason: ${combinedReason}`
    : '';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Player Selector */}
        <section className="lg:col-span-5 rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#141518] dark:text-[#F4F5F7]">Select Player</h2>
            <span className="text-xs font-mono-num text-[#52555E] dark:text-[#9CA3AF]">
              {filteredUsers.length} players
            </span>
          </div>

          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E93A0]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search username or UID..."
              aria-label="Search player for economy update"
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#0F0F0F] text-sm"
            />
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-[#ECECE8] dark:divide-[#242424] rounded-lg border border-[#ECECE8] dark:border-[#242424]">
            {filteredUsers.length === 0 ? (
              <p className="p-4 text-xs text-[#52555E] dark:text-[#9CA3AF]">No matching users found.</p>
            ) : (
              filteredUsers.map((u) => {
                const isSelected = u.uid === selectedUser?.uid;
                const isSelf = u.uid === firebaseUser?.uid;
                return (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => setSelectedUid(u.uid)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'bg-[#E8B400]/12 border-l-2 border-[#E8B400]'
                        : 'hover:bg-[#F8F8F6] dark:hover:bg-[#1C1C1C]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#141518] dark:text-[#F4F5F7] truncate">
                        @{u.username} {isSelf && <span className="text-[#8E93A0]">(You)</span>}
                      </div>
                      <div className="text-[11px] text-[#52555E] dark:text-[#9CA3AF] truncate">
                        {u.displayName} · {u.status}
                      </div>
                    </div>
                    <div className="text-right font-mono-num text-[11px] shrink-0">
                      <div className="text-[#B58900] dark:text-[#E8B400] font-bold">
                        {(u.coins ?? 0).toLocaleString()} C
                      </div>
                      <div className="text-[#B58900] dark:text-[#E8B400] font-semibold">
                        {(u.gems ?? 0).toLocaleString()} G
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Adjustment Controls */}
        <section className="lg:col-span-7 rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] p-4 sm:p-5 space-y-5">
          {!selectedUser ? (
            <p className="text-sm text-[#52555E] dark:text-[#9CA3AF]">
              Select a player from the directory to manage Coins and Gems.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#ECECE8] dark:border-[#242424]">
                <div>
                  <div className="text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF]">Target Account</div>
                  <div className="text-lg font-bold text-[#141518] dark:text-[#F4F5F7]">
                    {selectedUser.displayName}{' '}
                    <span className="font-mono-num text-sm font-normal text-[#8E93A0]">
                      @{selectedUser.username}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3 font-mono-num">
                  <div className="px-3 py-1.5 rounded-lg border border-[#E8B400]/40 bg-[#E8B400]/10 text-[#B58900] dark:text-[#E8B400] text-xs font-bold inline-flex items-center gap-1.5">
                    <Coins size={14} />
                    {(selectedUser.coins ?? 0).toLocaleString()} Coins
                  </div>
                  <div className="px-3 py-1.5 rounded-lg border border-[#E8B400]/40 bg-[#E8B400]/10 text-[#B58900] dark:text-[#E8B400] text-xs font-bold inline-flex items-center gap-1.5">
                    <Gem size={14} />
                    {(selectedUser.gems ?? 0).toLocaleString()} Gems
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="econ-amount" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                    Amount (1 - {MAX_ECONOMY_AMOUNT.toLocaleString()})
                  </label>
                  <input
                    id="econ-amount"
                    type="number"
                    min={1}
                    max={MAX_ECONOMY_AMOUNT}
                    step={1}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#0F0F0F] text-sm font-mono-num"
                  />
                </div>

                <div>
                  <label htmlFor="econ-reason-cat" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                    Reason Category
                  </label>
                  <select
                    id="econ-reason-cat"
                    value={reasonCategory}
                    onChange={(e) => setReasonCategory(e.target.value as EconomyReason)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#0F0F0F] text-sm"
                  >
                    {ECONOMY_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="econ-reason-text" className="block text-xs font-semibold text-[#52555E] dark:text-[#9CA3AF] mb-1">
                  Reason Note (Required, min 5 characters)
                </label>
                <input
                  id="econ-reason-text"
                  type="text"
                  maxLength={160}
                  value={reasonDetails}
                  onChange={(e) => setReasonDetails(e.target.value)}
                  placeholder="e.g., Weekend Arena Tournament Winner"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2A2A2A] bg-[#F8F8F6] dark:bg-[#0F0F0F] text-sm"
                />
              </div>

              {selectedUser.uid === firebaseUser?.uid && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  Admin cannot give or remove coins/gems from their own account.
                </p>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={submitting || selectedUser.uid === firebaseUser?.uid}
                  onClick={() => openActionConfirmation('coins', 'add')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold disabled:opacity-40"
                >
                  <PlusCircle size={14} /> Give Coins
                </button>
                <button
                  type="button"
                  disabled={submitting || selectedUser.uid === firebaseUser?.uid}
                  onClick={() => openActionConfirmation('gems', 'add')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold disabled:opacity-40"
                >
                  <PlusCircle size={14} /> Give Gems
                </button>
                <button
                  type="button"
                  disabled={submitting || selectedUser.uid === firebaseUser?.uid}
                  onClick={() => openActionConfirmation('coins', 'remove')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-rose-400/60 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-bold disabled:opacity-40"
                >
                  <MinusCircle size={14} /> Remove Coins
                </button>
                <button
                  type="button"
                  disabled={submitting || selectedUser.uid === firebaseUser?.uid}
                  onClick={() => openActionConfirmation('gems', 'remove')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-rose-400/60 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-bold disabled:opacity-40"
                >
                  <MinusCircle size={14} /> Remove Gems
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Economy Audit Ledger */}
      <section className="rounded-xl border border-[#E5E5E2] dark:border-[#242424] bg-white dark:bg-[#161616] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECECE8] dark:border-[#242424] flex items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#141518] dark:text-[#F4F5F7]">
            Economy Transactions Ledger (Immutable)
          </h2>
          <button
            type="button"
            onClick={() => void loadLogs(false)}
            disabled={loadingLogs}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-xs font-semibold"
          >
            <RefreshCw size={13} className={loadingLogs ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>

        {logs.length === 0 ? (
          <p className="p-6 text-xs text-[#52555E] dark:text-[#9CA3AF]">
            No economy updates logged yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8F8F6] dark:bg-[#121212] text-[#52555E] dark:text-[#9CA3AF] border-b border-[#ECECE8] dark:border-[#242424]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Player</th>
                  <th className="py-2.5 px-4 font-semibold">Change</th>
                  <th className="py-2.5 px-4 font-semibold">Balance</th>
                  <th className="py-2.5 px-4 font-semibold">Reason</th>
                  <th className="py-2.5 px-4 font-semibold">Admin</th>
                  <th className="py-2.5 px-4 font-semibold">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECE8] dark:divide-[#242424]">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 font-semibold">
                      @{l.targetUsername || l.targetUid}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num font-bold">
                      <span
                        className={
                          l.action === 'add'
                            ? 'text-[#B58900] dark:text-[#E8B400]'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {l.action === 'add' ? '+' : '-'}
                        {l.amount.toLocaleString()} {l.type === 'gems' ? 'Gems' : 'Coins'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-[#52555E] dark:text-[#9CA3AF]">
                      {l.oldBalance} → {l.newBalance}
                    </td>
                    <td className="py-2.5 px-4 max-w-xs truncate">{l.reason}</td>
                    <td className="py-2.5 px-4 text-[#52555E] dark:text-[#9CA3AF]">
                      {l.adminName}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-[#52555E] dark:text-[#9CA3AF] whitespace-nowrap">
                      {formatTs(l.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {logsHasMore && (
          <div className="p-3 border-t border-[#ECECE8] dark:border-[#242424] text-center">
            <button
              type="button"
              disabled={loadingLogs}
              onClick={() => void loadLogs(true)}
              className="px-4 py-1.5 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-xs font-semibold"
            >
              {loadingLogs ? 'Loading...' : 'Load more'}
            </button>
          </div>
        )}
      </section>

      {/* Confirmation Modal */}
      {confirmOpen && selectedUser && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm economy update"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E5E5E2] dark:border-[#2A2A2A] bg-white dark:bg-[#161616] p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-[#B58900] dark:text-[#E8B400] font-bold text-sm">
                <CheckCircle2 size={18} />
                Confirm Balance Update
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                aria-label="Cancel confirmation"
                className="text-[#8E93A0]"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-sm font-semibold text-[#141518] dark:text-[#F4F5F7]">{confirmText}</p>
            <div className="text-xs font-mono-num text-[#52555E] dark:text-[#9CA3AF] bg-[#F8F8F6] dark:bg-[#0F0F0F] p-3 rounded-lg border border-[#ECECE8] dark:border-[#242424]">
              New {currency === 'gems' ? 'Gems' : 'Coins'} balance: {currentTargetBalance} →{' '}
              {validation.valid ? validation.newBalance : 'Invalid'}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#D8D8D4] dark:border-[#2C2C2C] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || !validation.valid}
                onClick={() => void handleConfirmAdjustment()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E8B400] hover:bg-[#D4A400] text-[#0F0F0F] text-xs font-bold disabled:opacity-40"
              >
                {submitting && <Loader2 size={13} className="animate-spin" />}
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
