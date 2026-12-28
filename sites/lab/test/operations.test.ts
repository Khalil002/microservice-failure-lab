import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SERVICE_NAMES, Workload } from '../src/operations.ts';

const DELETE_TURN = SERVICE_NAMES.indexOf('delete-ms');

function workloadWith(ids: number[]) {
  const workload = new Workload();
  const list = { service: 'read-ms', method: 'GET', path: '/people?sample=true' } as const;
  workload.record(list, { status: 200, body: ids.map((idNumber) => ({ idNumber })), ms: 1 });
  return workload;
}

test('traffic keeps a few people instead of deleting the last ones', () => {
  assert.equal(workloadWith([1, 2, 3]).next(DELETE_TURN, false)?.service, 'read-ms');
  assert.equal(workloadWith([1, 2, 3, 4]).next(DELETE_TURN, false)?.service, 'delete-ms');
});

test('a troubled delete-ms still gets requests, so its breaker can open and recover', () => {
  assert.equal(workloadWith([1]).next(DELETE_TURN, true)?.service, 'delete-ms');
});
