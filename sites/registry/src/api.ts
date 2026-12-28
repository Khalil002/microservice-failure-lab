export interface ApiResult {
  /** 0 means the gateway could not be reached. */
  status: number;
  body: unknown;
  /** The gateway's ID for this request, used to find it in the lab. */
  requestId: string | null;
}

export interface Person {
  idNumber: number;
  idType?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  birthDate?: string;
  gender?: string;
  email: string;
  phone?: string;
  photo?: string;
}

export interface LogEntry {
  _id: string;
  idNumber: number;
  action: 'create' | 'read' | 'update' | 'delete';
  createdAt: string;
}

async function send(method: string, path: string, body?: unknown): Promise<ApiResult> {
  // This header tells the gateway to show the request in the lab.
  const headers: Record<string, string> = { 'x-lab-source': 'website' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  try {
    const res = await fetch(`/api${path}`, { method, headers, body: JSON.stringify(body) });
    // Without a gateway, the web server answers with an HTML error page.
    if (!res.headers.get('content-type')?.includes('json')) return { status: 0, body: null, requestId: null };
    return { status: res.status, body: await res.json(), requestId: res.headers.get('x-request-id') };
  } catch {
    return { status: 0, body: null, requestId: null };
  }
}

export const createPerson = (person: Person) => send('POST', '/people', person);
export const findPerson = (idNumber: string) => send('GET', `/people/${idNumber}`);
export const updatePerson = (idNumber: number, changes: Partial<Person>) => send('PATCH', `/people/${idNumber}`, changes);
export const deletePerson = (idNumber: number) => send('DELETE', `/people/${idNumber}`);

export function readLog({ idNumber, action, date }: { idNumber: string; action: string; date: string }) {
  // sample=false leaves out the people used by the lab's automatic traffic.
  const query = new URLSearchParams({ sample: 'false' });
  if (idNumber) query.set('idNumber', idNumber);
  if (action) query.set('action', action);
  if (date) {
    const from = new Date(`${date}T00:00`);
    const to = new Date(from);
    to.setDate(to.getDate() + 1);
    query.set('from', from.toISOString());
    query.set('to', to.toISOString());
  }
  return send('GET', `/logs?${query}`);
}

export function errorOf(result: ApiResult): string {
  if (result.status === 0) return 'The gateway is not available';
  return (result.body as { error?: string } | null)?.error ?? 'Something went wrong';
}
