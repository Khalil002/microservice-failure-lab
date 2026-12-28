import { callService } from './upstream.js';

/** Health checks skip the breaker, so the dashboard sees a service recover before the breaker closes. */
async function checkService(service, breaker, timeoutMs) {
  const started = performance.now();
  const [health, fault] = await Promise.allSettled([
    callService(service, '/health', { timeoutMs }),
    service.breakable ? callService(service, '/__fault', { timeoutMs }) : null,
  ]);

  let state;
  let databaseBreaker = null;
  if (health.status === 'rejected') {
    state = health.reason.reason === 'timeout' ? 'timeout' : 'down';
  } else {
    const { db } = health.value.body;
    databaseBreaker = health.value.body.breaker;
    state = db === 'connected' && databaseBreaker.state === 'closed' ? 'up' : 'degraded';
  }

  return {
    name: service.name,
    state,
    breakers: { gateway: breaker.snapshot(), database: databaseBreaker },
    latencyMs: health.status === 'fulfilled' ? Math.round(performance.now() - started) : null,
    breakable: Boolean(service.breakable),
    // null means the control channel is unreachable: a real outage, not a simulated one.
    fault: fault.status === 'fulfilled' ? (fault.value?.body.mode ?? null) : null,
  };
}

/** The gateway has no database connection, so it infers the state from what the services report. */
function databaseState(services) {
  if (services.some((s) => s.state === 'up')) return 'up';
  return services.some((s) => s.state === 'degraded') ? 'down' : 'unknown';
}

export async function getSystemStatus(services, breakers, timeoutMs) {
  const results = await Promise.all(services.map((s) => checkService(s, breakers.get(s.name), timeoutMs)));
  return { services: results, database: databaseState(results) };
}
