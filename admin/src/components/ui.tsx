'use client';

import React from 'react';
import { OrderStatus, PaymentStatus } from '@unideliver/shared';
import { formatClock, humanize } from '../lib/format';
import { Icon, IconName } from './icons';

/** Small building blocks for the SHA-2 admin pages, in the Stitch "Campus Hearth" style (tokens in app/globals.css). */

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
      <div>
        <h2 className="text-3xl font-extrabold text-primary tracking-tight">{title}</h2>
        {subtitle && <p className="text-sm text-ink-soft mt-1">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, action, children, className = '' }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`p-6 rounded-2xl bg-card shadow-card space-y-4 ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3">
          {title && <h3 className="text-[17px] leading-snug font-bold text-ink">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint, icon, tone = 'default' }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: IconName; tone?: 'default' | 'warn' | 'good' }) {
  const hintTone = tone === 'warn' ? 'text-warn font-semibold' : tone === 'good' ? 'text-secondary font-semibold' : 'text-outline';
  const chipTone =
    tone === 'warn' ? 'bg-warn-container text-warn' : tone === 'good' ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-container text-brand';
  return (
    <div className="p-5 rounded-2xl bg-card shadow-card flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2 min-h-9">
        <div className="text-[11px] font-semibold text-ink-soft uppercase tracking-wider pt-1">{label}</div>
        {icon && (
          <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${chipTone}`}>
            <Icon name={icon} />
          </span>
        )}
      </div>
      <div className="text-2xl font-extrabold text-primary tracking-tight tabular-nums">{value}</div>
      {hint && <div className={`text-xs ${hintTone}`}>{hint}</div>}
    </div>
  );
}

export function KpiSkeleton() {
  return <div className="h-[132px] rounded-2xl bg-surface-container animate-pulse" />;
}

/** Initials in a circle, for riders and the signed-in admin. */
export function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('');
  return (
    <span aria-hidden="true" className="w-8 h-8 rounded-full bg-brand text-white inline-flex items-center justify-center text-[11px] font-bold shrink-0">
      {initials || '?'}
    </span>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-10 rounded-xl bg-surface-container animate-pulse" />
      ))}
    </div>
  );
}

export function SampleDataBanner({ note }: { note?: string }) {
  return (
    <div className="px-4 py-2.5 rounded-xl bg-warn-container/60 text-warn text-label font-semibold">
      Sample data: nothing here is a real order.{note ? ` ${note}` : ''}
    </div>
  );
}

