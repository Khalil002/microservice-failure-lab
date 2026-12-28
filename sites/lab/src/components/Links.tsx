import type { ServiceStatus } from '../api.ts';
import type { Leg } from '../journey.ts';
import { SERVICE_NAMES } from '../operations.ts';
import type { Pulse } from '../useLab.ts';
import { BreakerSwitch } from './BreakerSwitch.tsx';

const LEFT_LEGS: Leg[] = ['to-service', 'answer', 'stop-gateway', 'stop-service'];

interface LinksProps {
  /** left: gateway to services. right: services to database. */
  side: 'left' | 'right';
  pulses: Pulse[];
  find: (name: string) => ServiceStatus | undefined;
}

/**
 * Every connection has a request line, which carries the breaker, and a response line below it.
 * Service rows share one height, so each pair runs straight across the middle of its row.
 */
export function Links({ side, pulses, find }: LinksProps) {
  const visible = pulses.filter((p) => LEFT_LEGS.includes(p.leg) === (side === 'left'));
  return (
    <div className="links" data-side={side} aria-hidden="true">
      {SERVICE_NAMES.map((name, i) => {
        const service = find(name);
        const breaker = service?.breakers[side === 'left' ? 'gateway' : 'database'];
        const row = ((i + 0.5) / SERVICE_NAMES.length) * 100;
        return (
          <div key={name} className="link" data-state={service?.state ?? 'unknown'} style={{ '--row': `${row}%` }}>
            <span className="request" />
            <span className="response" />
            {breaker && <BreakerSwitch breaker={breaker} />}
            {visible.filter((p) => p.service === name).map((p) => (
              <span key={p.id} className="pulse" data-leg={p.leg} data-ok={p.ok} data-source={p.source} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

