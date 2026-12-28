import assert from 'node:assert/strict';
import { test } from 'node:test';
import { legsFromService, outcomeOf } from '../src/journey.ts';
import type { TrackedRequest } from '../src/tracker.ts';

const legs = (changes: Partial<TrackedRequest>) => legsFromService(outcomeOf({
  id: 'abc123', startedAt: '', method: 'GET', route: '/people/:idNumber', service: 'read-ms',
  breaker: 'passed', answer: 'answered', steps: [], status: 200, ms: 20, error: null, ...changes,
}));
const step = (outcome: 'ok' | 'timeout' | 'blocked') => [{ label: 'Find person', ms: 1, outcome }];

test('a request that reaches the database comes all the way back', () => {
  const roundTrip = ['to-database', 'from-database', 'answer'];
  assert.deepEqual(legs({ steps: step('ok') }), roundTrip);
  assert.deepEqual(legs({ steps: step('ok'), status: 404 }), roundTrip);
});

test('a service that never answered sends nothing back', () => {
  assert.deepEqual(legs({ answer: 'timeout', steps: null, status: 504 }), ['stop-service']);
});

test('a stuck database sends nothing back, but the service answers with an error', () => {
  assert.deepEqual(legs({ steps: step('timeout'), status: 503 }), ['to-database', 'stop-database', 'answer']);
});

test('an open database breaker stops the request inside the service', () => {
  assert.deepEqual(legs({ steps: step('blocked'), status: 503 }), ['stop-breaker', 'answer']);
});

test('a lost audit entry does not hide a successful answer', () => {
  assert.deepEqual(legs({ steps: [...step('ok'), ...step('timeout')] }), ['to-database', 'from-database', 'answer']);
});
