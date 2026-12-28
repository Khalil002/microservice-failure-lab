import assert from 'node:assert/strict';
import { test } from 'node:test';
import { timeline, type TrackedRequest } from '../src/tracker.ts';

const request = (changes: Partial<TrackedRequest>): TrackedRequest => ({
  id: 'abc123', startedAt: '', method: 'POST', route: '/people', service: 'create-ms',
  breaker: 'passed', answer: 'answered', steps: [], status: 201, ms: 20, error: null, ...changes,
});
const places = (changes: Partial<TrackedRequest>) => timeline(request(changes)).map((s) => `${s.place}:${s.tone}`);

test('a successful request passes through every part', () => {
  const steps = [{ label: 'Save person', ms: 4, outcome: 'ok' as const }, { label: 'Write audit entry', ms: 2, outcome: 'ok' as const }];
  assert.deepEqual(places({ steps }), ['Gateway:ok', 'create-ms:ok', 'MongoDB:ok', 'MongoDB:ok', 'Visitor:ok']);
});

test('a blocked request never reaches the service', () => {
  assert.deepEqual(places({ breaker: 'blocked', answer: null, steps: null, status: 503 }), ['Gateway:bad', 'Visitor:bad']);
});

test('a dead service ends the story there', () => {
  assert.deepEqual(places({ answer: 'unreachable', steps: null, status: 503 }), ['Gateway:ok', 'create-ms:bad', 'Visitor:bad']);
});

test('a lost audit entry is visible even though the visitor succeeded', () => {
  const steps = [{ label: 'Save person', ms: 4, outcome: 'ok' as const }, { label: 'Write audit entry', ms: 800, outcome: 'timeout' as const }];
  assert.deepEqual(places({ steps }).slice(-2), ['MongoDB:bad', 'Visitor:ok']);
});

test('a request in flight shows where it is waiting', () => {
  assert.deepEqual(places({ status: null, breaker: null, answer: null, steps: null }), ['Gateway:ok', 'create-ms:wait']);
});
