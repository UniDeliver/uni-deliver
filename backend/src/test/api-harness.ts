import { AddressInfo } from 'node:net';
import { createServer, Server } from 'node:http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { AccountStatus, Role } from '@unideliver/shared';
import app from '../app';
import { env } from '../config/env';
import { IUser, UserModel } from '../models/user.model';

/** Starts the real app on a free port with its own database, for API tests. */
export class ApiHarness {
  private server?: Server;
  private baseUrl = '';
  private userSeq = 0;

  /** `name` keeps the databases apart: node --test runs API test files in parallel. */
  async start(name: string): Promise<void> {
    await mongoose.connect(env.MONGODB_URI, { dbName: `unideliver_test_${name}_${process.pid}` });
    await Promise.all(mongoose.modelNames().map(m => mongoose.model(m).init()));
    const server = createServer(app);
    this.server = server;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    this.baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  }

  async stop(): Promise<void> {
    if (this.server?.listening) await new Promise<void>(r => this.server!.close(() => r()));
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  async clear(): Promise<void> {
    await Promise.all(mongoose.modelNames().map(m => mongoose.model(m).deleteMany({})));
  }

  user(role: Role, name: string, status = AccountStatus.ACTIVE): Promise<IUser> {
    this.userSeq += 1;
    return UserModel.create({
      name,
      phone: `+9477${String(this.userSeq).padStart(7, '0')}`,
      role,
      status,
      dropOffPoint: 'applied-sciences',
      addresses: [],
    });
  }

  /** Calls the API as `user`, or without a token when it is null. */
  async call(
    user: IUser | null,
    method: string,
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<{ status: number; headers: Headers; body: any }> {
    const headers: Record<string, string> = { 'content-type': 'application/json', ...extraHeaders };
    if (user && !headers.authorization && !headers.Authorization) {
      const token = jwt.sign({ sub: String(user._id) }, env.JWT_SECRET, { issuer: 'unideliver-api', expiresIn: '5m' });
      headers.authorization = `Bearer ${token}`;
    }
    const res = await fetch(`${this.baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const isJson = res.headers.get('content-type')?.includes('application/json');
    return { status: res.status, headers: res.headers, body: isJson ? await res.json() : await res.text() };
  }
}
