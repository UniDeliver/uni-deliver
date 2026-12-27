import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import { AccountStatus, FEEDBACK_DAILY_LIMIT, OrderStatus, Role } from '@unideliver/shared';
import { AuditLogModel } from '../models/audit-log.model';
import { FeedbackModel } from '../models/feedback.model';
import { OrderModel } from '../models/order.model';
import { IUser } from '../models/user.model';
import { ApiHarness } from './api-harness';

/** Feedback API F1–F7: docs/admin/SHA-1-feedback-contract.md. */

const api = new ApiHarness();
let admin: IUser;
let ama: IUser;
let nuwan: IUser;
let rider: IUser;

before(() => api.start('feedback'));
after(() => api.stop());
beforeEach(async () => {
  await api.clear();
  [admin, ama, nuwan, rider] = await Promise.all([
    api.user(Role.ADMIN, 'Ops Admin'),
    api.user(Role.CUSTOMER, 'Ama Perera'),
    api.user(Role.CUSTOMER, 'Nuwan Silva'),
    api.user(Role.RIDER, 'Kasun'),
  ]);
});

const suggestion = { kind: 'suggestion', topic: 'other', message: 'Please add more vegetarian outlets.' };
async function submit(user: IUser, input: object = suggestion) {
  const res = await api.call(user, 'POST', '/feedback', input);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}
const setStatus = (id: string, body: object) => api.call(admin, 'PATCH', `/admin/feedback/${id}`, body);

async function orderFor(user: IUser) {
  return OrderModel.create({
    orderNo: 'UD-TEST-1',
    customerId: user._id,
    restaurantId: new mongoose.Types.ObjectId(),
    restaurantName: 'Campus Café',
    items: [{ menuItemId: new mongoose.Types.ObjectId(), name: 'Kottu', unitPrice: 60000, quantity: 1, subtotal: 60000 }],
    pricing: { itemsSubtotal: 60000, deliveryFee: 15000, total: 75000 },
    deliveryAddress: { label: 'Hostel', zoneName: 'Hostel B', addressLine1: 'Room 1' },
    status: OrderStatus.DELIVERED,
    statusHistory: [{ status: OrderStatus.DELIVERED, at: new Date(), byRole: Role.RIDER }],
    payment: { expected: 75000 },
    idempotencyKey: 'seed-1',
    requestFingerprint: 'fp-1',
  });
}

test('each route only accepts its own roles', async () => {
  const { id } = await submit(ama);
  const suspended = await api.user(Role.ADMIN, 'Old Admin', AccountStatus.SUSPENDED);
  const adminRoutes: [string, string, object?][] = [
    ['GET', '/admin/feedback'],
    ['PATCH', `/admin/feedback/${id}`, { status: 'in_review' }],
    ['POST', `/admin/feedback/${id}/responses`, { message: 'Hello', visibleToCustomer: true }],
  ];
  for (const [method, path, body] of adminRoutes) {
    assert.equal((await api.call(null, method, path, body)).status, 401, `${method} ${path}`);
    for (const user of [ama, rider, suspended]) {
      assert.equal((await api.call(user, method, path, body)).status, 403, `${user.name} ${method} ${path}`);
    }
  }
  assert.equal((await api.call(null, 'POST', '/feedback', suggestion)).status, 401);
  assert.equal((await api.call(rider, 'POST', '/feedback', suggestion)).status, 403);
  assert.equal((await api.call(admin, 'GET', '/feedback/mine')).status, 403);
  assert.equal((await FeedbackModel.findById(id))!.status, 'open');
});

test('customers see only their own tickets and orders', async () => {
  const { id } = await submit(ama);
  await submit(nuwan);
  const mine = await api.call(ama, 'GET', '/feedback/mine');
  assert.deepEqual([mine.body.meta.total, mine.body.data[0].id], [1, id]);

  assert.equal((await api.call(nuwan, 'GET', `/feedback/${id}`)).status, 404);
  assert.equal((await api.call(nuwan, 'POST', `/feedback/${id}/messages`, { message: 'Hi' })).status, 404);
  assert.equal((await api.call(ama, 'GET', '/feedback/not-an-id')).status, 404);

  const order = await orderFor(ama);
  const complaint = { kind: 'complaint', topic: 'missing_item', orderId: String(order._id), message: 'The iced coffee was missing.' };
  assert.equal((await api.call(nuwan, 'POST', '/feedback', complaint)).status, 404);
  assert.equal((await submit(ama, complaint)).orderNo, 'UD-TEST-1');
  const again = await api.call(ama, 'POST', '/feedback', complaint);
  assert.deepEqual([again.status, again.body.error.code], [409, 'FEEDBACK_ALREADY_OPEN']);
});

