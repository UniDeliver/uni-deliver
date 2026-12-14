'use client';

import React from 'react';
import { OrderStatus, PaymentStatus } from '@unideliver/shared';
import { humanize } from '../lib/format';

/** Small building blocks for the SHA-2 admin pages, in the shell's slate/orange style. */

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-800">
      <div>
        <h2 className="text-2xl font-extrabold text-white tracking-tight">{title}</h2>
        {subtitle && <p className="text-sm text-slate-400 mt-1">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, action, children, className = '' }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`p-5 rounded-2xl bg-slate-900/50 border border-slate-800 space-y-4 ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3">
          {title && <h3 className="text-sm font-bold text-white">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint, tone = 'default' }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'default' | 'warn' | 'good' }) {
  const hintTone = tone === 'warn' ? 'text-amber-400' : tone === 'good' ? 'text-emerald-400' : 'text-slate-500';
  return (
    <div className="p-5 rounded-2xl bg-slate-900/50 border border-slate-800 space-y-2">
      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{label}</div>
      <div className="text-2xl font-extrabold text-white tracking-tight tabular-nums">{value}</div>
      {hint && <div className={`text-xs ${hintTone}`}>{hint}</div>}
    </div>
  );
}

export function KpiSkeleton() {
  return <div className="h-[110px] rounded-2xl bg-slate-900/50 border border-slate-800 animate-pulse" />;
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-9 rounded-lg bg-slate-800/50 animate-pulse" />
      ))}
    </div>
  );
}

export function SampleDataBanner({ owner }: { owner: string }) {
  return (
    <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold">
      Sample data. This page shows fixtures until {owner} is live; nothing here is a real order.
    </div>
  );
}

export function ErrorState({ error, onRetry, what }: { error: Error; onRetry: () => void; what: string }) {
  return (
    <div role="alert" className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-center justify-between gap-4">
      <span>
        Couldn&apos;t load {what}. <span className="text-red-400/80">{error.message}</span>
      </span>
      <Button variant="secondary" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

export function StaleNotice() {
  return <span className="text-[11px] font-semibold text-amber-400">Showing last loaded data (stale)</span>;
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="py-10 text-center text-sm text-slate-500">{children}</div>;
}

type Tone = 'slate' | 'orange' | 'blue' | 'green' | 'red' | 'amber' | 'violet';
const TONES: Record<Tone, string> = {
  slate: 'bg-slate-500/10 text-slate-300 border-slate-500/30',
  orange: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
  blue: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
  green: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  red: 'bg-red-500/10 text-red-400 border-red-500/30',
  amber: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  violet: 'bg-violet-500/10 text-violet-300 border-violet-500/30',
};

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border whitespace-nowrap ${TONES[tone]}`}>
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
  primary: 'bg-orange-600 hover:bg-orange-500 text-white border-orange-500',
  secondary: 'bg-slate-800/80 hover:bg-slate-800 text-slate-200 border-slate-700',
  danger: 'bg-red-500/10 hover:bg-red-500/20 text-red-300 border-red-500/30',
  ghost: 'bg-transparent hover:bg-slate-800/60 text-slate-300 border-transparent',
};

export function Button({ variant = 'secondary', className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type="button"
      {...props}
      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${BUTTONS[variant]} ${className}`}
    />
  );
}

const fieldClass =
  'bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-orange-500';

export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-400">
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
    <div className="flex items-center justify-between text-xs text-slate-400 pt-2">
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

export function Table({ head, children }: { head: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
            {head.map((h, i) => (
              <th key={i} className="py-2 pr-4 font-bold whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/60">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <td className={`py-2.5 pr-4 text-slate-300 whitespace-nowrap ${className}`}>{children}</td>;
}

export function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4" onClick={e => e.stopPropagation()}>
        <h3 className="text-sm font-bold text-white">{title}</h3>
        {children}
      </div>
    </div>
  );
}
