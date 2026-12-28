import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { afterEach, test } from 'node:test';
import { createGateway } from '../src/app.js';

const open = [];
afterEach(() => {
  for (const server of open.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

async function listen(server) {
  open.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

/** A stand-in service that reports which service answered and what it was asked. */
const healthy = (name) => listen(http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/health') return res.end(JSON.stringify({ db: 'connected', breaker: { state: 'closed' } }));
  if (req.url === '/__fault') return res.end(JSON.stringify({ mode: 'none' }));
  res.end(JSON.stringify({ name, method: req.method, url: req.url }));
}));
const hanging = () => listen(http.createServer(() => {}));
const CLOSED = 'http://127.0.0.1:1';

async function startGateway(overrides = {}) {
  const services = {};
  for (const key of ['create', 'read', 'update', 'delete', 'log']) {
    services[key] = { name: `${key}-ms`, url: overrides[key] ?? await healthy(`${key}-ms`), breakable: key === 'create' };
  }
  return listen(http.createServer(createGateway({ services, requestTimeoutMs: 150, healthTimeoutMs: 150, breakerOptions: { openMs: 100 } })));
}

test('each operation goes to its own service', async () => {
  const url = await startGateway();
  const cases = [
    ['POST', '/people', 'create-ms'],
    ['GET', '/people', 'read-ms'],
    ['GET', '/people/7', 'read-ms'],
    ['PATCH', '/people/7', 'update-ms'],
    ['DELETE', '/people/7', 'delete-ms'],
    ['GET', '/logs?action=read', 'log-ms'],
  ];
  for (const [method, path, name] of cases) {
    const body = await (await fetch(url + path, { method })).json();
    assert.deepEqual(body, { name, method, url: path });
  }
});

test('a refused connection is a 503 and leaves other services working', async () => {
  const url = await startGateway({ create: CLOSED });
  const res = await fetch(`${url}/people`, { method: 'POST' });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'create-ms is unreachable', stoppedAt: 'service' });
  assert.equal((await fetch(`${url}/people`)).status, 200);
});

test('a hanging service is a 504', async () => {
  const url = await startGateway({ create: await hanging() });
  assert.equal((await fetch(`${url}/people`, { method: 'POST' })).status, 504);
});

test('status separates up, down and timeout', async () => {
  const url = await startGateway({ create: CLOSED, read: await hanging() });
  const { services, database } = await (await fetch(`${url}/lab/status`)).json();
  assert.deepEqual(services.map((s) => s.state), ['down', 'timeout', 'up', 'up', 'up']);
  assert.equal(services[0].fault, null);
  assert.equal(database, 'up');
});

test('only breakable services accept faults', async () => {
  const url = await startGateway();
  const put = (name) => fetch(`${url}/lab/services/${name}/fault`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"mode":"none"}',
  });
  assert.equal((await put('create-ms')).status, 200);
  assert.equal((await put('read-ms')).status, 404);
});

test('the breaker stops calls to a dead service only, then lets it recover', async () => {
  let mode = 'dead';
  let hits = 0;
  const flaky = await listen(http.createServer((req, res) => {
    hits += 1;
    if (mode === 'dead') return req.socket.destroy();
    res.end('{}');
  }));
  const url = await startGateway({ create: flaky });
  const create = () => fetch(`${url}/people`, { method: 'POST' });

  for (let i = 0; i < 3; i++) assert.equal((await create()).status, 503);
  const before = hits;
  const blocked = await create();
  assert.equal(blocked.status, 503);
  assert.equal(blocked.headers.get('retry-after'), '1');
  assert.equal((await blocked.json()).stoppedAt, 'gateway');
  assert.equal(hits, before);
  assert.equal((await fetch(`${url}/people`)).status, 200);

  mode = 'alive';
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal((await create()).status, 200);
});

test('errors a service sends itself do not open the gateway breaker', async () => {
  const failing = await listen(http.createServer((_req, res) => {
    res.statusCode = 503;
    res.end('{"error":"Database is unavailable"}');
  }));
  const url = await startGateway({ create: failing });
  for (let i = 0; i < 5; i++) {
    const body = await (await fetch(`${url}/people`, { method: 'POST' })).json();
    assert.equal(body.error, 'Database is unavailable');
  }
});

test('a GET with a body is served and does not count as a service failure', async () => {
  const url = new URL(await startGateway());
  const getWithBody = () => new Promise((resolve, reject) => {
    const headers = { 'content-type': 'application/json', 'content-length': 2 };
    http.request({ host: url.hostname, port: url.port, path: '/people', headers }, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject).end('{}');
  });
  for (let i = 0; i < 4; i++) assert.equal(await getWithBody(), 200);
});

/** Reads events from the tracker stream until `count` have arrived. */
async function readEvents(url, count, afterConnect) {
  const abort = new AbortController();
  const res = await fetch(`${url}/lab/requests/stream`, { signal: abort.signal });
  await afterConnect?.();
  const events = [];
  let buffer = '';
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const parts = buffer.split('\n\n');
    buffer = parts.pop();
    for (const part of parts) {
      const [, event, data] = part.match(/^event: (.+)\ndata: (.+)$/) ?? [];
      if (event) events.push([event, JSON.parse(data)]);
    }
    if (events.length >= count) break;
  }
  abort.abort();
  return events;
}

const website = { headers: { 'x-lab-source': 'website' } };

test('website requests are tracked from start to finish, without personal data', async () => {
  const url = await startGateway();
  let requestId;
  const events = await readEvents(url, 3, async () => {
    await fetch(`${url}/people/7`);
    requestId = (await fetch(`${url}/people/424242`, website)).headers.get('x-request-id');
  });

  assert.deepEqual(events.map(([name]) => name), ['snapshot', 'request', 'request']);
  assert.deepEqual(events[0][1], []);
  const [started, finished] = [events[1][1], events[2][1]];
  assert.equal(started.status, null);
  assert.equal(finished.id, requestId);
  assert.equal(finished.status, 200);
  assert.equal(finished.breaker, 'passed');
  assert.equal(finished.answer, 'answered');
  assert.doesNotMatch(JSON.stringify(events), /424242/);
});

test('the tracker records failures and blocked requests', async () => {
  const url = await startGateway({ read: CLOSED });
  for (let i = 0; i < 4; i++) await fetch(`${url}/people`, website);
  const [[, records]] = await readEvents(url, 1);
  assert.deepEqual(records.map((r) => [r.status, r.breaker, r.answer]), [
    [503, 'blocked', null],
    [503, 'passed', 'unreachable'],
    [503, 'passed', 'unreachable'],
    [503, 'passed', 'unreachable'],
  ]);
});
