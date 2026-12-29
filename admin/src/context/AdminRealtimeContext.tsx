'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Role } from '@unideliver/shared';
import { io } from 'socket.io-client';
import { AdminRealtimeMessage, bindAdminRealtimeEvents } from '../realtime/admin-realtime';

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';
type Listener = (message: AdminRealtimeMessage) => void;

interface AdminRealtimeContextValue {
  connectionStatus: ConnectionStatus;
  subscribe: (listener: Listener) => () => void;
}

interface ConnectionState {
  token: string | null;
  status: ConnectionStatus;
}

const AdminRealtimeContext = createContext<AdminRealtimeContextValue | null>(null);
const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';

export function AdminRealtimeProvider({
  token,
  role,
  children,
}: {
  token: string | null;
  role: Role | undefined;
  children: React.ReactNode;
}) {
  const listeners = useRef(new Set<Listener>());
  const [connection, setConnection] = useState<ConnectionState>({ token: null, status: 'disconnected' });
  const connectionStatus =
    connection.token === token
      ? connection.status
      : token && role === Role.ADMIN
        ? 'connecting'
        : 'disconnected';

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => listeners.current.delete(listener);
  }, []);

  const notify = useCallback((message: AdminRealtimeMessage) => {
    listeners.current.forEach(listener => listener(message));
  }, []);

  useEffect(() => {
    if (!token || role !== Role.ADMIN) return;

    const socket = io(SOCKET_URL, {
      autoConnect: false,
      auth: { token },
      reconnection: true,
    });
    const handleMessage = (message: AdminRealtimeMessage) => {
      if (message.type === 'connected') setConnection({ token, status: 'connected' });
      if (message.type === 'disconnected') setConnection({ token, status: 'disconnected' });
      notify(message);
    };
    const unbindEvents = bindAdminRealtimeEvents(socket, handleMessage);
    socket.connect();

    return () => {
      unbindEvents();
      socket.disconnect();
    };
  }, [notify, role, token]);

  return (
    <AdminRealtimeContext.Provider value={{ connectionStatus, subscribe }}>
      {children}
    </AdminRealtimeContext.Provider>
  );
}

export function useAdminRealtime(): AdminRealtimeContextValue {
  const context = useContext(AdminRealtimeContext);
  if (!context) throw new Error('useAdminRealtime must be used within an AdminRealtimeProvider');
  return context;
}
