import { AdminRealtimeMessage } from './admin-realtime';

export interface AdminAlert {
  text: string;
  orderId: string;
}

/** The pop-up text for an event, or null for events that only need the pages to reload. */
export function alertFor(message: AdminRealtimeMessage): AdminAlert | null {
  if (!('orderId' in message)) return null;
  const order = 'orderNo' in message && message.orderNo ? `order ${message.orderNo}` : 'an order';
  const { orderId } = message;
  switch (message.type) {
    case 'order:new':
      return { orderId, text: `New: ${order}` };
    case 'order:cancelled':
      return { orderId, text: `Cancelled: ${order}` };
    case 'payment:collected':
      return { orderId, text: `Cash collected for ${order}` };
    case 'payment:corrected':
      return { orderId, text: `Payment corrected for ${order}` };
    default:
      return null;
  }
}
