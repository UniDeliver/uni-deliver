import type { Server as SocketServer } from 'socket.io';
import {
  ADMINS_ROOM,
  OrderStatus,
  PaymentCollectedEventDto,
  PaymentCorrectedEventDto,
  RIDERS_ROOM,
  SOCKET_EVENTS,
  userRoom,
} from '@unideliver/shared';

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

  realtimeServer.to(ADMINS_ROOM).emit(SOCKET_EVENTS.ORDER_UPDATED, payload);
  realtimeServer.to(RIDERS_ROOM).emit(SOCKET_EVENTS.ORDER_UPDATED, payload);
  for (const riderId of riderIds) {
    if (riderId) realtimeServer.to(userRoom(riderId)).emit(SOCKET_EVENTS.ORDER_UPDATED, payload);
  }
  if (customerId) {
    realtimeServer.to(userRoom(customerId)).emit(SOCKET_EVENTS.ORDER_UPDATED, payload);
  }
}

export function emitOrderTaken(payload: OrderTakenRealtimePayload): void {
  if (!realtimeServer) return;
  realtimeServer.to(RIDERS_ROOM).emit(SOCKET_EVENTS.ORDER_TAKEN, payload);
  realtimeServer.to(ADMINS_ROOM).emit(SOCKET_EVENTS.ORDER_TAKEN, payload);
}

export function emitPaymentCollected(
  payload: PaymentCollectedEventDto,
  recipients: { riderId?: string | null; customerId?: string | null },
): void {
  if (!realtimeServer) return;
  realtimeServer.to(ADMINS_ROOM).emit(SOCKET_EVENTS.PAYMENT_COLLECTED, payload);
  if (recipients.riderId) {
    realtimeServer.to(userRoom(recipients.riderId)).emit(SOCKET_EVENTS.PAYMENT_COLLECTED, payload);
  }
  if (recipients.customerId) {
    realtimeServer.to(userRoom(recipients.customerId)).emit(SOCKET_EVENTS.PAYMENT_COLLECTED, payload);
  }
}

export function emitPaymentCorrected(
  payload: PaymentCorrectedEventDto,
  recipients: { riderId?: string | null },
): void {
  if (!realtimeServer) return;
  realtimeServer.to(ADMINS_ROOM).emit(SOCKET_EVENTS.PAYMENT_CORRECTED, payload);
  if (recipients.riderId) {
    realtimeServer.to(userRoom(recipients.riderId)).emit(SOCKET_EVENTS.PAYMENT_CORRECTED, payload);
  }
}
