import { useState } from 'react';
import type { FaultMode, ServiceStatus } from '../api.ts';
import { SERVICE_NAMES, type ServiceName } from '../operations.ts';

const MODES: { mode: FaultMode; label: string; effect: string }[] = [
  { mode: 'none', label: 'Healthy', effect: 'It answers normally.' },
  { mode: 'slow', label: 'Slow', effect: 'It holds each request for 5 seconds. The gateway gives up after 2 seconds, and after 3 failures it stops calling.' },
  { mode: 'down', label: 'Down', effect: 'It drops every connection. After 3 failures the gateway stops calling it.' },
  { mode: 'db', label: 'DB stuck', effect: 'It answers, but its database calls hang. After 3 failures its own breaker cuts the database off.' },
];

interface Props {
  services: ServiceStatus[] | undefined;
  onChange: (services: string[], mode: FaultMode) => Promise<boolean>;
}

export function FaultPanel({ services, onChange }: Props) {
  const [selected, setSelected] = useState<ServiceName>('create-ms');
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const modeOf = (name: string) => MODES.find((m) => m.mode === services?.find((s) => s.name === name)?.fault);
  const current = modeOf(selected);
  const broken = SERVICE_NAMES.filter((name) => (modeOf(name)?.mode ?? 'none') !== 'none');

  async function apply(names: string[], mode: FaultMode) {
    setPending(true);
    setFailed(!(await onChange(names, mode)));
    setPending(false);
  }

  let note = current?.effect;
  if (!current) note = services ? 'The container itself is not reachable, so it has to be started again from Docker.' : 'Waiting for the gateway.';
  if (failed && current) note = 'The change did not go through. Try again.';

  return (
    <section className="panel fault">
      <header>
        <h2><label htmlFor="fault-service">Break</label></h2>
        <select
          id="fault-service"
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value as ServiceName);
            setFailed(false);
          }}
        >
          {SERVICE_NAMES.map((name) => (
            <option key={name} value={name}>
              {broken.includes(name) ? `${name} (${modeOf(name)!.label})` : name}
            </option>
          ))}
        </select>
        {broken.length > 0 && (
          <button type="button" disabled={pending} onClick={() => apply(broken, 'none')}>Restore all</button>
        )}
      </header>
      <div className="modes" role="group" aria-label={`${selected} behaviour`}>
        {MODES.map(({ mode, label }) => (
          <button
            key={mode}
            type="button"
            data-mode={mode}
            aria-pressed={current?.mode === mode}
            disabled={!current || pending}
            onClick={() => apply([selected], mode)}
          >
            {label}
          </button>
        ))}
      </div>
      <p>{note}</p>
    </section>
  );
}
