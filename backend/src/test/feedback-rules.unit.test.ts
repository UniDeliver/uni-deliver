import assert from 'assert';
import {
  adminFeedbackQuerySchema,
  adminUpdateFeedbackSchema,
  canTransitionFeedback,
  createFeedbackSchema,
} from '@unideliver/shared';
import {
  FeedbackRecord,
  defaultPriority,
  followUpDecision,
  formatTicketNo,
  toAdminFeedbackDto,
  toCustomerFeedbackDto,
} from '../modules/feedback/feedback.rules';

function test(name: string, fn: () => void) {
  fn();
  console.log(`  ✅ ${name}`);
}

console.log('🧪 Feedback rules (SHA-2)\n');

test('default priority', () => {
  assert.strictEqual(defaultPriority('complaint', 'missing_item'), 'high');
  assert.strictEqual(defaultPriority('complaint', 'payment'), 'high');
  assert.strictEqual(defaultPriority('complaint', 'late_delivery'), 'normal');
  assert.strictEqual(defaultPriority('feedback', 'payment'), 'low');
  assert.strictEqual(defaultPriority('suggestion', 'other'), 'low');
});

test('ticket number uses the Asia/Colombo date', () => {
  // 2026-12-06T19:00Z is 00:30 on 7 Dec in Colombo.
  assert.strictEqual(formatTicketNo(new Date('2026-12-06T19:00:00Z'), 3), 'FB-20261207-0003');
});

test('transitions follow the contract table', () => {
  assert.ok(canTransitionFeedback('open', 'in_review'));
  assert.ok(canTransitionFeedback('in_review', 'resolved'));
  assert.ok(canTransitionFeedback('resolved', 'closed'));
  assert.ok(!canTransitionFeedback('closed', 'open'));
  assert.ok(!canTransitionFeedback('dismissed', 'in_review'));
  assert.ok(!canTransitionFeedback('open', 'closed'));
});

test('customer follow-up: append, reopen within 7 days, closed after', () => {
  const now = new Date('2026-12-10T00:00:00Z');
  assert.strictEqual(followUpDecision('open', undefined, now), 'append');
  assert.strictEqual(followUpDecision('in_review', undefined, now), 'append');
  assert.strictEqual(followUpDecision('resolved', new Date('2026-12-05T00:00:00Z'), now), 'reopen');
  assert.strictEqual(followUpDecision('resolved', new Date('2026-12-01T00:00:00Z'), now), 'closed');
  assert.strictEqual(followUpDecision('closed', undefined, now), 'closed');
  assert.strictEqual(followUpDecision('dismissed', undefined, now), 'closed');
});

const record: FeedbackRecord = {
  _id: '6754b2a1c2b9e1a2b3c4d5f0',
  ticketNo: 'FB-20261207-0003',
  customerId: '6754a1f0c2b9e1a2b3c4d5e1',
  orderId: '6754a1f0c2b9e1a2b3c4d5e6',
  orderNo: 'UD-20261207-0042',
  kind: 'complaint',
  topic: 'missing_item',
  message: 'My order came without the iced coffee.',
  status: 'in_review',
  priority: 'high',
  thread: [
    { byRole: 'admin', message: 'Checked with outlet; item was missed.', visibleToCustomer: false, at: new Date('2026-12-07T08:30:00Z') },
    { byRole: 'admin', message: 'Sorry about that.', visibleToCustomer: true, at: new Date('2026-12-07T09:02:00Z') },
  ],
  statusHistory: [
    { status: 'open', at: new Date('2026-12-07T08:15:00Z'), byRole: 'customer' },
    { status: 'in_review', at: new Date('2026-12-07T08:30:00Z'), byRole: 'admin' },
  ],
  createdAt: new Date('2026-12-07T08:15:00Z'),
  updatedAt: new Date('2026-12-07T09:02:00Z'),
};

test('customer view hides internal notes, priority and history', () => {
  const dto = toCustomerFeedbackDto(record);
  assert.strictEqual(dto.thread.length, 1);
  assert.strictEqual(dto.thread[0].message, 'Sorry about that.');
  assert.ok(!('visibleToCustomer' in dto.thread[0]));
  assert.strictEqual(dto.priority, undefined);
  assert.strictEqual(dto.statusHistory, undefined);
  assert.ok(!JSON.stringify(dto).includes('Checked with outlet'));
});

test('admin view includes everything', () => {
  const dto = toAdminFeedbackDto(record, 'Ama P.');
  assert.strictEqual(dto.thread.length, 2);
  assert.strictEqual(dto.thread[0].visibleToCustomer, false);
  assert.strictEqual(dto.priority, 'high');
  assert.strictEqual(dto.customerName, 'Ama P.');
  assert.strictEqual(dto.statusHistory?.length, 2);
});

test('schemas: rating only for feedback; resolve needs a summary; status accepts a list', () => {
  assert.ok(!createFeedbackSchema.safeParse({ kind: 'complaint', topic: 'other', rating: 4, message: 'Long enough text' }).success);
  assert.ok(createFeedbackSchema.safeParse({ kind: 'feedback', topic: 'other', rating: 4, message: 'Long enough text' }).success);
  assert.ok(!adminUpdateFeedbackSchema.safeParse({ status: 'resolved' }).success);
  assert.ok(!adminUpdateFeedbackSchema.safeParse({ status: 'dismissed' }).success);
  const q = adminFeedbackQuerySchema.parse({ status: 'open,in_review' });
  assert.deepStrictEqual(q.status, ['open', 'in_review']);
  assert.ok(!adminFeedbackQuerySchema.safeParse({ status: 'open,bogus' }).success);
});

console.log('\n🎉 ALL FEEDBACK RULE TESTS PASSED');
