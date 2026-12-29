import http from 'http';
import app from './app';
import { env } from './config/env';
import { connectDatabase } from './config/db';
import { OrderModel } from './models/order.model';
import { createRealtimeServer } from './realtime/socket.server';
import { setRealtimeServer } from './realtime/realtime.events';

async function bootstrap() {
  try {
    // Connect to database
    await connectDatabase();
    await OrderModel.init();

    const server = http.createServer(app);
    const io = createRealtimeServer(server);
    setRealtimeServer(io);

    server.listen(env.PORT, () => {
      console.log(`[Server] UniDeliver API running on port ${env.PORT} in ${env.NODE_ENV} mode`);
      console.log(`[Server] Health check: http://localhost:${env.PORT}/health`);
    });

    const shutdown = async () => {
      console.log('[Server] Shutting down gracefully...');
      void io.close(() => {
        server.close(() => {
        console.log('[Server] HTTP server closed');
        process.exit(0);
        });
      });
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (error) {
    console.error('[Server] Failed to start server:', error);
    process.exit(1);
  }
}

bootstrap();
