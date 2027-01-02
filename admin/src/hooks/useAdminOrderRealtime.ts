'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useAdminRealtime } from '../context/AdminRealtimeContext';
import { AdminRealtimeMessage } from '../realtime/admin-realtime';

export interface AdminOrderRefreshTargets {
  orderId?: string | null;
  reloadOrders?: () => void;
  reloadOrder?: () => void;
  reloadRiders?: () => void;
  reloadSummary?: () => void;
  reloadPayments?: () => void;
}

export function refreshAdminOrderQueries(
  message: AdminRealtimeMessage,
  targets: AdminOrderRefreshTargets,
): void {
  if (message.type === 'connected') {
    if (!message.reconnected) return;
    targets.reloadOrders?.();
    targets.reloadOrder?.();
    targets.reloadRiders?.();
    targets.reloadSummary?.();
    targets.reloadPayments?.();
    return;
  }

  if (message.type === 'disconnected') return;

  targets.reloadOrders?.();
  targets.reloadRiders?.();
  targets.reloadSummary?.();
  targets.reloadPayments?.();
  if (targets.orderId === message.orderId) targets.reloadOrder?.();
}

export function useAdminOrderRealtime(targets: AdminOrderRefreshTargets): void {
  const { subscribe } = useAdminRealtime();
  const targetsRef = useRef(targets);

  useLayoutEffect(() => {
    targetsRef.current = targets;
  }, [targets]);

  useEffect(
    () => subscribe(message => refreshAdminOrderQueries(message, targetsRef.current)),
    [subscribe],
  );
}
