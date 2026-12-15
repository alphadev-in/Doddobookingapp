import type { APIRoute } from 'astro';
import { getBusinessByOwner, getUser, listNotifications, markNotificationRead } from '../../../lib/repo';
import { json, readJson, withErrors } from '../../../lib/http';
import { BookingError } from '../../../lib/booking';
import { sessionUser } from '../../../lib/session';
import { col } from '../../../lib/repo';
import type { Notification } from '../../../lib/types';

export const prerender = false;

/** Mark one notification read, or all notifications read, only if they belong to the signed-in user. */
export const POST: APIRoute = withErrors(async ({ request }) => {
  const u = await sessionUser(request);
  if (!u) throw new BookingError('FORBIDDEN', 'Please sign in', 401);
  const { id, all } = await readJson<{ id?: string; all?: boolean }>(request);
  const user = await getUser(u.uid);
  const business = await getBusinessByOwner(u.uid);
  const email = (user?.email || u.email || '').toLowerCase();
  const isCustomer = user?.role === 'customer' || !business;

  if (all) {
    const rows = await listNotifications(isCustomer ? { customerEmail: email } : { businessId: business!.id }, 500);
    const unread = rows.filter((n) => !n.read);
    await Promise.all(unread.map((n) => markNotificationRead(n.id)));
    return json({ ok: true, marked: unread.length });
  }

  if (!id) throw new BookingError('VALIDATION', 'Notification id is required');
  const doc = await col<Notification>('notifications').doc(String(id)).get();
  if (!doc.exists) throw new BookingError('NOT_FOUND', 'Notification not found', 404);
  const n = doc.data()!;
  const mine = (n.customerEmail && n.customerEmail === email) || (n.businessId && business?.id === n.businessId && user?.role !== 'customer');
  if (!mine) throw new BookingError('NOT_FOUND', 'Notification not found', 404);
  await markNotificationRead(n.id);
  return json({ ok: true });
});
