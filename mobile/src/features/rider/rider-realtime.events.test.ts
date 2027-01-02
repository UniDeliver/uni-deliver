import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bindRiderRealtimeEvents,
  createRiderRefreshCoordinator,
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

function delay(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return;
    await delay(2);
  }
  assert.fail('Timed out waiting for the expected refresh');
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test('coalesces duplicate order events and refreshes after reconnect', async () => {
  const socket = new FakeSocket();
  let refreshes = 0;
  let connected = 0;
  let disconnected = 0;

  const cleanup = bindRiderRealtimeEvents(socket, {
    refresh: () => { refreshes += 1; },
    connected: () => { connected += 1; },
    disconnected: () => { disconnected += 1; },
  }, 10);

  socket.emit('order:updated', { orderId: 'order-1', status: 'pending' });
  socket.emit('order:taken', { orderId: 'order-2' });
  socket.emit('order:updated', { orderId: 'order-3', status: 'pending' });
  await delay(20);
  assert.equal(refreshes, 1);

  socket.emit('connect');
  socket.emit('order:taken', { orderId: 'order-4' });
  assert.equal(connected, 1);
  await delay(20);

  socket.emit('disconnect');
  socket.emit('connect_error', new Error('connection failed'));
  socket.emit('connect');
  await delay(20);

  assert.equal(refreshes, 3);
  assert.equal(connected, 2);
  assert.equal(disconnected, 2);
  cleanup();
});

test('removes socket listeners and cancels queued refreshes when disposed', async () => {
  const socket = new FakeSocket();
  let refreshes = 0;
  const cleanup = bindRiderRealtimeEvents(socket, {
    refresh: () => { refreshes += 1; },
    connected: () => {},
    disconnected: () => {},
  }, 10);

  assert.equal(socket.listenerCount(), 5);
  socket.emit('order:updated');
  cleanup();
  await delay(20);
  socket.emit('connect');

  assert.equal(socket.listenerCount(), 0);
  assert.equal(refreshes, 0);
});

test('coalesces multiple refresh requests arriving close together', async () => {
  let loads = 0;
  const applied: string[] = [];
  const coordinator = createRiderRefreshCoordinator({
    load: async () => {
      loads += 1;
      return 'latest';
    },
    onData: data => applied.push(data),
    onError: error => assert.fail(`Unexpected refresh error: ${String(error)}`),
    debounceMs: 10,
  });

  await Promise.all([
    coordinator.request(),
    coordinator.request(),
    coordinator.request(),
  ]);

  assert.equal(loads, 1);
  assert.deepEqual(applied, ['latest']);
  coordinator.dispose();
});

test('ignores a slow response when a newer refresh was requested', async () => {
  const first = deferred<string>();
  const second = deferred<string>();
  const applied: string[] = [];
  let loads = 0;
  const coordinator = createRiderRefreshCoordinator({
    load: () => {
      loads += 1;
      return loads === 1 ? first.promise : second.promise;
    },
    onData: data => applied.push(data),
    onError: error => assert.fail(`Unexpected refresh error: ${String(error)}`),
    debounceMs: 5,
  });

  const firstRequest = coordinator.request();
  await waitFor(() => loads === 1);
  const secondRequest = coordinator.request();
  first.resolve('stale');
  await waitFor(() => loads === 2);
  second.resolve('current');
  await Promise.all([firstRequest, secondRequest]);

  assert.deepEqual(applied, ['current']);
  coordinator.dispose();
});

test('reports API failures and permits a later retry', async () => {
  const failures: string[] = [];
  const applied: string[] = [];
  let loads = 0;
  const coordinator = createRiderRefreshCoordinator({
    load: async () => {
      loads += 1;
      if (loads === 1) throw new Error('offline');
      return 'recovered';
    },
    onData: data => applied.push(data),
    onError: error => failures.push(error instanceof Error ? error.message : String(error)),
    debounceMs: 5,
  });

  await coordinator.request();
  assert.deepEqual(failures, ['offline']);
  await coordinator.request();

  assert.equal(loads, 2);
  assert.deepEqual(applied, ['recovered']);
  coordinator.dispose();
});

test('cancel clears a scheduled refresh without calling the API', async () => {
  let loads = 0;
  const coordinator = createRiderRefreshCoordinator({
    load: async () => {
      loads += 1;
      return null;
    },
    onData: () => {},
    onError: error => assert.fail(`Unexpected refresh error: ${String(error)}`),
    debounceMs: 10,
  });

  const request = coordinator.request();
  coordinator.cancel();
  await request;
  await delay(20);

  assert.equal(loads, 0);
  coordinator.dispose();
});
