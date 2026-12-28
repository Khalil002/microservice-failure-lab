import type { ServiceStatus, SystemStatus } from './api.ts';

export interface Summary {
  tone: 'ok' | 'bad' | 'idle';
  title: string;
  detail: string;
}

const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

/** undefined: first check still running. null: the gateway did not answer. */
export function summarize(status: SystemStatus | null | undefined): Summary {
  if (status === undefined) return { tone: 'idle', title: 'Checking the system', detail: 'Asking the gateway for the state of each service.' };
  if (status === null) {
    return { tone: 'bad', title: 'The gateway is not answering', detail: 'Every request passes through it, so nothing works until it is back.' };
  }
  if (status.database === 'down') {
    return { tone: 'bad', title: 'The database is down', detail: 'Every service depends on it, so none of them can do any work.' };
  }

  const troubled = status.services.filter((s) => s.state !== 'up' || s.breakers.gateway.state !== 'closed');
  const working = status.services.length - troubled.length;

  if (troubled.length === 0) {
    return { tone: 'ok', title: 'All services are working', detail: 'Break one and see what the others do.' };
  }
  if (working === 0 && troubled.every((s) => s.state === 'down' || s.state === 'timeout')) {
    return { tone: 'bad', title: 'No service is answering', detail: 'The gateway is up but has nothing to send requests to.' };
  }
  if (troubled.length > 1) {
    return { tone: 'bad', title: `${COUNT[troubled.length] ?? troubled.length} services have problems`, detail: stillWorking(working) };
  }
  return describeOne(troubled[0], working);
}

const stillWorking = (n: number) => `${COUNT[n] ?? n} other ${n === 1 ? 'service is' : 'services are'} still working.`;

function describeOne(service: ServiceStatus, working: number): Summary {
  const { name, state, breakers } = service;
  const others = stillWorking(working);

  if (state === 'up') {
    return { tone: 'idle', title: `${name} is recovering`, detail: 'It is healthy again. The gateway sends it one test request before letting the rest through.' };
  }
  if (state === 'degraded') {
    const cut = breakers.database?.state !== 'closed' ? ` ${name} has stopped calling the database, so its requests fail at once.` : '';
    return { tone: 'bad', title: `${name} has lost the database`, detail: `${others}${cut}` };
  }
  const cut = breakers.gateway.state !== 'closed' ? ` The gateway has stopped calling ${name}, so its requests fail at once.` : '';
  return { tone: 'bad', title: state === 'timeout' ? `${name} is too slow to answer` : `${name} is down`, detail: `${others}${cut}` };
}
