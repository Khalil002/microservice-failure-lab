import express from 'express';
import mongoose from 'mongoose';
import { createDatabase, DatabaseError } from './database.js';
import { faultInjection } from './faults.js';
import { collectSteps } from './steps.js';

export function createServiceApp({ name, routes, faults = false, faultOptions, dbOptions }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  const fault = faults ? faultInjection(faultOptions) : null;
  if (fault) app.use(fault.router);

  const db = createDatabase({ isStuck: () => fault?.mode() === 'db', ...dbOptions });

  app.get('/health', (_req, res) => {
    res.json({ service: name, ...db.health() });
  });

  app.use(collectSteps);
  routes(app, db);

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((err, _req, res, _next) => {
    const { status, message } = describeError(err);
    if (status === 500) console.error(`[${name}]`, err);
    // Tells the lab how far the request got.
    const stoppedAt = err instanceof DatabaseError
      ? (err.outcome === 'blocked' ? 'database-breaker' : 'database')
      : undefined;
    res.status(status).json({ error: message, stoppedAt });
  });

  return app;
}

function describeError(err) {
  if (err.name === 'ValidationError' || err.name === 'CastError') return { status: 400, message: err.message };
  if (err.code === 11000) return { status: 409, message: 'That ID number is already in use' };
  if (err instanceof DatabaseError || (err.status >= 400 && err.status < 500)) return { status: err.status, message: err.message };
  return { status: 500, message: 'Internal error' };
}

/** Mongoose reconnects by itself, but only after a first successful connection. */
async function connectWithRetry(uri, delayMs = 2000) {
  for (;;) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 1500, heartbeatFrequencyMS: 2000 });
      console.log('connected to database');
      return;
    } catch (err) {
      console.error(`database connection failed, retrying: ${err.message}`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

export function startService({ name, routes }) {
  const { PORT = '8000', MONGODB_URI, FAULT_INJECTION } = process.env;
  if (!MONGODB_URI) throw new Error('MONGODB_URI is required');

  const app = createServiceApp({ name, routes, faults: FAULT_INJECTION === 'true' });
  const server = app.listen(Number(PORT), () => console.log(`${name} listening on ${PORT}`));
  connectWithRetry(MONGODB_URI);

  process.on('SIGTERM', () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
