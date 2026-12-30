import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Text, View } from 'react-native';
import { Role } from '@unideliver/shared';
import { API_SOCKET_URL, getAuthToken } from '@/api/client';
import { useAuth } from '@/features/auth';
import { bindRiderRealtimeEvents } from './rider-realtime.events';

type RefreshListener = () => void;

interface RiderRealtimeContextValue {
  subscribe: (listener: RefreshListener) => () => void;
}

const RiderRealtimeContext = createContext<RiderRealtimeContextValue | null>(null);

export function RiderRealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const listeners = useRef(new Set<RefreshListener>());
  const [connectionIssue, setConnectionIssue] = useState(false);

  const subscribe = useCallback((listener: RefreshListener) => {
    listeners.current.add(listener);
    return () => listeners.current.delete(listener);
  }, []);

  const refreshSubscribers = useCallback(() => {
    listeners.current.forEach(listener => listener());
  }, []);
  const contextValue = useMemo(() => ({ subscribe }), [subscribe]);

  useEffect(() => {
    if (user?.role !== Role.RIDER) return;

    let cancelled = false;
    let socket: Socket | null = null;
    let unbindEvents: (() => void) | null = null;

    const connect = async () => {
      try {
        const token = await getAuthToken();
        if (cancelled) return;
        if (!token) {
          setConnectionIssue(true);
          return;
        }

        socket = io(API_SOCKET_URL, {
          autoConnect: false,
          auth: { token },
          reconnection: true,
        });
        unbindEvents = bindRiderRealtimeEvents(socket, {
          refresh: refreshSubscribers,
          connected: () => {
            setConnectionIssue(false);
          },
          disconnected: () => {
            setConnectionIssue(true);
          },
        });
        socket.connect();
      } catch {
        if (!cancelled) {
          setConnectionIssue(true);
        }
      }
    };

    void connect();

    return () => {
      cancelled = true;
      unbindEvents?.();
      socket?.disconnect();
    };
  }, [refreshSubscribers, user?.id, user?.role]);

  return (
    <RiderRealtimeContext.Provider value={contextValue}>
      {connectionIssue ? (
        <View
          accessibilityLiveRegion="polite"
          style={{ backgroundColor: '#FFF3D6', paddingHorizontal: 16, paddingVertical: 8 }}
        >
          <Text style={{ color: '#765400', fontSize: 12, textAlign: 'center' }}>
            Live updates are unavailable. Pull to refresh for the latest orders.
          </Text>
        </View>
      ) : null}
      {children}
    </RiderRealtimeContext.Provider>
  );
}

export function useRiderRealtimeRefresh(refresh: () => void): void {
  const context = useContext(RiderRealtimeContext);
  if (!context) throw new Error('useRiderRealtimeRefresh must be used within RiderRealtimeProvider');
  const { subscribe } = context;

  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(
    () => subscribe(() => refreshRef.current()),
    [subscribe],
  );
}