test('reply, internal note and resolve are saved, audited and shown correctly', async () => {
  const { id } = await submit(ama);
  const respond = (message: string, visibleToCustomer: boolean) =>
    api.call(admin, 'POST', `/admin/feedback/${id}/responses`, { message, visibleToCustomer });
  assert.equal((await respond('Outlet confirmed the mistake.', false)).body.data.status, 'open');
  assert.equal((await respond('Sorry, we are checking.', true)).body.data.status, 'in_review');
  const resolved = await setStatus(id, { status: 'resolved', expectedStatus: 'in_review', resolutionSummary: 'Outlets added.' });
  assert.equal(resolved.status, 200);

  const seen = (await api.call(ama, 'GET', `/feedback/${id}`)).body.data;
  assert.deepEqual([seen.status, seen.resolutionSummary], ['resolved', 'Outlets added.']);
  assert.deepEqual(seen.thread.map((t: any) => t.message), ['Sorry, we are checking.']);
  for (const hidden of ['priority', 'statusHistory', 'customerName']) assert.ok(!(hidden in seen), hidden);

  const full = (await api.call(admin, 'GET', `/feedback/${id}`)).body.data;
  assert.equal(full.thread.length, 2);
  assert.equal(full.customerName, 'Ama Perera');

  const audit = await AuditLogModel.find({ entityId: id }).sort({ at: 1, _id: 1 }).lean();
  assert.deepEqual(audit.map(a => [a.action, a.before?.status, a.after?.status, String(a.actorId)]), [
    ['feedback.status.update', 'open', 'in_review', String(admin._id)],
    ['feedback.status.update', 'in_review', 'resolved', String(admin._id)],
  ]);
});

test('stale, forbidden and incomplete changes are refused and not audited', async () => {
  const { id } = await submit(ama);
  const stale = await setStatus(id, { status: 'resolved', expectedStatus: 'in_review', resolutionSummary: 'Done' });
  assert.deepEqual([stale.status, stale.body.error.code], [409, 'FEEDBACK_STALE']);
  const jump = await setStatus(id, { status: 'closed' });
  assert.deepEqual([jump.status, jump.body.error.code], [409, 'INVALID_FEEDBACK_TRANSITION']);
  assert.equal((await setStatus(id, { status: 'resolved' })).status, 422);
  assert.equal((await setStatus(id, { status: 'dismissed' })).status, 422);
  assert.equal((await FeedbackModel.findById(id))!.status, 'open');
  assert.equal(await AuditLogModel.countDocuments(), 0);
});

test('a customer follow-up reopens a resolved ticket', async () => {
  const { id } = await submit(ama);
  await setStatus(id, { status: 'resolved', resolutionSummary: 'Done' });
  const res = await api.call(ama, 'POST', `/feedback/${id}/messages`, { message: 'It happened again.' });
  assert.deepEqual([res.status, res.body.data.status], [201, 'in_review']);
  assert.equal(await AuditLogModel.countDocuments({ entityId: id, actorId: ama._id }), 1);

  await setStatus(id, { status: 'dismissed', reason: 'Duplicate' });
  const closed = await api.call(ama, 'POST', `/feedback/${id}/messages`, { message: 'Hello?' });
  assert.deepEqual([closed.status, closed.body.error.code], [409, 'FEEDBACK_CLOSED']);
});

test('admin queue puts high priority first, then oldest, with filters and pages', async () => {
  const first = await submit(ama);
  const second = await submit(nuwan);
  const urgent = await submit(nuwan);
  await setStatus(urgent.id, { priority: 'high' });

  const list = async (qs = '') => (await api.call(admin, 'GET', `/admin/feedback${qs}`)).body;
  assert.deepEqual((await list()).data.map((f: any) => f.id), [urgent.id, first.id, second.id]);
  assert.deepEqual((await list('?limit=1&page=2')).data.map((f: any) => f.id), [first.id]);
  assert.equal((await list('?priority=high')).meta.total, 1);
  assert.equal((await list('?status=resolved,closed')).meta.total, 0);
});

test('admin queue filters by Colombo day and rejects impossible dates', async () => {
  const { id } = await submit(ama);
  // 00:30 on 7 December in Colombo.
  await FeedbackModel.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { createdAt: new Date('2026-12-06T19:00:00Z') } });
  const get = (qs: string) => api.call(admin, 'GET', `/admin/feedback?${qs}`);
  assert.equal((await get('from=2026-12-07&to=2026-12-07')).body.meta.total, 1);
  assert.equal((await get('from=2026-12-06&to=2026-12-06')).body.meta.total, 0);
  assert.equal((await get('from=2026-02-30')).status, 422);
  assert.equal((await get('from=2026-12-08&to=2026-12-07')).status, 422);
});

test('a customer can send only the daily limit', async () => {
  for (let i = 0; i < FEEDBACK_DAILY_LIMIT; i++) await submit(ama);
  assert.equal((await api.call(ama, 'POST', '/feedback', suggestion)).status, 429);
  await submit(nuwan);
});
