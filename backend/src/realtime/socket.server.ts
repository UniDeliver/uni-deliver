import http from 'node:http';
import { Server as SocketServer, Socket } from 'socket.io';
import { AccountStatus, Role } from '@unideliver/shared';
import { env } from '../config/env';
import { authenticateSocketToken } from '../middleware/authenticate';
import { IUser } from '../models/user.model';

export interface RealtimeSocketData {
  user: IUser;
}

export function realtimeRoomNames(user: IUser): string[] {
  const rooms = [`user:${String(user._id)}`];
  if (user.status === AccountStatus.SUSPENDED) return rooms;
  if (user.role === Role.RIDER) rooms.push('riders');
  if (user.role === Role.ADMIN) rooms.push('admins');
  return rooms;
}

function handshakeToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) return authToken.trim();

  const authorization = socket.handshake.headers.authorization;
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
    return authorization.slice('Bearer '.length).trim() || null;
  }
  return null;
}

export function createRealtimeServer(httpServer: http.Server): SocketServer {
  const allowedOrigins = env.CORS_ORIGINS.split(',').map(origin => origin.trim());
  const io = new SocketServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        callback(null, !origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*'));
      },
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = handshakeToken(socket);
      if (!token) {
        next(new Error('AUTHENTICATION_REQUIRED'));
        return;
      }

      const user = await authenticateSocketToken(token);
      if (!user) {
        next(new Error('AUTHENTICATION_REQUIRED'));
        return;
      }
      if (user.status === AccountStatus.SUSPENDED) {
        next(new Error('ACCOUNT_SUSPENDED'));
        return;
      }

      socket.data.user = user;
      next();
    } catch {
      next(new Error('AUTHENTICATION_REQUIRED'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user as IUser | undefined;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    for (const room of realtimeRoomNames(user)) {
      void socket.join(room);
    }
  });

  return io;
}
