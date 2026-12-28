import { CircuitBreaker, CircuitOpenError } from '@lab/breaker';
import mongoose from 'mongoose';
import { AuditLog } from './models.js';
import { recordStep } from './steps.js';

export class DatabaseError extends Error {
  name = 'DatabaseError';
  status = 503;

  /** outcome: timeout, failed or blocked */
  constructor(message, outcome) {
    super(message);
    this.outcome = outcome;
  }
}

export const isConnected = () => mongoose.connection.readyState === mongoose.ConnectionStates.connected;

const isConnectionError = (err) =>
  err instanceof mongoose.mongo.MongoNetworkError ||
  err instanceof mongoose.mongo.MongoServerSelectionError ||
  err instanceof mongoose.Error.MongooseServerSelectionError;

/**
 * Every database call goes through run(), which adds a timeout and a circuit breaker.
 * The timeout is short enough that a service can make two calls and still answer
 * before the gateway gives up on it, so a stuck database never looks like a dead service.
 */
export function createDatabase({ connected = isConnected, timeoutMs = 800, isStuck = () => false, breaker: breakerOptions } = {}) {
  const breaker = new CircuitBreaker({ ...breakerOptions, isFailure: (err) => err instanceof DatabaseError });

  async function attempt(query) {
    if (!connected()) throw new DatabaseError('Database is unavailable', 'failed');
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new DatabaseError('Database did not answer in time', 'timeout')), timeoutMs);
    });
    try {
      return await Promise.race([isStuck() ? new Promise(() => {}) : query(), timeout]);
    } catch (err) {
      throw isConnectionError(err) ? new DatabaseError('Database connection failed', 'failed') : err;
    } finally {
      clearTimeout(timer);
    }
  }

  /** The label describes the step to people following a request in the lab. */
  async function run(label, query) {
    const started = performance.now();
    try {
      const result = await breaker.run(() => attempt(query));
      recordStep(label, started, 'ok');
      return result;
    } catch (err) {
      const error = err instanceof CircuitOpenError
        ? new DatabaseError('Database calls are paused after repeated failures', 'blocked')
        : err;
      recordStep(label, started, error instanceof DatabaseError ? error.outcome : 'rejected');
      throw error;
    }
  }

  /**
   * The person has already been changed when this runs, so a failed audit write
   * must not turn the response into an error. The entry is lost in that case;
   * an outbox is the planned fix.
   */
  async function audit(action, { idNumber, sample }) {
    try {
      await run('Write audit entry', () => AuditLog.create({ action, idNumber, sample }));
    } catch (err) {
      console.error(`audit entry lost: ${action} (${err.message})`);
    }
  }

  const health = () => ({ db: connected() ? 'connected' : 'disconnected', breaker: breaker.snapshot() });

  return { run, audit, health };
}
