import { useEffect, useState } from 'react';
import { outcomeOf, type Outcome } from './journey.ts';
import type { ServiceName } from './operations.ts';
import type { TrackedRequest } from './tracker.ts';
import type { Animate } from './useLab.ts';

const RECONNECT_MS = 2000;
const LIMIT = 30;

/** Follows requests from the registry site, as they start and finish at the gateway. */
export function useTracker(animate: Animate) {
  const [requests, setRequests] = useState<TrackedRequest[]>([]);

  useEffect(() => {
    const known = new Set<string>();
    const finish = new Map<string, (outcome: Outcome) => void>();
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout>;

    function onRequest(request: TrackedRequest) {
      if (!known.has(request.id)) {
        known.add(request.id);
        setRequests((all) => [request, ...all].slice(0, LIMIT));
        const { promise, resolve } = Promise.withResolvers<Outcome>();
        finish.set(request.id, resolve);
        animate(request.service as ServiceName, 'website', promise);
      } else {
        setRequests((all) => all.map((r) => (r.id === request.id ? request : r)));
      }
      if (request.status !== null) {
        finish.get(request.id)?.(outcomeOf(request));
        finish.delete(request.id);
      }
    }

    function connect() {
      source = new EventSource('/api/lab/requests/stream');
      source.addEventListener('snapshot', (e) => {
        const all = JSON.parse(e.data) as TrackedRequest[];
        for (const request of all) known.add(request.id);
        setRequests(all);
      });
      source.addEventListener('request', (e) => onRequest(JSON.parse(e.data)));
      // EventSource retries dropped connections, but gives up when the gateway answers with an error.
      source.onerror = () => {
        if (source.readyState === EventSource.CLOSED) retry = setTimeout(connect, RECONNECT_MS);
      };
    }

    connect();
    return () => {
      clearTimeout(retry);
      source.close();
    };
  }, [animate]);

  return requests;
}
