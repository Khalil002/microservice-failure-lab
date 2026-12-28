export type ServiceState = 'up' | 'degraded' | 'timeout' | 'down';
export type FaultMode = 'none' | 'slow' | 'down' | 'db';

export interface Breaker {
  state: 'closed' | 'open' | 'half-open';
  failures: number;
  failureThreshold: number;
  retryInMs: number;
}

export interface ServiceStatus {
  name: string;
  state: ServiceState;
  latencyMs: number | null;
  breakable: boolean;
  /** The database breaker lives inside the service, so it is null when the service cannot be reached. */
  breakers: { gateway: Breaker; database: Breaker | null };
  /** null when the service has no fault controls, or they cannot be reached. */
  fault: FaultMode | null;
}

export interface SystemStatus {
  services: ServiceStatus[];
  database: 'up' | 'down' | 'unknown';
}

export interface ApiResult {
  /** 0 means the gateway itself could not be reached. */
  status: number;
  body: unknown;
  ms: number;
}

export async function callApi(method: string, path: string, body?: unknown): Promise<ApiResult> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  try {
    const res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    // Without a gateway, the web server answers with an HTML error page.
    if (!res.headers.get('content-type')?.includes('json')) return { status: 0, body: null, ms: elapsed() };
    return { status: res.status, body: await res.json(), ms: elapsed() };
  } catch {
    return { status: 0, body: null, ms: elapsed() };
  }
}

export async function fetchStatus(): Promise<SystemStatus | null> {
  const res = await callApi('GET', '/lab/status');
  return res.status === 200 ? (res.body as SystemStatus) : null;
}

export function setFault(service: string, mode: FaultMode) {
  return callApi('PUT', `/lab/services/${service}/fault`, { mode });
}
