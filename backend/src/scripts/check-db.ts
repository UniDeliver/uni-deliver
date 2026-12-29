import mongoose from 'mongoose';
import { env } from '../config/env';

async function checkDatabase(): Promise<void> {
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    const database = mongoose.connection.db;
    if (!database) {
      throw new Error('MongoDB connection did not expose a database handle.');
    }

    await database.admin().command({ ping: 1 });
    const topology = await database.admin().command({ hello: 1 });
    console.log('[Database] Ping succeeded.');
    if (typeof topology.setName === 'string') {
      console.log(`[Database] Transactions supported (replica set: ${topology.setName}).`);
    } else if (topology.msg === 'isdbgrid') {
      console.log('[Database] Transactions supported (mongos).');
    } else {
      console.log('[Database] Standalone topology; assignment transactions are unsupported.');
    }
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    console.error(`[Database] Check failed (${errorName}); the connection URI was not logged.`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

void checkDatabase();
