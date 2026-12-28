import assert from 'node:assert/strict';
import { once } from 'node:events';
import { afterEach, test } from 'node:test';
import { createServiceApp } from '../src/index.js';

let server;
afterEach(() => {
  server.closeAllConnections();
  server.close();
});

async function start(options = {}) {
  const calls = [];
  const app = createServiceApp({
    name: 'demo-ms',
    faults: true,
    faultOptions: { slowMs: 150 },
    dbOptions: { connected: () => true, timeoutMs: 30, breaker: { openMs: 100 } },
    routes: (a, db) => a.post('/work', async (_req, res) => {
      await db.run('Do work', async () => calls.push(1));
      res.json({ ok: true });
    }),
    ...options,
  });
  server = app.listen(0);
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  const setMode = (mode) => fetch(`${url}/__fault`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode }),
  });
  return { url, calls, setMode };
}

test('down drops connections, and the control channel can restore it', async () => {
  const { url, calls, setMode } = await start();
  await setMode('down');
  await assert.rejects(fetch(`${url}/work`, { method: 'POST' }));
  await assert.rejects(fetch(`${url}/health`));
  assert.equal(calls.length, 0);

  assert.equal((await setMode('none')).status, 200);
  assert.equal((await fetch(`${url}/work`, { method: 'POST' })).status, 200);
});

test('slow does not run the work after the caller gives up', async () => {
  const { url, calls, setMode } = await start();
  await setMode('slow');
  await assert.rejects(fetch(`${url}/work`, { method: 'POST', signal: AbortSignal.timeout(40) }));
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.equal(calls.length, 0);
});

test('unknown fault modes are rejected', async () => {
  const { setMode } = await start();
  assert.equal((await setMode('explode')).status, 400);
});

test('fault controls do not exist unless enabled', async () => {
  const { setMode } = await start({ faults: false });
  assert.equal((await setMode('down')).status, 404);
});

test('without a database, health still answers and work returns 503', async () => {
  const { url } = await start({ dbOptions: { connected: () => false } });
  assert.equal((await (await fetch(`${url}/health`)).json()).db, 'disconnected');
  assert.equal((await fetch(`${url}/work`, { method: 'POST' })).status, 503);
});

test('a stuck database opens the service breaker, which recovers by itself', async () => {
  const { url, calls, setMode } = await start();
  const work = () => fetch(`${url}/work`, { method: 'POST' });
  const breaker = async () => (await (await fetch(`${url}/health`)).json()).breaker.state;
  await setMode('db');

  for (let i = 0; i < 3; i++) assert.equal((await (await work()).json()).error, 'Database did not answer in time');
  assert.equal(await breaker(), 'open');
  const blocked = await work();
  assert.equal(blocked.status, 503);
  assert.deepEqual(await blocked.json(), {
    error: 'Database calls are paused after repeated failures',
    stoppedAt: 'database-breaker',
  });
  assert.equal(calls.length, 0);

  await setMode('none');
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal((await work()).status, 200);
  assert.equal(await breaker(), 'closed');
});

test('invalid input does not open the breaker', async () => {
  const { url } = await start({
    routes: (a, db) => a.post('/work', () => db.run('Do work', async () => { throw Object.assign(new Error('bad'), { name: 'ValidationError' }); })),
  });
  for (let i = 0; i < 4; i++) assert.equal((await fetch(`${url}/work`, { method: 'POST' })).status, 400);
});

test('answers include the database steps of that request', async () => {
  const { url, setMode } = await start();
  const steps = async () => JSON.parse((await fetch(`${url}/work`, { method: 'POST' })).headers.get('x-lab-steps'))
    .map(({ label, outcome }) => `${label}: ${outcome}`);
  assert.deepEqual(await Promise.all([steps(), steps()]), [['Do work: ok'], ['Do work: ok']]);

  await setMode('db');
  for (let i = 0; i < 3; i++) assert.deepEqual(await steps(), ['Do work: timeout']);
  assert.deepEqual(await steps(), ['Do work: blocked']);
});
