import assert from 'node:assert/strict';
import test from 'node:test';
import { AdminRealtimeMessage, AdminRealtimeSocket, bindAdminRealtimeEvents } from './admin-realtime';

type Listener = (payload?: unknown) => void;

class FakeSocket implements AdminRealtimeSocket {
  readonly listeners = new Map<string, Set<Listener>>();

  on(event: string, listener: Listener): this {
    const listeners = this.listeners.get(event) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(event, listeners);
    return this;
  }

  off(event: string, listener: Listener): this {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  emit(event: string, payload?: unknown): void {
    this.listeners.get(event)?.forEach(listener => listener(payload));
  }

  listenerCount(): number {
    return [...this.listeners.values()].reduce((count, listeners) => count + listeners.size, 0);
  }
}

test('binds only safe order identifiers and reports connect recovery', () => {
  const socket = new FakeSocket();
  const messages: AdminRealtimeMessage[] = [];
  bindAdminRealtimeEvents(socket, message => messages.push(message));

  socket.emit('order:updated', { orderId: 'order-1', customer: { phone: 'private' } });
  socket.emit('order:taken', { orderId: 'order-2' });
  socket.emit('order:updated', { orderId: '' });
  socket.emit('connect');
  socket.emit('disconnect');
  socket.emit('connect');

  assert.deepEqual(messages, [
    { type: 'order:updated', orderId: 'order-1' },
    { type: 'order:taken', orderId: 'order-2' },
    { type: 'connected', reconnected: false },
    { type: 'disconnected' },
    { type: 'connected', reconnected: true },
  ]);
});

test('payment events carry only the order and its number', () => {
  const socket = new FakeSocket();
  const messages: AdminRealtimeMessage[] = [];
  bindAdminRealtimeEvents(socket, message => messages.push(message));

  socket.emit('payment:collected', { orderId: 'order-1', orderNo: 'UD-1', amountCollected: 75000 });
  socket.emit('payment:corrected', { orderId: 'order-1' });
  socket.emit('payment:corrected', { orderNo: 'UD-1' });

  assert.deepEqual(messages, [
    { type: 'payment:collected', orderId: 'order-1', orderNo: 'UD-1' },
    { type: 'payment:corrected', orderId: 'order-1', orderNo: null },
  ]);
});

test('removes all event listeners when disposed', () => {
  const socket = new FakeSocket();
  const messages: AdminRealtimeMessage[] = [];
  const cleanup = bindAdminRealtimeEvents(socket, message => messages.push(message));

  assert.equal(socket.listenerCount(), 9);
  cleanup();
  socket.emit('order:updated', { orderId: 'order-1' });
  socket.emit('connect');

  assert.equal(socket.listenerCount(), 0);
  assert.deepEqual(messages, []);
});
