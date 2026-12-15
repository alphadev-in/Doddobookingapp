// Turn on phone notifications for this device. Works for the installed app (iPhone: add to Home Screen first)
// and delivers background alerts through Web Push even when Doddo is closed.
import { useEffect, useState } from 'react';
import { api } from './api';

type State = 'checking' | 'unsupported' | 'needs-install' | 'off' | 'on' | 'denied' | 'error';

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
}

export default function PushToggle({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<State>('checking');
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return setState('unsupported');
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && !isStandalone()) return setState('needs-install');
    if (Notification.permission === 'denied') return setState('denied');
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    setState(sub ? 'on' : 'off');
  }

  useEffect(() => {
    refresh().catch(() => setState('unsupported'));
    const onVisible = () => { if (!document.hidden) refresh().catch(() => {}); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  async function enable() {
    setError(null);
    try {
      setState('checking');
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return setState(permission === 'denied' ? 'denied' : 'off');
      if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register('/sw.js');
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await api<{ publicKey: string }>('/api/push/public-key');
      if (!publicKey) throw new Error('Notifications are not set up yet. Please try again later.');
      const existing = await reg.pushManager.getSubscription();
      const sub = existing ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) as any });
      await api('/api/push/subscribe', { body: sub.toJSON() });
      setState('on');
    } catch (e: any) {
      setError(e.message ?? 'Could not turn on notifications.');
      setState('error');
    }
  }

  async function disable() {
    setError(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await api('/api/push/subscribe', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => {});
        await sub.unsubscribe();
      }
      setState('off');
    } catch (e: any) {
      setError(e.message ?? 'Could not turn off notifications.');
      setState('error');
    }
  }

  if (compact) {
    if (state === 'checking' || state === 'on' || state === 'unsupported') return null;
    return (
      <div className="rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-600 text-white shadow-sm" aria-hidden="true">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 16v-5a6 6 0 10-12 0v5l-2 2h16zM10 21a2 2 0 004 0" /></svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-slate-900">Turn on booking alerts</p>
            <p className="mt-0.5 text-sm leading-snug text-slate-600">
              {state === 'needs-install' ? 'Add Doddo to your Home Screen to get background alerts on iPhone.' : state === 'denied' ? 'Notifications are blocked in your browser settings.' : 'Get notified on your phone when a booking comes in — even when the app is closed.'}
            </p>
            {state === 'error' && error && <p className="mt-1 text-xs text-rose-700">{error}</p>}
          </div>
        </div>
        {state !== 'denied' && (
          <button type="button" onClick={enable} className="mt-3 min-h-11 w-full rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm">
            {state === 'needs-install' ? 'Show install steps' : 'Enable notifications'}
          </button>
        )}
      </div>
    );
  }

  if (state === 'checking') return null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-semibold">
          <svg className="h-5 w-5 text-brand-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M18 16v-5a6 6 0 10-12 0v5l-2 2h16zM10 21a2 2 0 004 0" /></svg>
          Phone notifications
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {state === 'on' && 'On for this device. You’ll get an alert in the background when a booking comes in or changes.'}
          {state === 'off' && 'Get an alert on your phone even when Doddo is closed. Tap the alert to open it.'}
          {state === 'needs-install' && 'On iPhone, first tap Share → Add to Home Screen, open Doddo from your Home Screen, then turn this on.'}
          {state === 'denied' && 'Notifications are blocked for this site. Allow them in your browser or phone settings.'}
          {state === 'unsupported' && 'This browser does not support notifications. Add Doddo to your Home Screen and try again.'}
          {state === 'error' && (error ?? 'Something went wrong.')}
        </p>
      </div>
      {state === 'off' || state === 'error' ? (
        <button type="button" onClick={enable} className="min-h-11 shrink-0 rounded-xl bg-brand-600 px-4 font-semibold text-white">Turn on alerts</button>
      ) : state === 'on' ? (
        <button type="button" onClick={disable} className="min-h-11 shrink-0 rounded-xl border border-slate-300 px-4 font-medium text-slate-700">Turn off</button>
      ) : state === 'needs-install' ? (
        <button type="button" onClick={() => (window as any).DoddoPWA?.openInstall?.()} className="min-h-11 shrink-0 rounded-xl border border-slate-300 px-4 font-medium text-slate-700">How to install</button>
      ) : null}
    </div>
  );
}
