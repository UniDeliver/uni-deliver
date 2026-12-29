import type {
  PushNotificationDataDto,
  SocketEventName,
} from '@unideliver/shared';

/**
 * KIR-2 Notification transport interfaces & credential-free test doubles.
 * Real Socket.IO and Expo/FCM transports are wired in KIR-4.
 */

export interface RealtimeEmitRecord {
  event: SocketEventName;
  rooms: string[];
  payload: Record<string, unknown>;
}

export interface RealtimeEmitter {
  emit(event: SocketEventName, rooms: readonly string[], payload: Record<string, unknown>): Promise<void>;
}

export interface PushMessage {
  tokens: readonly string[];
  title: string;
  body: string;
  data: PushNotificationDataDto;
}

export interface PushSendResult {
  sent: number;
  invalidTokens: string[];
}

export interface PushTransport {
  send(message: PushMessage): Promise<PushSendResult>;
}

export function createNoopRealtimeEmitter(): RealtimeEmitter {
  return {
    async emit() {
      // Intentionally no-op when realtime transport is disabled or unconfigured.
    },
  };
}

export function createInMemoryRealtimeEmitter(): RealtimeEmitter & { records: RealtimeEmitRecord[] } {
  const records: RealtimeEmitRecord[] = [];
  return {
    records,
    async emit(event, rooms, payload) {
      records.push({ event, rooms: [...rooms], payload: { ...payload } });
    },
  };
}

export function createNoopPushTransport(): PushTransport {
  return {
    async send() {
      return { sent: 0, invalidTokens: [] };
    },
  };
}

export function createInMemoryPushTransport(
  invalidTokenSet: ReadonlySet<string> = new Set(),
): PushTransport & { messages: PushMessage[] } {
  const messages: PushMessage[] = [];
  return {
    messages,
    async send(message) {
      messages.push({ ...message, tokens: [...message.tokens] });
      const invalidTokens = message.tokens.filter(token => invalidTokenSet.has(token));
      return {
        sent: message.tokens.length - invalidTokens.length,
        invalidTokens,
      };
    },
  };
}

export interface NotificationAdapters {
  realtime: RealtimeEmitter;
  push: PushTransport;
}

export function createNotificationAdapters(provider: 'noop' | 'memory' = 'noop'): NotificationAdapters {
  if (provider === 'memory') {
    return {
      realtime: createInMemoryRealtimeEmitter(),
      push: createInMemoryPushTransport(),
    };
  }
  return {
    realtime: createNoopRealtimeEmitter(),
    push: createNoopPushTransport(),
  };
}
