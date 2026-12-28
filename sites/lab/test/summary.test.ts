import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Breaker, ServiceState, ServiceStatus, SystemStatus } from '../src/api.ts';
import { summarize } from '../src/summary.ts';

const breaker = (state: Breaker['state']): Breaker => ({ state, failures: 0, failureThreshold: 3, retryInMs: 0 });

const system = (states: ServiceState[], first: Partial<ServiceStatus> = {}, database: SystemStatus['database'] = 'up'): SystemStatus => ({
  database,
  services: states.map((state, i) => ({
    name: `s${i}-ms`,
    state,
    latencyMs: 1,
    breakable: false,
    fault: null,
    breakers: { gateway: breaker('closed'), database: breaker('closed') },
    ...(i === 0 ? first : {}),
  })),
});

test('names the failing service and counts the ones still working', () => {
  const s = summarize(system(['down', 'up', 'up', 'up', 'up']));
  assert.equal(s.title, 's0-ms is down');
  assert.equal(s.detail, 'Four other services are still working.');
});

test('a slow service is described as slow, not down', () => {
  assert.equal(summarize(system(['timeout', 'up'])).title, 's0-ms is too slow to answer');
});

test('says when the gateway has stopped calling a service', () => {
  const s = summarize(system(['down', 'up'], { breakers: { gateway: breaker('open'), database: null } }));
  assert.match(s.detail, /gateway has stopped calling s0-ms/);
});

test('a healthy service behind an open breaker is not reported as working', () => {
  const s = summarize(system(['up', 'up'], { breakers: { gateway: breaker('open'), database: breaker('closed') } }));
  assert.equal(s.title, 's0-ms is recovering');
});

test('one service losing the database is not a database outage', () => {
  const s = summarize(system(['degraded', 'up'], { breakers: { gateway: breaker('closed'), database: breaker('open') } }));
  assert.equal(s.title, 's0-ms has lost the database');
});

test('a database outage is not reported as working services', () => {
  assert.equal(summarize(system(['down', 'degraded', 'degraded'], {}, 'down')).title, 'The database is down');
});

test('gateway outage and first load are different', () => {
  assert.equal(summarize(null).tone, 'bad');
  assert.equal(summarize(undefined).tone, 'idle');
});