export function ErrorState({ error, onRetry, what }: { error: Error; onRetry: () => void; what: string }) {
  return (
    <div role="alert" className="px-4 py-3 rounded-xl bg-danger-container text-on-danger-container text-label flex items-center justify-between gap-4">
      <span>
        Couldn&apos;t load {what}. <span className="opacity-80">{error.message}</span>
      </span>
      <Button variant="secondary" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

export function StaleNotice() {
  return <span className="text-xs font-semibold text-warn">Showing last loaded data (stale)</span>;
}

/** For pages that refresh by themselves: how old the data is, and whether the last refresh failed. */
export function LiveNotice({ updatedAt, stale }: { updatedAt: number | null; stale: boolean }) {
  if (updatedAt === null) return null;
  return (
    <span className={`text-xs tabular-nums ${stale ? 'font-semibold text-warn' : 'text-ink-soft'}`}>
      {stale ? `Couldn't refresh. Showing data from ${formatClock(updatedAt)}` : `Updated ${formatClock(updatedAt)} · refreshes automatically`}
    </span>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="py-10 text-center text-sm text-outline">{children}</div>;
}

type Tone = 'slate' | 'orange' | 'blue' | 'green' | 'red' | 'amber' | 'violet';
const TONES: Record<Tone, string> = {
  slate: 'bg-surface-container text-ink-soft',
  orange: 'bg-brand text-white',
  blue: 'bg-surface-high text-ink',
  green: 'bg-secondary-container text-on-secondary-container',
  red: 'bg-danger-container text-on-danger-container',
  amber: 'bg-warn-container text-warn',
  violet: 'bg-mint/60 text-brand',
};

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] leading-none font-bold whitespace-nowrap first-letter:uppercase ${TONES[tone]}`}>
      {children}
    </span>
  );
}

const ORDER_TONES: Record<OrderStatus, Tone> = {
  [OrderStatus.PENDING]: 'amber',
  [OrderStatus.ACCEPTED]: 'blue',
  [OrderStatus.PREPARING]: 'blue',
  [OrderStatus.PICKED_UP]: 'violet',
  [OrderStatus.OUT_FOR_DELIVERY]: 'orange',
  [OrderStatus.DELIVERED]: 'green',
  [OrderStatus.CANCELLED]: 'slate',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={ORDER_TONES[status]}>{humanize(status)}</Badge>;
}

/** Delivery and payment are always separate badges (SHA-1 operations §1.2). */
export function PaymentBadge({ status, cancelled }: { status: PaymentStatus; cancelled?: boolean }) {
  if (cancelled) return <Badge>–</Badge>;
  return status === PaymentStatus.COLLECTED ? <Badge tone="green">COD collected</Badge> : <Badge tone="red">Unpaid</Badge>;
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
const BUTTONS: Record<ButtonVariant, string> = {
  primary: 'bg-brand hover:bg-primary text-white',
  secondary: 'bg-surface-container hover:bg-surface-high text-ink',
  danger: 'bg-danger-container hover:bg-danger hover:text-white text-on-danger-container',
  ghost: 'bg-transparent hover:bg-surface-container text-ink-soft',
};

export function Button({ variant = 'secondary', className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type="button"
      {...props}
      className={`px-4 py-2 rounded-full text-label font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${BUTTONS[variant]} ${className}`}
    />
  );
}

const fieldClass =
  'bg-surface-low border border-line rounded-xl px-3 py-2 text-label text-ink placeholder:text-outline focus:outline-none focus:border-brand focus:bg-card transition-colors';

export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <label className="flex items-center gap-2 text-label text-ink-soft">
      {label}
      <select className={fieldClass} value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${fieldClass} ${props.className ?? ''}`} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${fieldClass} w-full ${props.className ?? ''}`} />;
}

export function Pagination({ page, limit, total, onPage }: { page: number; limit: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const first = total === 0 ? 0 : (page - 1) * limit + 1;
  const last = Math.min(total, page * limit);
  return (
    <div className="flex items-center justify-between text-label text-ink-soft pt-2">
      <span>
        Showing {first}–{last} of {total}
      </span>
      <div className="flex items-center gap-2">
        <Button disabled={page <= 1} onClick={() => onPage(page - 1)}>
          ‹ Prev
        </Button>
        <span className="tabular-nums">
          {page} / {pages}
        </span>
        <Button disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next ›
        </Button>
      </div>
    </div>
  );
}

/** `right` lists the column indexes whose header is right-aligned (money columns). */
export function Table({ head, right = [], children }: { head: React.ReactNode[]; right?: number[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-label">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-ink-soft bg-surface-low">
            {head.map((h, i) => (
              <th key={i} className={`${right.includes(i) ? 'text-right' : ''} py-3 px-3 font-bold whitespace-nowrap first:rounded-l-xl first:pl-4 last:rounded-r-xl last:pr-4`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/60">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <td className={`py-3.5 px-3 first:pl-4 last:pr-4 whitespace-nowrap ${className}`}>{children}</td>;
}

export function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-primary/40 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-card shadow-raised p-6 space-y-4" onClick={e => e.stopPropagation()}>
        <h3 className="text-[17px] font-bold text-ink">{title}</h3>
        {children}
      </div>
    </div>
  );
}

/** Pill filter row (Stitch "Live Orders" tabs). */
export function FilterPills({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`px-4 py-2 rounded-full text-label font-semibold transition-colors cursor-pointer ${
            o.value === value ? 'bg-brand text-white' : 'bg-card shadow-card text-ink-soft hover:bg-surface-container hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
