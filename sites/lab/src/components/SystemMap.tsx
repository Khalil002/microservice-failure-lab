import type { Breaker, ServiceState, ServiceStatus, SystemStatus } from '../api.ts';
import { SERVICE_NAMES, type ServiceName } from '../operations.ts';
import type { Pulse, RequestEntry } from '../useLab.ts';
import { Links } from './Links.tsx';

const STATE_LABEL: Record<ServiceState | 'unknown', string> = {
  up: 'Up',
  degraded: 'No database',
  timeout: 'Timing out',
  down: 'Down',
  unknown: 'Unknown',
};

const RECENT = 24;

interface Props {
  status: SystemStatus | null | undefined;
  requests: RequestEntry[];
  pulses: Pulse[];
  onSend: (service: ServiceName) => void;
}

export function SystemMap({ status, requests, pulses, onSend }: Props) {
  const find = (name: string) => status?.services.find((s) => s.name === name);
  const gateway = status === undefined ? 'unknown' : status === null ? 'down' : 'up';
  const database = status?.database ?? 'unknown';

  return (
    <section className="map" aria-label="System map">
      <Endpoint name="Gateway" state={gateway} />
      <Links side="left" pulses={pulses} find={find} />
      <ul className="services">
        {SERVICE_NAMES.map((name) => (
          <Service
            key={name}
            name={name}
            status={find(name)}
            requests={requests.filter((r) => r.service === name)}
            onSend={() => onSend(name)}
          />
        ))}
      </ul>
      <Links side="right" pulses={pulses} find={find} />
      <Endpoint name="MongoDB" state={database} />
      <p className="legend">
        <span data-line="request">Request</span>
        <span data-line="response">Response</span>
      </p>
    </section>
  );
}

function Endpoint({ name, state }: { name: string; state: 'up' | 'down' | 'unknown' }) {
  return (
    <div className="endpoint" data-state={state}>
      <strong>{name}</strong>
      <span className="state">{STATE_LABEL[state]}</span>
    </div>
  );
}

interface ServiceProps {
  name: ServiceName;
  status: ServiceStatus | undefined;
  requests: RequestEntry[];
  onSend: () => void;
}

function Service({ name, status, requests, onSend }: ServiceProps) {
  const state = status?.state ?? 'unknown';
  const recent = requests.filter((r) => r.result).slice(0, RECENT).reverse();
  const failed = recent.filter((r) => !r.result!.ok).length;

  return (
    <li className="service" data-state={state}>
      <div className="service-head">
        <strong>{name}</strong>
        <span className="state">{STATE_LABEL[state]}</span>
        <span className="latency">{status?.latencyMs != null && `${status.latencyMs} ms`}</span>
        <button type="button" onClick={onSend} aria-label={`Send a request to ${name}`}>Send</button>
      </div>
      <div className="service-foot">
        <div className="ticks" role="img" aria-label={`Last ${recent.length} requests: ${failed} failed`}>
          {recent.map((r) => <i key={r.id} data-ok={r.result!.ok} />)}
        </div>
        <span className="breaker-note">{status && breakerNote(status)}</span>
      </div>
    </li>
  );
}

function breakerNote({ breakers }: ServiceStatus): string | null {
  const active = [
    { owner: 'Gateway', breaker: breakers.gateway },
    { owner: 'Database', breaker: breakers.database },
  ].find(({ breaker }) => breaker && (breaker.state !== 'closed' || breaker.failures > 0));
  if (!active) return null;

  const { state, failures, failureThreshold, retryInMs } = active.breaker as Breaker;
  if (state === 'closed') return `${failures} of ${failureThreshold} failures`;
  if (state === 'half-open') return `${active.owner} breaker testing`;
  return `${active.owner} breaker open, ${Math.ceil(retryInMs / 1000)} s`;
}
