'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FEEDBACK_KINDS, FEEDBACK_PRIORITIES, FEEDBACK_TOPICS } from '@unideliver/shared';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LiveNotice,
  PageHeader,
  Pagination,
  Select,
  SkeletonRows,
  Table,
  Td,
} from '../../../src/components/ui';
import { LIVE_REFRESH_MS, useAdminQuery } from '../../../src/hooks/useAdminQuery';
import { feedbackApi } from '../../../src/features/feedback/api';
import { PRIORITY_TONE, STATUS_TONE } from '../../../src/features/feedback/tones';
import { formatAge, humanize } from '../../../src/lib/format';


const opts = (values: readonly string[]) => [{ value: '', label: 'All' }, ...values.map(v => ({ value: v, label: humanize(v) }))];
const LIMIT = 20;

/** Feedback & complaints queue (wireframe §6). Live data from GET /admin/feedback. */
export default function FeedbackQueuePage() {
  const router = useRouter();
  const [status, setStatus] = useState('open,in_review');
  const [kind, setKind] = useState('');
  const [topic, setTopic] = useState('');
  const [priority, setPriority] = useState('');
  const [page, setPage] = useState(1);

  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (status) params.set('status', status);
  if (kind) params.set('kind', kind);
  if (topic) params.set('topic', topic);
  if (priority) params.set('priority', priority);

  const queue = useAdminQuery(`feedback:${params}`, token => feedbackApi.list(token, params), { refreshMs: LIVE_REFRESH_MS });
  const reset = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Feedback & complaints" subtitle="Highest priority first, then oldest.">
        <LiveNotice updatedAt={queue.updatedAt} stale={queue.stale} />
      </PageHeader>

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <Select
            label="Status"
            value={status}
            onChange={reset(setStatus)}
            options={[
              { value: 'open,in_review', label: 'Open + In review' },
              { value: '', label: 'All' },
              { value: 'open', label: 'Open' },
              { value: 'in_review', label: 'In review' },
              { value: 'resolved', label: 'Resolved' },
              { value: 'closed,dismissed', label: 'Closed / dismissed' },
            ]}
          />
          <Select label="Kind" value={kind} onChange={reset(setKind)} options={opts(FEEDBACK_KINDS)} />
          <Select label="Topic" value={topic} onChange={reset(setTopic)} options={opts(FEEDBACK_TOPICS)} />
          <Select label="Priority" value={priority} onChange={reset(setPriority)} options={opts(FEEDBACK_PRIORITIES)} />
        </div>

        {queue.error && <ErrorState error={queue.error} onRetry={queue.reload} what="feedback" />}

        {queue.loading && !queue.data ? (
          <SkeletonRows />
        ) : queue.data && queue.data.data.length === 0 ? (
          <EmptyState>No feedback matches these filters</EmptyState>
        ) : queue.data ? (
          <>
            <Table head={['Ticket', 'Priority', 'Kind', 'Topic', 'Customer', 'Order', 'Status', 'Age']}>
              {queue.data.data.map(f => (
                <tr key={f.id} className="hover:bg-surface-low cursor-pointer" onClick={() => router.push(`/feedback/${f.id}`)}>
                  <Td className="font-bold text-ink">{f.ticketNo}</Td>
                  <Td>{f.priority && <Badge tone={PRIORITY_TONE[f.priority]}>{f.priority}</Badge>}</Td>
                  <Td>{f.kind}</Td>
                  <Td>{f.kind === 'feedback' && f.rating ? '★'.repeat(f.rating) + '☆'.repeat(5 - f.rating) : humanize(f.topic)}</Td>
                  <Td>{f.customerName ?? '–'}</Td>
                  <Td>{f.orderNo ?? '–'}</Td>
                  <Td>
                    <Badge tone={STATUS_TONE[f.status]}>{humanize(f.status)}</Badge>
                  </Td>
                  <Td>{formatAge(f.createdAt)}</Td>
                </tr>
              ))}
            </Table>
            <Pagination page={queue.data.meta.page} limit={queue.data.meta.limit} total={queue.data.meta.total} onPage={setPage} />
          </>
        ) : null}
      </Card>
    </div>
  );
}
