import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

/** Collects the database steps of each request and returns them to the gateway in a header. */
export function collectSteps(_req, res, next) {
  const steps = [];
  const json = res.json.bind(res);
  res.json = (body) => {
    res.set('x-lab-steps', JSON.stringify(steps));
    return json(body);
  };
  storage.run(steps, next);
}

/** outcome: ok, rejected (invalid data), timeout, failed or blocked (breaker open) */
export function recordStep(label, startedAt, outcome) {
  storage.getStore()?.push({ label, ms: Math.round(performance.now() - startedAt), outcome });
}
