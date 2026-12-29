import type { Server as SocketServer } from 'socket.io';
import { OrderStatus } from '@unideliver/shared';

let realtimeServer: SocketServer | null = null;

export function setRealtimeServer(server: SocketServer | null): void {
  realtimeServer = server;
}

export interface OrderUpdatedRealtimePayload {
  orderId: string;
  status: OrderStatus;
  riderId: string | null;
}

export interface OrderTakenRealtimePayload {
  orderId: string;
}

export function emitOrderUpdated(
  payload: OrderUpdatedRealtimePayload,
  riderIds: readonly string[] = [],
  customerId?: string,
): void {
  if (!realtimeServer) return;

  realtimeServer.to('admins').emit('order:updated', payload);
  realtimeServer.to('riders').emit('order:updated', payload);
  for (const riderId of riderIds) {
    if (riderId) realtimeServer.to(`user:${riderId}`).emit('order:updated', payload);
  }
  if (customerId) {
    realtimeServer.to(`user:${customerId}`).emit('order:updated', payload);
  }
}

export function emitOrderTaken(payload: OrderTakenRealtimePayload): void {
  if (!realtimeServer) return;
  realtimeServer.to('riders').emit('order:taken', payload);
  realtimeServer.to('admins').emit('order:taken', payload);
}
