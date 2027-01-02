import { SOCKET_EVENTS } from '@unideliver/shared';

/** Events from the KIR-1 notification contract that are also shown as a pop-up. */
const ALERT_EVENTS = [
  SOCKET_EVENTS.ORDER_NEW,
  SOCKET_EVENTS.ORDER_CANCELLED,
  SOCKET_EVENTS.PAYMENT_COLLECTED,
  SOCKET_EVENTS.PAYMENT_CORRECTED,
] as const;
type AlertEvent = (typeof ALERT_EVENTS)[number];

export type AdminRealtimeMessage =
  | { type: 'order:updated'; orderId: string }
  | { type: 'order:taken'; orderId: string }
  | { type: AlertEvent; orderId: string; orderNo: string | null }
  | { type: 'connected'; reconnected: boolean }
  | { type: 'disconnected' };

type SocketListener = (payload?: unknown) => void;

export interface AdminRealtimeSocket {
  on(event: string, listener: SocketListener): unknown;
  off(event: string, listener: SocketListener): unknown;
}

function readOrderId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || !('orderId' in payload)) return null;
  const { orderId } = payload;
  return typeof orderId === 'string' && orderId.trim() ? orderId : null;
}

function readOrderNo(payload: unknown): string | null {
  const orderNo = (payload as { orderNo?: unknown }).orderNo;
  return typeof orderNo === 'string' && orderNo.trim() ? orderNo : null;
}

export function bindAdminRealtimeEvents(
  socket: AdminRealtimeSocket,
  notify: (message: AdminRealtimeMessage) => void,
): () => void {
  let hasConnected = false;
  const onUpdated: SocketListener = payload => {
    const orderId = readOrderId(payload);
    if (orderId) notify({ type: 'order:updated', orderId });
  };
  const onTaken: SocketListener = payload => {
    const orderId = readOrderId(payload);
    if (orderId) notify({ type: 'order:taken', orderId });
  };
  const alertListeners = ALERT_EVENTS.map(type => {
    const listener: SocketListener = payload => {
      const orderId = readOrderId(payload);
      if (orderId) notify({ type, orderId, orderNo: readOrderNo(payload) });
    };
    return [type, listener] as const;
  });
  const onConnect: SocketListener = () => {
    notify({ type: 'connected', reconnected: hasConnected });
    hasConnected = true;
  };
  const onDisconnect: SocketListener = () => notify({ type: 'disconnected' });

  socket.on('order:updated', onUpdated);
  socket.on('order:taken', onTaken);
  alertListeners.forEach(([event, listener]) => socket.on(event, listener));
  socket.on('connect', onConnect);
  socket.on('disconnect', onDisconnect);
  socket.on('connect_error', onDisconnect);

  return () => {
    socket.off('order:updated', onUpdated);
    socket.off('order:taken', onTaken);
    alertListeners.forEach(([event, listener]) => socket.off(event, listener));
    socket.off('connect', onConnect);
    socket.off('disconnect', onDisconnect);
    socket.off('connect_error', onDisconnect);
  };
}
