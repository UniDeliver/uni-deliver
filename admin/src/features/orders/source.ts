import { AdminOrderDetailDto, AdminOrderRowDto, OrderStatus, PageMeta, PaymentStatus, Role, localRangeUtc } from '@unideliver/shared';
import { adminApiClient, adminApiPage } from '../../lib/api';
import { usersApi } from '../users/api';
import { FIXTURE_NOW, FIXTURE_ORDERS } from './fixtures';

/**
 * Where the admin order screens read from. The query parameters match
 * `adminOrderListQuerySchema` in @unideliver/shared.
 *
 * The live API (GET /admin/orders, GET /admin/orders/:id, backend/src/modules/admin-orders) is
 * the default. Set NEXT_PUBLIC_ORDERS_SOURCE=fixture to show the labelled sample data instead,
 * e.g. for a demo without a database.
 */

export interface OrderListFilters {
  status?: OrderStatus[];
  payment?: PaymentStatus;
  riderId?: string;
  q?: string;
  from?: string;
  to?: string;
  page: number;
  limit: number;
}

export interface OrderListResult {
  items: AdminOrderRowDto[];
  meta: PageMeta;
  /** Clock to measure "minutes in status" against (fixtures use a fixed time). */
  now: number;
}

export interface RiderOption {
  id: string;
  label: string;
}

export interface OrdersSource {
  isSample: boolean;
  /** Every rider, suspended ones too: their past orders still count. Sorted by name. */
  listRiders(token: string | null): Promise<RiderOption[]>;
  list(token: string | null, filters: OrderListFilters): Promise<OrderListResult>;
  get(token: string | null, id: string): Promise<{ order: AdminOrderDetailDto | null; now: number }>;
}

const byLabel = (a: RiderOption, b: RiderOption) => a.label.localeCompare(b.label);

function toQuery(f: OrderListFilters): string {
  const p = new URLSearchParams();
  if (f.status?.length) p.set('status', f.status.join(','));
  if (f.payment) p.set('payment', f.payment);
  if (f.riderId) p.set('riderId', f.riderId);
  if (f.q) p.set('q', f.q);
  if (f.from) p.set('from', f.from);
  if (f.to) p.set('to', f.to);
  p.set('page', String(f.page));
  p.set('limit', String(f.limit));
  return p.toString();
}

const apiSource: OrdersSource = {
  isSample: false,
  async listRiders(token) {
    const { data } = await usersApi.list(token, { role: Role.RIDER });
    // The vehicle number tells riders with the same name apart.
    return data
      .map(r => ({ id: r.id, label: [r.name || 'Unnamed rider', r.rider?.vehicleNo].filter(Boolean).join(' · ') }))
      .sort(byLabel);
  },
  async list(token, filters) {
    const { data, meta } = await adminApiPage<AdminOrderRowDto[]>(`/admin/orders?${toQuery(filters)}`, token);
    return { items: data, meta, now: Date.now() };
  },
  async get(token, id) {
    const order = await adminApiClient<AdminOrderDetailDto>(`/admin/orders/${encodeURIComponent(id)}`, token);
    return { order, now: Date.now() };
  },
};

const fixtureSource: OrdersSource = {
  isSample: true,
  async listRiders() {
    const names = new Map(FIXTURE_ORDERS.flatMap(o => (o.riderId ? [[o.riderId, o.riderName ?? o.riderId] as const] : [])));
    return [...names].map(([id, label]) => ({ id, label })).sort(byLabel);
  },
  async list(_token, f) {
    let rows: AdminOrderRowDto[] = FIXTURE_ORDERS;
    if (f.status?.length) rows = rows.filter(o => f.status!.includes(o.status));
    if (f.payment) rows = rows.filter(o => o.paymentStatus === f.payment && o.status !== OrderStatus.CANCELLED);
    if (f.riderId) rows = rows.filter(o => o.riderId === f.riderId);
    if (f.q) {
      const q = f.q.toLowerCase();
      rows = rows.filter(o => o.orderNo.toLowerCase().includes(q) || o.customerName.toLowerCase().includes(q));
    }
    if (f.from || f.to) {
      const { start, end } = localRangeUtc(f.from ?? f.to!, f.to ?? f.from!);
      rows = rows.filter(o => {
        const t = new Date(o.placedAt).getTime();
        return t >= start.getTime() && t < end.getTime();
      });
    }
    rows = [...rows].sort((a, b) => b.placedAt.localeCompare(a.placedAt));
    const items = rows.slice((f.page - 1) * f.limit, f.page * f.limit);
    return { items, meta: { page: f.page, limit: f.limit, total: rows.length }, now: FIXTURE_NOW };
  },
  async get(_token, id) {
    return { order: FIXTURE_ORDERS.find(o => o.id === id) ?? null, now: FIXTURE_NOW };
  },
};

export const ordersSource: OrdersSource = process.env.NEXT_PUBLIC_ORDERS_SOURCE === 'fixture' ? fixtureSource : apiSource;
