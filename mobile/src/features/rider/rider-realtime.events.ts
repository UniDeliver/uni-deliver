type SocketListener = (payload?: unknown) => void;

export interface RiderRealtimeSocket {
  on(event: string, listener: SocketListener): unknown;
  off(event: string, listener: SocketListener): unknown;
}

export interface RiderRealtimeHandlers {
  refresh: () => void;
  connected: () => void;
  disconnected: () => void;
}

interface RefreshCoordinatorOptions<T> {
  load: () => Promise<T>;
  onData: (data: T) => void;
  onError: (error: unknown) => void;
  debounceMs?: number;
}

export function createRiderRefreshCoordinator<T>({
  load,
  onData,
  onError,
  debounceMs = 40,
}: RefreshCoordinatorOptions<T>) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let requestVersion = 0;
  let pending = false;
  let inFlight = false;
  let disposed = false;
  const waiters: (() => void)[] = [];

  const resolveWaiters = () => {
    waiters.splice(0).forEach(resolve => resolve());
  };

  const schedule = (delay = debounceMs) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, delay);
  };

  const run = async () => {
    if (disposed || inFlight || !pending) return;

    pending = false;
    inFlight = true;
    const version = requestVersion;

    try {
      const data = await load();
      if (!disposed && version === requestVersion) onData(data);
    } catch (error) {
      if (!disposed && version === requestVersion) onError(error);
    } finally {
      inFlight = false;
      if (disposed) {
        resolveWaiters();
      } else if (pending) {
        if (!timer) schedule(0);
      } else {
        resolveWaiters();
      }
    }
  };

  return {
    request(): Promise<void> {
      if (disposed) return Promise.resolve();

      requestVersion += 1;
      pending = true;
      const result = new Promise<void>(resolve => waiters.push(resolve));
      schedule();
      return result;
    },
    cancel() {
      if (disposed) return;
      requestVersion += 1;
      pending = false;
      if (timer) clearTimeout(timer);
      timer = null;
      resolveWaiters();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      requestVersion += 1;
      pending = false;
      if (timer) clearTimeout(timer);
      timer = null;
      resolveWaiters();
    },
  };
}

export function bindRiderRealtimeEvents(
  socket: RiderRealtimeSocket,
  handlers: RiderRealtimeHandlers,
  refreshDebounceMs = 40,
): () => void {
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleRefresh: SocketListener = () => {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      handlers.refresh();
    }, refreshDebounceMs);
  };
  const connected: SocketListener = () => {
    handlers.connected();
    scheduleRefresh();
  };
  const disconnected: SocketListener = () => handlers.disconnected();

  socket.on('order:updated', scheduleRefresh);
  socket.on('order:taken', scheduleRefresh);
  socket.on('connect', connected);
  socket.on('disconnect', disconnected);
  socket.on('connect_error', disconnected);

  return () => {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = null;
    socket.off('order:updated', scheduleRefresh);
    socket.off('order:taken', scheduleRefresh);
    socket.off('connect', connected);
    socket.off('disconnect', disconnected);
    socket.off('connect_error', disconnected);
  };
}
