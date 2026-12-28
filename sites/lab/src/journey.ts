import type { TrackedRequest } from './tracker.ts';

/** The part of the system where a request got stuck. */
export type StoppedAt = 'gateway' | 'service' | 'database-breaker' | 'database';

export interface Outcome {
  ok: boolean;
  /** null when the request made the whole trip, whatever the answer was. */
  stoppedAt: StoppedAt | null;
}

/** Moves of a dot along a line, and flashes at the place where a request got stuck. */
export type Leg =
  | 'to-service' | 'to-database' | 'from-database' | 'answer'
  | 'stop-gateway' | 'stop-service' | 'stop-breaker' | 'stop-database';

export const isFlash = (leg: Leg) => leg.startsWith('stop-');

/**
 * What to draw once a request has arrived at its service. An answer only travels back
 * from a part that really gave one: a dead service sends nothing, while a service with
 * a stuck database still sends an error.
 */
export function legsFromService({ stoppedAt }: Outcome): Leg[] {
  switch (stoppedAt) {
    case 'gateway': return ['stop-gateway'];
    case 'service': return ['stop-service'];
    case 'database-breaker': return ['stop-breaker', 'answer'];
    case 'database': return ['to-database', 'stop-database', 'answer'];
    case null: return ['to-database', 'from-database', 'answer'];
  }
}

/** The outcome of a request made on the registry site. */
export function outcomeOf({ status, breaker, answer, steps }: TrackedRequest): Outcome {
  const ok = status !== null && status < 400;
  if (ok) return { ok, stoppedAt: null };
  if (breaker === 'blocked') return { ok, stoppedAt: 'gateway' };
  if (answer !== 'answered') return { ok, stoppedAt: 'service' };
  const outcome = steps?.at(-1)?.outcome;
  if (outcome === 'blocked') return { ok, stoppedAt: 'database-breaker' };
  if (outcome === 'timeout' || outcome === 'failed') return { ok, stoppedAt: 'database' };
  return { ok, stoppedAt: null };
}
