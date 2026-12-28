import { useCallback, useEffect, useRef, useState } from 'react';
import { callApi, fetchStatus, setFault, type ApiResult, type FaultMode, type SystemStatus } from './api.ts';
import { isFlash, legsFromService, type Leg, type Outcome, type StoppedAt } from './journey.ts';
import { Workload, type Operation, type ServiceName } from './operations.ts';

export interface RequestEntry extends Operation {
  id: number;
  /** null while the request is in flight. */
  result: { status: number; ms: number; ok: boolean; error: string | null } | null;
}

export interface Pulse {
  id: number;
  service: ServiceName;
  leg: Leg;
  ok: boolean;
  source: 'traffic' | 'website';
}

/** Draws one request on the map. Resolves once it has reached its service and its outcome is known. */
export type Animate = (service: ServiceName, source: Pulse['source'], outcome: Promise<Outcome>) => Promise<void>;

const STATUS_INTERVAL = 1500;
const TRAFFIC_INTERVAL = 400;
/** Both match the animation times in styles.css. */
const LEG_MS = 400;
const FLASH_MS = 550;
/** How long to wait for a gateway rejection before drawing a request as on its way. */
const BLOCKED_WAIT_MS = 100;
const HISTORY = 150;

const wait = (ms: number) => new Promise<undefined>((resolve) => setTimeout(resolve, ms));

function outcomeOf(res: ApiResult): Outcome {
  const ok = res.status >= 200 && res.status < 300;
  if (res.status === 0) return { ok, stoppedAt: 'gateway' };
  return { ok, stoppedAt: (res.body as { stoppedAt?: StoppedAt } | null)?.stoppedAt ?? null };
}

export function useLab() {
  const [status, setStatus] = useState<SystemStatus | null | undefined>(undefined);
  const [requests, setRequests] = useState<RequestEntry[]>([]);
  const [pulses, setPulses] = useState<Pulse[]>([]);
  const [traffic, setTraffic] = useState(true);
  const [workload] = useState(() => new Workload());
  const nextId = useRef(1);
  const turn = useRef(0);

  const deleteTroubled = useRef(false);

  const refresh = useCallback(async () => {
    const next = await fetchStatus();
    const del = next?.services.find((s) => s.name === 'delete-ms');
    deleteTroubled.current = del !== undefined && (del.state !== 'up' || del.breakers.gateway.state !== 'closed');
    setStatus(next);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const poll = async () => {
      if (!document.hidden) await refresh();
      if (!stopped) timer = setTimeout(poll, STATUS_INTERVAL);
    };
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [refresh]);

  const draw = useCallback((service: ServiceName, source: Pulse['source'], leg: Leg, ok: boolean) => {
    const id = nextId.current++;
    const duration = isFlash(leg) ? FLASH_MS : LEG_MS;
    setPulses((all) => [...all, { id, service, leg, ok, source }]);
    setTimeout(() => setPulses((all) => all.filter((p) => p.id !== id)), duration);
    // A flash marks a spot, so the next leg does not wait for it.
    return isFlash(leg) ? Promise.resolve() : wait(duration);
  }, []);

  const animate: Animate = useCallback(async (service, source, outcome) => {
    const early = await Promise.race([outcome, wait(BLOCKED_WAIT_MS)]);
    if (early?.stoppedAt !== 'gateway') await draw(service, source, 'to-service', true);

    const result = await outcome;
    (async () => {
      for (const leg of legsFromService(result)) await draw(service, source, leg, leg === 'to-database' || result.ok);
    })();
  }, [draw]);

  const send = useCallback(async (op: Operation) => {
    const id = nextId.current++;
    setRequests((all) => [{ ...op, id, result: null }, ...all].slice(0, HISTORY));

    const call = callApi(op.method, op.path, op.body);
    await animate(op.service, 'traffic', call.then(outcomeOf));
    const res = await call;
    workload.record(op, res);

    const { ok } = outcomeOf(res);
    const error = ok ? null : res.status === 0 ? 'The gateway is unreachable' : ((res.body as { error?: string } | null)?.error ?? 'Request failed');
    setRequests((all) => all.map((r) => (r.id === id ? { ...r, result: { status: res.status, ms: res.ms, ok, error } } : r)));
  }, [animate, workload]);

  const sendTo = useCallback((service: ServiceName) => {
    const op = workload.build(service);
    if (op) send(op);
  }, [send, workload]);

  useEffect(() => {
    if (!traffic) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      const op = workload.next(turn.current++, deleteTroubled.current);
      if (op) send(op);
    }, TRAFFIC_INTERVAL);
    return () => clearInterval(timer);
  }, [traffic, send, workload]);

  const applyFault = useCallback(async (services: string[], mode: FaultMode) => {
    const results = await Promise.all(services.map((s) => setFault(s, mode)));
    await refresh();
    return results.every((r) => r.status === 200);
  }, [refresh]);

  return { status, animate, requests, pulses, traffic, setTraffic, sendTo, applyFault };
}
