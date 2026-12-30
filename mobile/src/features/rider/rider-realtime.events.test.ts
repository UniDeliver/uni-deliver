import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bindRiderRealtimeEvents,
  RiderRealtimeSocket,
} from './rider-realtime.events';

type Listener = (payload?: unknown) => void;

class FakeSocket implements RiderRealtimeSocket {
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

test('refreshes authoritative lists for order events and every successful connection', () => {
  const socket = new FakeSocket();
  let refreshes = 0;
  let connected = 0;
  let disconnected = 0;

  bindRiderRealtimeEvents(socket, {
    refresh: () => { refreshes += 1; },
    connected: () => { connected += 1; },
    disconnected: () => { disconnected += 1; },
  });

  socket.emit('order:updated', { orderId: 'order-1', status: 'pending' });
  socket.emit('order:taken', { orderId: 'order-2' });
  socket.emit('connect');
  socket.emit('disconnect');
  socket.emit('connect_error', new Error('connection failed'));
  socket.emit('connect');

  assert.equal(refreshes, 4);
  assert.equal(connected, 2);
  assert.equal(disconnected, 2);
});

test('removes all socket listeners when disposed', () => {
  const socket = new FakeSocket();
  let refreshes = 0;
  const cleanup = bindRiderRealtimeEvents(socket, {
    refresh: () => { refreshes += 1; },
    connected: () => {},
    disconnected: () => {},
  });

  assert.equal(socket.listenerCount(), 5);
  cleanup();
  socket.emit('order:updated');
  socket.emit('connect');

  assert.equal(socket.listenerCount(), 0);
  assert.equal(refreshes, 0);
});
