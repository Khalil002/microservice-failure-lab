import type { ApiResult } from './api.ts';

export const SERVICE_NAMES = ['create-ms', 'read-ms', 'update-ms', 'delete-ms', 'log-ms'] as const;
export type ServiceName = (typeof SERVICE_NAMES)[number];

export interface Operation {
  service: ServiceName;
  method: string;
  path: string;
  body?: unknown;
}

const FIRST = ['Ada', 'Grace', 'Alan', 'Katherine', 'Edsger', 'Barbara', 'Dennis', 'Radia', 'Ken', 'Margaret'];
const LAST = ['Rivera', 'Okafor', 'Lindqvist', 'Tanaka', 'Moreau', 'Haddad', 'Novak', 'Castillo', 'Byrne', 'Osei'];
const SAMPLE_LIST = '/people?sample=true';
const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

function fakePerson() {
  const firstName = pick(FIRST);
  const lastName = pick(LAST);
  return {
    idNumber: 1_000_000_000 + Math.floor(Math.random() * 8_999_999_999),
    firstName,
    lastName,
    email: `${firstName}.${lastName}@example.com`.toLowerCase(),
    sample: true,
  };
}

/**
 * Builds real requests against sample people that exist, tracked from earlier responses.
 * People created on the registry site are never touched.
 */
export class Workload {
  private ids: number[] = [];

  /** Returns null when the operation needs a person and none is known. */
  build(service: ServiceName): Operation | null {
    if (service === 'create-ms') return { service, method: 'POST', path: '/people', body: fakePerson() };
    if (service === 'log-ms') return { service, method: 'GET', path: '/logs' };
    if (this.ids.length === 0) return service === 'read-ms' ? { service, method: 'GET', path: SAMPLE_LIST } : null;

    const path = `/people/${pick(this.ids)}`;
    if (service === 'read-ms') return { service, method: 'GET', path };
    if (service === 'update-ms') return { service, method: 'PATCH', path, body: { lastName: pick(LAST) } };
    return { service, method: 'DELETE', path };
  }

  /**
   * Cycles through the services. Deletes wait until there are people to spare, unless
   * delete-ms is in trouble: its breaker needs requests to open and to recover.
   */
  next(turn: number, deleteTroubled: boolean): Operation | null {
    const service = SERVICE_NAMES[turn % SERVICE_NAMES.length];
    if (service === 'delete-ms' && !deleteTroubled && this.ids.length <= 3) return this.build('read-ms');
    return this.build(service);
  }

  record(op: Operation, result: ApiResult) {
    if (op.path === SAMPLE_LIST && result.status === 200) {
      this.ids = (result.body as { idNumber: number }[]).map((p) => p.idNumber);
    }
    if (op.method === 'POST' && result.status === 201) {
      this.ids.push((result.body as { idNumber: number }).idNumber);
    }
    const id = Number(op.path.split('/')[2]);
    if (id && (result.status === 404 || (op.method === 'DELETE' && result.status === 200))) {
      this.ids = this.ids.filter((known) => known !== id);
    }
  }
}
