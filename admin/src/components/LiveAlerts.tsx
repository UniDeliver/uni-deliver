'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminRealtime } from '../context/AdminRealtimeContext';
import { AdminAlert, alertFor } from '../realtime/admin-alerts';

const SHOW_MS = 10_000;
const MAX_ALERTS = 3;

/** Short pop-up messages for events the admin should notice. The pages reload their own data. */
export function LiveAlerts() {
  const { subscribe } = useAdminRealtime();
  const [alerts, setAlerts] = useState<(AdminAlert & { id: number })[]>([]);

  useEffect(() => {
    let nextId = 0;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const unsubscribe = subscribe(message => {
      const alert = alertFor(message);
      if (!alert) return;
      const id = nextId++;
      setAlerts(current => [...current, { ...alert, id }].slice(-MAX_ALERTS));
      const timer = setTimeout(() => {
        timers.delete(timer);
        setAlerts(current => current.filter(a => a.id !== id));
      }, SHOW_MS);
      timers.add(timer);
    });
    return () => {
      unsubscribe();
      timers.forEach(clearTimeout);
    };
  }, [subscribe]);

  return (
    <div role="status" className="pointer-events-none fixed bottom-4 right-4 z-40 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      {alerts.map(a => (
        <div key={a.id} className="pointer-events-auto flex items-center gap-3 rounded-xl bg-primary px-4 py-3 text-label text-white shadow-card">
          <span className="min-w-0 flex-1 break-words">{a.text}</span>
          <Link href={`/orders/${a.orderId}`} className="font-semibold underline">
            Open
          </Link>
          <button type="button" aria-label="Dismiss" className="cursor-pointer" onClick={() => setAlerts(current => current.filter(x => x.id !== a.id))}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
