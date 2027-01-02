'use client';

import type { ReactNode } from 'react';

export function MenuDialog({
  title,
  children,
  onClose,
  className = 'max-w-lg',
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-primary/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <section
        className={`my-auto w-full rounded-2xl bg-card p-5 shadow-raised sm:p-6 ${className}`}
        onClick={event => event.stopPropagation()}
      >
        <h2 className="mb-4 text-xl font-bold text-primary">{title}</h2>
        {children}
      </section>
    </div>
  );
}
