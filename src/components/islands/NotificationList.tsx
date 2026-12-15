// Notifications: filter unread, mark all read, tap a row to open the related page.
import { useMemo, useState } from 'react';
import { api } from './api';

export interface NotificationRow { id: string; title: string; body: string; href: string; read: boolean; createdAt: string; }

function relativeTime(iso: string) {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  const diffSec = Math.round((then - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 60) return 'Just now';
  const rtf = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  if (abs < 7 * 86400) return rtf.format(Math.round(diffSec / 86400), 'day');
  return new Date(then).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function NotificationList({ initial }: { initial: NotificationRow[] }) {
  const [rows, setRows] = useState(initial);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);
  const unread = useMemo(() => rows.filter((r) => !r.read).length, [rows]);
  const visible = useMemo(() => (filter === 'unread' ? rows.filter((r) => !r.read) : rows), [rows, filter]);

  async function open(n: NotificationRow) {
    if (!n.read) {
      setRows((rs) => rs.map((r) => (r.id === n.id ? { ...r, read: true } : r)));
      await api('/api/notifications/read', { body: { id: n.id } }).catch(() => setError('Could not mark as read, but opening anyway.'));
    }
    window.location.href = n.href;
  }

  async function markAll() {
    if (!unread || marking) return;
    setMarking(true);
    setError(null);
    try {
      await api('/api/notifications/read', { body: { all: true } });
      setRows((rs) => rs.map((r) => ({ ...r, read: true })));
    } catch (e: any) {
      setError(e.message ?? 'Could not mark all as read.');
    } finally {
      setMarking(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Filter notifications">
          {([['all', 'All'], ['unread', `Unread${unread ? ` · ${unread}` : ''}`]] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}
              className={`min-h-9 rounded-lg px-3.5 text-sm font-semibold ${filter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>{label}</button>
          ))}
        </div>
        <button type="button" onClick={markAll} disabled={!unread || marking}
          className="min-h-9 rounded-lg px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-40">
          {marking ? 'Marking…' : unread ? 'Mark all read' : 'All caught up'}
        </button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{error}</p>}
      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-500" aria-hidden="true">
            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 16v-5a6 6 0 10-12 0v5l-2 2h16zM10 21a2 2 0 004 0" /></svg>
          </div>
          <p className="mt-3 font-semibold">{filter === 'unread' && rows.length > 0 ? 'No unread notifications' : "You're all caught up"}</p>
          <p className="mt-1 text-sm text-slate-500">New bookings, changes and cancellations appear here.</p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          {visible.map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => open(n)} className={`flex min-h-16 w-full items-start gap-3 px-4 py-4 text-left hover:bg-slate-50 ${n.read ? '' : 'bg-brand-50/40'}`}>
                <span aria-hidden="true" className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-brand-600'}`} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`min-w-0 flex-1 truncate text-[15px] ${n.read ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>{n.title}</span>
                    <span className="shrink-0 text-[11px] text-slate-400" title={new Date(n.createdAt).toLocaleString('en-GB')}>{relativeTime(n.createdAt)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-slate-500">{n.body}</span>
                </span>
                <span aria-hidden="true" className="mt-2 text-slate-400">›</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
