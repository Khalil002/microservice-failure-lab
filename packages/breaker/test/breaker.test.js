import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CircuitBreaker, CircuitOpenError } from '../src/index.js';

const boom = () => Promise.reject(new Error('boom'));
const ok = () => Promise.resolve('ok');

function setup(options) {
  const clock = { time: 0 };
  const breaker = new CircuitBreaker({ failureThreshold: 3, openMs: 1000, now: () => clock.time, ...options });
  const fail = async (times) => {
    for (let i = 0; i < times; i++) await assert.rejects(breaker.run(boom), /boom/);
  };
  return { breaker, clock, fail };
}

test('opens after consecutive failures and stops making calls', async () => {
  const { breaker, fail } = setup();
  await fail(3);
  let called = false;
  await assert.rejects(breaker.run(async () => { called = true; }), CircuitOpenError);
  assert.equal(called, false);
  assert.deepEqual(breaker.snapshot(), { state: 'open', failures: 3, failureThreshold: 3, retryInMs: 1000 });
});

test('a success resets the count', async () => {
  const { breaker, fail } = setup();
  await fail(2);
  await breaker.run(ok);
  await fail(2);
  assert.equal(breaker.snapshot().state, 'closed');
});

test('a successful trial closes it', async () => {
  const { breaker, clock, fail } = setup();
  await fail(3);
  clock.time = 1000;
  assert.equal(breaker.snapshot().state, 'half-open');
  assert.equal(await breaker.run(ok), 'ok');
  assert.equal(breaker.snapshot().state, 'closed');
});

test('a failed trial opens it for another full wait', async () => {
  const { breaker, clock, fail } = setup();
  await fail(3);
  clock.time = 1000;
  await fail(1);
  assert.equal(breaker.snapshot().state, 'open');
  assert.equal(breaker.snapshot().retryInMs, 1000);
});

test('only one trial runs at a time', async () => {
  const { breaker, clock, fail } = setup();
  await fail(3);
  clock.time = 1000;
  const trial = Promise.withResolvers();
  const running = breaker.run(() => trial.promise);
  await assert.rejects(breaker.run(ok), CircuitOpenError);
  trial.resolve();
  await running;
  assert.equal(await breaker.run(ok), 'ok');
});

test('a call that started before it opened cannot close it', async () => {
  const { breaker, fail } = setup();
  const early = Promise.withResolvers();
  const running = breaker.run(() => early.promise);
  await fail(3);
  early.resolve();
  await running;
  assert.equal(breaker.snapshot().state, 'open');
});

test('errors caused by the request do not count', async () => {
  const { breaker, fail } = setup({ isFailure: () => false });
  await fail(5);
  assert.equal(breaker.snapshot().state, 'closed');
});
