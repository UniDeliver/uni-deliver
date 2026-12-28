'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AdminUpdateFeedbackInput, FEEDBACK_PRIORITIES, FeedbackPriority, canTransitionFeedback } from '@unideliver/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Modal,
  PageHeader,
  Select,
  SkeletonRows,
  TextArea,
} from '../../../../src/components/ui';
import { useAdminAuth } from '../../../../src/context/AdminAuthContext';
import { useAdminQuery } from '../../../../src/hooks/useAdminQuery';
import { AdminApiError } from '../../../../src/lib/api';
import { feedbackApi } from '../../../../src/features/feedback/api';
import { PRIORITY_TONE, STATUS_TONE } from '../../../../src/features/feedback/tones';
import { formatDateTime, humanize } from '../../../../src/lib/format';

type Dialog = { kind: 'resolve' | 'dismiss'; text: string } | null;

/** Ticket detail (wireframe §6): thread, reply or internal note, status and priority changes. */
export default function FeedbackDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAdminAuth();
  const ticket = useAdminQuery(`feedback:${id}`, t => feedbackApi.get(t, id));
  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);

  const f = ticket.data;

  async function run(fn: () => Promise<unknown>, done?: () => void) {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      done?.();
      ticket.reload();
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 409) {
        setNotice({ tone: 'info', text: `${err.message} The latest version has been loaded.` });
        setDialog(null);
        ticket.reload();
      } else {
        setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Something went wrong' });
      }
    } finally {
      setBusy(false);
    }
  }

  if (ticket.loading && !f) return <SkeletonRows rows={8} />;
  if (ticket.error && !f) {
    if (ticket.error instanceof AdminApiError && ticket.error.status === 404) {
      return (
        <Card>
          <EmptyState>
            Ticket not found. <Link href="/feedback" className="text-secondary hover:underline">Back to the queue</Link>
          </EmptyState>
        </Card>
      );
    }
    return <ErrorState error={ticket.error} onRetry={ticket.reload} what="this ticket" />;
  }
  if (!f) return null;

  const update = (body: AdminUpdateFeedbackInput, done?: () => void) =>
    run(() => feedbackApi.update(token, f.id, { ...body, expectedStatus: f.status }), done);
  const terminal = f.status === 'closed' || f.status === 'dismissed';

  return (
    <div className="space-y-6">
      <PageHeader
        title={f.ticketNo}
        subtitle={
          <Link href="/feedback" className="font-semibold text-secondary hover:underline">
            ← Feedback
          </Link>
        }
      >
        <Badge tone={STATUS_TONE[f.status]}>{humanize(f.status)}</Badge>
        <Select
          label="Priority"
          value={f.priority ?? 'normal'}
          onChange={v => update({ priority: v as FeedbackPriority })}
          options={FEEDBACK_PRIORITIES.map(p => ({ value: p, label: humanize(p) }))}
        />
      </PageHeader>

      {notice && (
        <div
          role="alert"
          className={`px-4 py-2.5 rounded-xl text-label ${notice.tone === 'error' ? 'bg-danger-container text-on-danger-container' : 'bg-warn-container/60 text-warn'}`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card
            title={`${humanize(f.kind)} · ${humanize(f.topic)}`}
            action={f.priority && <Badge tone={PRIORITY_TONE[f.priority]}>{f.priority}</Badge>}
          >
            <div className="space-y-3 text-label">
              <div className="p-3 rounded-xl bg-surface-low">
                <div className="text-outline mb-1">
                  {f.customerName ?? 'Customer'} · {formatDateTime(f.createdAt)}
                  {f.rating && <span className="ml-2 text-warn">{'★'.repeat(f.rating)}</span>}
                </div>
                <p className="text-ink whitespace-pre-wrap">{f.message}</p>
              </div>
              {f.thread.map((t, i) => (
                <div
                  key={i}
                  className={`p-3 rounded-xl ${t.visibleToCustomer === false ? 'bg-warn-container/40' : t.byRole === 'admin' ? 'bg-secondary-container/30 ml-8' : 'bg-surface-low'}`}
                >
                  <div className="text-outline mb-1">
                    {t.visibleToCustomer === false ? '🔒 Internal note' : t.byRole === 'admin' ? 'Admin → customer' : f.customerName ?? 'Customer'} · {formatDateTime(t.at)}
                  </div>
                  <p className="text-ink whitespace-pre-wrap">{t.message}</p>
                </div>
              ))}
              {f.resolutionSummary && (
                <p className="text-secondary">
                  Resolution: <span className="text-ink">{f.resolutionSummary}</span>
                </p>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-line">
              <TextArea
                rows={3}
                placeholder={internal ? 'Internal note (admins only)…' : 'Reply to the customer…'}
                value={reply}
                maxLength={1000}
                onChange={e => setReply(e.target.value)}
                aria-label="Reply"
              />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-label text-ink-soft">
                  <input type="checkbox" checked={internal || terminal} disabled={terminal} onChange={e => setInternal(e.target.checked)} />
                  Internal note (customer can&apos;t see it)
                </label>
                <Button
                  variant="primary"
                  disabled={busy || !reply.trim()}
                  onClick={() =>
                    run(
                      () => feedbackApi.respond(token, f.id, { message: reply.trim(), visibleToCustomer: !(internal || terminal) }),
                      () => setReply(''),
                    )
                  }
                >
                  {internal || terminal ? 'Add note' : 'Send reply'}
                </Button>
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Details">
            <dl className="grid grid-cols-[80px_1fr] gap-y-2 text-label">
              <dt className="text-outline">Customer</dt>
              <dd className="text-ink">{f.customerName ?? '–'}</dd>
              <dt className="text-outline">Order</dt>
              <dd className="text-ink">{f.orderNo ?? '–'}</dd>
              <dt className="text-outline">Submitted</dt>
              <dd className="text-ink">{formatDateTime(f.createdAt)}</dd>
            </dl>
          </Card>

          <Card title="Status">
            <div className="flex flex-wrap gap-2">
              {canTransitionFeedback(f.status, 'in_review') && (
                <Button disabled={busy} onClick={() => update({ status: 'in_review' })}>
                  {f.status === 'resolved' ? 'Reopen' : 'Mark in review'}
                </Button>
              )}
              {canTransitionFeedback(f.status, 'resolved') && (
                <Button variant="primary" disabled={busy} onClick={() => setDialog({ kind: 'resolve', text: '' })}>
                  Resolve…
                </Button>
              )}
              {canTransitionFeedback(f.status, 'closed') && (
                <Button disabled={busy} onClick={() => update({ status: 'closed' })}>
                  Close
                </Button>
              )}
              {canTransitionFeedback(f.status, 'dismissed') && (
                <Button variant="danger" disabled={busy} onClick={() => setDialog({ kind: 'dismiss', text: '' })}>
                  Dismiss…
                </Button>
              )}
              {terminal && <p className="text-label text-outline">This ticket is {f.status}. No further status changes.</p>}
            </div>
            {f.statusHistory && (
              <ol className="space-y-1 text-xs text-outline pt-2 border-t border-line">
                {f.statusHistory.map((h, i) => (
                  <li key={i}>
                    {formatDateTime(h.at)} · {humanize(h.status)} ({h.byRole}){h.note && ` · ${h.note}`}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      {dialog && (
        <Modal title={dialog.kind === 'resolve' ? `Resolve ${f.ticketNo}` : `Dismiss ${f.ticketNo}`} onClose={() => setDialog(null)}>
          <label className="block space-y-1 text-label text-ink-soft">
            {dialog.kind === 'resolve' ? 'Resolution summary (required)' : 'Reason (required): spam, duplicate or out of scope'}
            <TextArea rows={3} maxLength={500} value={dialog.text} onChange={e => setDialog({ ...dialog, text: e.target.value })} />
          </label>
          <p className="text-xs text-outline">This change is recorded in the audit log.</p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setDialog(null)}>Back</Button>
            <Button
              variant={dialog.kind === 'resolve' ? 'primary' : 'danger'}
              disabled={busy || !dialog.text.trim()}
              onClick={() =>
                update(
                  dialog.kind === 'resolve'
                    ? { status: 'resolved', resolutionSummary: dialog.text.trim() }
                    : { status: 'dismissed', reason: dialog.text.trim() },
                  () => setDialog(null),
                )
              }
            >
              {dialog.kind === 'resolve' ? 'Resolve' : 'Dismiss'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
