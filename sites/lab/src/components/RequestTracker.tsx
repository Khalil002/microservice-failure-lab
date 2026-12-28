import { useEffect, useRef, useState } from 'react';
import { REGISTRY_URL } from '../links.ts';
import { actionOf, succeeded, timeline, type TrackedRequest } from '../tracker.ts';

const VISIBLE = 8;

export function RequestTracker({ requests }: { requests: TrackedRequest[] }) {
  // The registry site links here with ?request=<id>. Otherwise the newest request is shown.
  const [linked] = useState(() => new URLSearchParams(location.search).get('request'));
  const [chosen, setChosen] = useState(linked);
  const section = useRef<HTMLElement>(null);
  const linkedArrived = requests.some((r) => r.id === linked);

  useEffect(() => {
    if (linkedArrived) section.current?.scrollIntoView();
  }, [linkedArrived]);

  const selected = requests.find((r) => r.id === chosen) ?? requests[0];

  return (
    <section className="panel tracker" ref={section}>
      <header>
        <h2>Requests from visitors</h2>
        <a href={REGISTRY_URL} target="registry">Open the registry site</a>
      </header>
      {!selected ? (
        <p>None yet. Open the registry site, create a person, and follow the request here.</p>
      ) : (
        <div className="tracker-body">
          <ul>
            {requests.slice(0, VISIBLE).map((r) => (
              <li key={r.id}>
                <button type="button" aria-pressed={r === selected} onClick={() => setChosen(r.id)}>
                  <strong>{actionOf(r)}</strong>
                  <span className="result" data-tone={r.status === null ? 'wait' : succeeded(r) ? 'ok' : 'bad'}>
                    {r.status ?? 'Waiting'}
                  </span>
                  <span className="when">{new Date(r.startedAt).toLocaleTimeString()}</span>
                </button>
              </li>
            ))}
          </ul>
          <div>
            <h3>{actionOf(selected)}, request {selected.id}</h3>
            <ol className="timeline">
              {timeline(selected).map((step, i) => (
                <li key={i} data-tone={step.tone}>
                  <strong>{step.place}</strong>
                  <span>{step.text}</span>
                  <span className="num">{step.ms !== undefined && `${step.ms} ms`}</span>
                </li>
              ))}
            </ol>
            {chosen && selected.id === chosen && requests[0] !== selected && (
              <button type="button" onClick={() => setChosen(null)}>Follow the newest</button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
