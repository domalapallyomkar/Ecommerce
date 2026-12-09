import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  LifeBuoy,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { SupportTicket } from '../../types';

export function SupportDeskPage() {
  const { user } = useAuth();
  const isStaffSupport = user?.role === 'ADMIN' || user?.role === 'SUPPORT';

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [myOrders, setMyOrders] = useState<
    Array<{ id: string; orderNumber: string; createdAt: string }>
  >([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // New ticket form
  const [showCreate, setShowCreate] = useState(false);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('ORDER_ISSUE');
  const [orderId, setOrderId] = useState('');
  const [initialMessage, setInitialMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reply box
  const [replyText, setReplyText] = useState('');

  async function loadTickets() {
    setLoading(true);
    setError(null);
    try {
      const [data, ordersData] = await Promise.all([
        apiFetch<{ tickets: SupportTicket[] }>('/api/modules/tickets'),
        apiFetch<{ orders: Array<{ id: string; orderNumber: string; createdAt: string }> }>(
          '/api/market/orders/mine',
        ).catch(() => ({ orders: [] })),
      ]);
      setTickets(data.tickets);
      setMyOrders(ordersData.orders || []);
      if (!selectedId && data.tickets.length > 0) {
        setSelectedId(data.tickets[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load support tickets.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTickets();
  }, []);

  const selectedTicket = tickets.find((t) => t.id === selectedId) || null;

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !initialMessage.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ ticket: SupportTicket }>('/api/modules/tickets', {
        method: 'POST',
        body: JSON.stringify({
          subject: subject.trim(),
          category,
          orderId: orderId.trim() || undefined,
          message: initialMessage.trim(),
        }),
      });
      setNotice(`Created ticket ${res.ticket.ticketNumber}.`);
      setSubject('');
      setOrderId('');
      setInitialMessage('');
      setShowCreate(false);
      await loadTickets();
      setSelectedId(res.ticket.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create ticket.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setError(null);
    try {
      await apiFetch(`/api/modules/tickets/${selectedTicket.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ message: replyText.trim() }),
      });
      setReplyText('');
      await loadTickets();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send reply.');
    }
  }

  async function handleUpdateStatus(status: SupportTicket['status']) {
    if (!selectedTicket) return;
    setError(null);
    try {
      await apiFetch(`/api/modules/tickets/${selectedTicket.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(`Ticket ${selectedTicket.ticketNumber} marked ${status}.`);
      await loadTickets();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update status.');
    }
  }

  const statusBadge = (status: SupportTicket['status']) => {
    switch (status) {
      case 'OPEN':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'IN_PROGRESS':
        return 'bg-blue-50 text-blue-800 border-blue-200';
      case 'RESOLVED':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'CLOSED':
        return 'bg-slate-100 text-slate-700 border-slate-300';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          New Support Ticket
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            onClick={() => setNotice(null)}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreateTicket}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Raise a Support / Grievance Ticket
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Subject
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Missing item or refund inquiry"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="ORDER_ISSUE">Order Issue</option>
                <option value="REFUND_DISPUTE">Refund Dispute</option>
                <option value="DELIVERY_DELAY">Delivery Delay</option>
                <option value="WALLET_PAYMENT">Wallet / Payment</option>
                <option value="GRIEVANCE">Grievance Officer</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Related Order (optional)
            </label>
            <select
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">None / General Inquiry</option>
              {myOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} ({new Date(o.createdAt).toLocaleDateString()})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Message
            </label>
            <textarea
              required
              rows={3}
              value={initialMessage}
              onChange={(e) => setInitialMessage(e.target.value)}
              placeholder="Describe the issue in detail..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading tickets...
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <LifeBuoy className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-2 text-sm font-medium text-slate-700">
            No support tickets found.
          </p>
          <p className="text-xs text-slate-500">
            Click &ldquo;New Support Ticket&rdquo; if you need assistance.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Ticket list */}
          <div className="space-y-2 lg:col-span-1">
            {tickets.map((t) => (
              <button
                key={t.id}
                onClick={() => setSelectedId(t.id)}
                className={`w-full rounded-xl border p-4 text-left transition ${
                  selectedId === t.id
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-white hover:border-indigo-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs opacity-80">
                    {t.ticketNumber}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      selectedId === t.id
                        ? 'border-white/30 bg-white/10 text-white'
                        : statusBadge(t.status)
                    }`}
                  >
                    {t.status}
                  </span>
                </div>
                <div className="mt-1 font-semibold text-sm line-clamp-1">
                  {t.subject}
                </div>
                <div className="mt-1 flex items-center justify-between text-xs opacity-75">
                  <span>{t.category}</span>
                  <span>{new Date(t.createdAt).toLocaleDateString()}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Ticket conversation */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2 flex flex-col">
            {selectedTicket ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500">
                        {selectedTicket.ticketNumber}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadge(
                          selectedTicket.status,
                        )}`}
                      >
                        {selectedTicket.status}
                      </span>
                    </div>
                    <h2 className="mt-1 text-lg font-bold text-slate-900">
                      {selectedTicket.subject}
                    </h2>
                    {selectedTicket.user && (
                      <p className="text-xs text-slate-500">
                        Requester: {selectedTicket.user.fullName} ({selectedTicket.user.role})
                      </p>
                    )}
                  </div>

                  {isStaffSupport && (
                    <div className="flex flex-wrap gap-2">
                      {(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const).map(
                        (st) => (
                          <button
                            key={st}
                            onClick={() => handleUpdateStatus(st)}
                            disabled={selectedTicket.status === st}
                            className={`rounded-lg px-2.5 py-1 text-xs font-medium border ${
                              selectedTicket.status === st
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {st}
                          </button>
                        ),
                      )}
                    </div>
                  )}
                </div>

                <div className="my-4 flex-1 space-y-3 max-h-96 overflow-y-auto pr-1">
                  {(selectedTicket.messages || []).map((m) => {
                    const isMine = m.senderId === user?.id;
                    return (
                      <div
                        key={m.id}
                        className={`rounded-lg p-3 text-sm ${
                          isMine
                            ? 'ml-8 bg-indigo-600 text-white'
                            : 'mr-8 bg-slate-100 text-slate-900'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between text-[11px] opacity-75">
                          <span className="font-semibold">
                            {m.senderName} ({m.senderRole})
                          </span>
                          <span>{new Date(m.createdAt).toLocaleString()}</span>
                        </div>
                        <p className="whitespace-pre-wrap">{m.message}</p>
                      </div>
                    );
                  })}
                </div>

                <form
                  onSubmit={handleSendReply}
                  className="flex gap-2 border-t border-slate-100 pt-4"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a reply..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                  >
                    <Send className="h-4 w-4" />
                    Reply
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
                <MessageSquare className="mr-2 h-4 w-4" />
                Select a ticket to view messages
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
