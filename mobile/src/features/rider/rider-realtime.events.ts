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

export function bindRiderRealtimeEvents(
  socket: RiderRealtimeSocket,
  handlers: RiderRealtimeHandlers,
): () => void {
  const refresh: SocketListener = () => handlers.refresh();
  const connected: SocketListener = () => {
    handlers.connected();
    handlers.refresh();
  };
  const disconnected: SocketListener = () => handlers.disconnected();

  socket.on('order:updated', refresh);
  socket.on('order:taken', refresh);
  socket.on('connect', connected);
  socket.on('disconnect', disconnected);
  socket.on('connect_error', disconnected);

  return () => {
    socket.off('order:updated', refresh);
    socket.off('order:taken', refresh);
    socket.off('connect', connected);
    socket.off('disconnect', disconnected);
    socket.off('connect_error', disconnected);
  };
}
