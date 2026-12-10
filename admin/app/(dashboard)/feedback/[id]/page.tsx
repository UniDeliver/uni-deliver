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
            Ticket not found. <Link href="/feedback" className="text-orange-400 hover:underline">Back to the queue</Link>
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
          <Link href="/feedback" className="hover:text-white">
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
          className={`px-4 py-2.5 rounded-xl text-xs border ${notice.tone === 'error' ? 'bg-red-500/10 border-red-500/30 text-red-300' : 'bg-amber-500/10 border-amber-500/30 text-amber-300'}`}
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
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-800/40">
                <div className="text-slate-500 mb-1">
                  {f.customerName ?? 'Customer'} · {formatDateTime(f.createdAt)}
                  {f.rating && <span className="ml-2 text-amber-300">{'★'.repeat(f.rating)}</span>}
                </div>
                <p className="text-slate-200 whitespace-pre-wrap">{f.message}</p>
              </div>
              {f.thread.map((t, i) => (
                <div
                  key={i}
                  className={`p-3 rounded-xl ${t.visibleToCustomer === false ? 'bg-amber-500/5 border border-amber-500/20' : t.byRole === 'admin' ? 'bg-orange-500/5 border border-orange-500/20 ml-8' : 'bg-slate-800/40'}`}
                >
                  <div className="text-slate-500 mb-1">
                    {t.visibleToCustomer === false ? '🔒 Internal note' : t.byRole === 'admin' ? 'Admin → customer' : f.customerName ?? 'Customer'} · {formatDateTime(t.at)}
                  </div>
                  <p className="text-slate-200 whitespace-pre-wrap">{t.message}</p>
                </div>
              ))}
              {f.resolutionSummary && (
                <p className="text-emerald-400">
                  Resolution: <span className="text-slate-300">{f.resolutionSummary}</span>
                </p>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <TextArea
                rows={3}
                placeholder={internal ? 'Internal note (admins only)…' : 'Reply to the customer…'}
                value={reply}
                maxLength={1000}
                onChange={e => setReply(e.target.value)}
                aria-label="Reply"
              />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-slate-400">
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
            <dl className="grid grid-cols-[80px_1fr] gap-y-2 text-xs">
              <dt className="text-slate-500">Customer</dt>
              <dd className="text-slate-300">{f.customerName ?? '–'}</dd>
              <dt className="text-slate-500">Order</dt>
              <dd className="text-slate-300">{f.orderNo ?? '–'}</dd>
              <dt className="text-slate-500">Submitted</dt>
              <dd className="text-slate-300">{formatDateTime(f.createdAt)}</dd>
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
              {terminal && <p className="text-xs text-slate-500">This ticket is {f.status}. No further status changes.</p>}
            </div>
            {f.statusHistory && (
              <ol className="space-y-1 text-[11px] text-slate-500 pt-2 border-t border-slate-800">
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
          <label className="block space-y-1 text-xs text-slate-400">
            {dialog.kind === 'resolve' ? 'Resolution summary (required)' : 'Reason (required): spam, duplicate or out of scope'}
            <TextArea rows={3} maxLength={500} value={dialog.text} onChange={e => setDialog({ ...dialog, text: e.target.value })} />
          </label>
          <p className="text-[11px] text-slate-500">This change is recorded in the audit log.</p>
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
