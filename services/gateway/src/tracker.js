import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';

const HEARTBEAT_MS = 15_000;

/**
 * Remembers the latest requests made by people on the registry site and streams them to the lab.
 * It stores route patterns such as /people/:idNumber, so no personal data reaches the dashboard.
 */
export class RequestTracker {
  #recent = [];
  #events = new EventEmitter().setMaxListeners(0);

  constructor({ limit = 30 } = {}) {
    this.limit = limit;
  }

  start({ method, route, service }) {
    const record = {
      id: randomBytes(3).toString('hex'),
      startedAt: new Date().toISOString(),
      method,
      route,
      service,
      /** passed, trial or blocked: what the gateway breaker did */
      breaker: null,
      /** answered, timeout or unreachable; null while waiting, or if the service was never called */
      answer: null,
      /** database steps reported by the service; null if it never answered */
      steps: null,
      status: null,
      ms: null,
      error: null,
    };
    this.#recent = [record, ...this.#recent].slice(0, this.limit);
    this.#events.emit('request', record);

    const started = performance.now();
    return {
      id: record.id,
      finish: (result) => {
        Object.assign(record, result, { ms: Math.round(performance.now() - started) });
        this.#events.emit('request', record);
      },
    };
  }

  /** Server-sent events: one snapshot, then every request as it starts and finishes. */
  stream = (req, res) => {
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      'x-accel-buffering': 'no',
    });
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const onRequest = (record) => send('request', record);

    send('snapshot', this.#recent);
    this.#events.on('request', onRequest);
    const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), HEARTBEAT_MS);
    req.on('close', () => {
      clearInterval(heartbeat);
      this.#events.off('request', onRequest);
    });
  };
}
