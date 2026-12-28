import { CircuitBreaker, CircuitOpenError } from '@lab/breaker';
import express from 'express';
import { getSystemStatus } from './status.js';
import { RequestTracker } from './tracker.js';
import { callService, UpstreamError } from './upstream.js';

/** services: { create, read, update, delete, log }, each { name, url, breakable? } */
export function createGateway({ services, requestTimeoutMs = 2000, healthTimeoutMs = 1000, breakerOptions }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  // Only a missing answer counts against a service. An error it sends itself, such as
  // a 503 from its own database breaker, shows that it is alive.
  const isFailure = (err) => err instanceof UpstreamError;
  const breakers = new Map(
    Object.values(services).map((s) => [s.name, new CircuitBreaker({ ...breakerOptions, isFailure })]),
  );

  const tracker = new RequestTracker();

  const forwardTo = (service) => async (req, res) => {
    const breaker = breakers.get(service.name);
    const trial = breaker.snapshot().state === 'half-open';
    // Only the registry site sends this header. The lab's automatic traffic is not tracked.
    const tracked = req.get('x-lab-source') === 'website'
      ? tracker.start({ method: req.method, route: req.route.path, service: service.name })
      : null;
    if (tracked) res.set('x-request-id', tracked.id);

    const reply = (status, body, trace) => {
      tracked?.finish({ status, error: status >= 400 ? (body.error ?? null) : null, ...trace });
      res.status(status).json(body);
    };

    try {
      const { status, body, steps } = await breaker.run(() =>
        callService(service, req.originalUrl, { method: req.method, body: req.body, timeoutMs: requestTimeoutMs }),
      );
      reply(status, body, { breaker: trial ? 'trial' : 'passed', answer: 'answered', steps });
    } catch (err) {
      if (err instanceof CircuitOpenError) {
        res.set('Retry-After', String(Math.max(1, Math.ceil(err.retryInMs / 1000))));
        const error = `Calls to ${service.name} are paused after repeated failures`;
        return reply(503, { error, stoppedAt: 'gateway' }, { breaker: 'blocked' });
      }
      if (err instanceof UpstreamError) {
        return reply(err.status, { error: err.message, stoppedAt: 'service' }, { breaker: trial ? 'trial' : 'passed', answer: err.reason });
      }
      tracked?.finish({ status: 500, error: 'Internal error' });
      throw err;
    }
  };

  app.post('/people', forwardTo(services.create));
  app.get('/people', forwardTo(services.read));
  app.get('/people/:idNumber', forwardTo(services.read));
  app.patch('/people/:idNumber', forwardTo(services.update));
  app.delete('/people/:idNumber', forwardTo(services.delete));
  app.get('/logs', forwardTo(services.log));

  app.get('/lab/status', async (_req, res) => {
    res.json(await getSystemStatus(Object.values(services), breakers, healthTimeoutMs));
  });

  app.get('/lab/requests/stream', tracker.stream);

  app.put('/lab/services/:name/fault', async (req, res) => {
    const service = Object.values(services).find((s) => s.name === req.params.name);
    if (!service?.breakable) return res.status(404).json({ error: 'That service cannot be broken' });
    const { status, body } = await callService(service, '/__fault', {
      method: 'PUT',
      body: { mode: req.body?.mode },
      timeoutMs: healthTimeoutMs,
    });
    res.status(status).json(body);
  });

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((err, _req, res, _next) => {
    const status = err.status ?? 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Internal error' : err.message });
  });

  return app;
}
