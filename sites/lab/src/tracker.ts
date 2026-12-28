export interface DatabaseStep {
  label: string;
  ms: number;
  outcome: 'ok' | 'rejected' | 'timeout' | 'failed' | 'blocked';
}

/** One request from the registry site, as recorded by the gateway. */
export interface TrackedRequest {
  id: string;
  startedAt: string;
  method: string;
  route: string;
  service: string;
  breaker: 'passed' | 'trial' | 'blocked' | null;
  answer: 'answered' | 'timeout' | 'unreachable' | null;
  steps: DatabaseStep[] | null;
  /** null while the request is in flight. */
  status: number | null;
  ms: number | null;
  error: string | null;
}

export interface TimelineStep {
  place: string;
  text: string;
  tone: 'ok' | 'bad' | 'wait';
  ms?: number;
}

const ACTIONS: Record<string, string> = {
  'POST /people': 'Create person',
  'GET /people': 'List people',
  'GET /people/:idNumber': 'Find person',
  'PATCH /people/:idNumber': 'Modify person',
  'DELETE /people/:idNumber': 'Delete person',
  'GET /logs': 'Read log',
};

export const actionOf = ({ method, route }: TrackedRequest) => ACTIONS[`${method} ${route}`] ?? `${method} ${route}`;
export const succeeded = ({ status }: TrackedRequest) => status !== null && status < 400;

const OUTCOMES: Record<DatabaseStep['outcome'], string> = {
  ok: 'done',
  rejected: 'rejected, because the data is not valid',
  timeout: 'no answer, so the service gave up',
  failed: 'could not connect',
  blocked: 'skipped, because the database breaker is open',
};

/** Tells the story of one request, in the order it happened. */
export function timeline(request: TrackedRequest): TimelineStep[] {
  const { service, breaker, answer, steps, status, ms, error } = request;
  if (status === null) {
    return [
      { place: 'Gateway', text: 'Received the request.', tone: 'ok' },
      { place: service, text: 'Waiting for an answer.', tone: 'wait' },
    ];
  }

  const story: TimelineStep[] = [];
  if (breaker === 'blocked') {
    story.push({ place: 'Gateway', text: `Breaker is open, so ${service} was never called.`, tone: 'bad' });
  } else {
    story.push({ place: 'Gateway', text: breaker === 'trial' ? `Breaker was testing ${service}. This was the test request.` : `Breaker is closed. Passed on to ${service}.`, tone: 'ok' });
    if (answer === 'timeout') story.push({ place: service, text: 'Did not answer in time, so the gateway gave up.', tone: 'bad' });
    if (answer === 'unreachable') story.push({ place: service, text: 'Dropped the connection or is not running.', tone: 'bad' });
    if (answer === 'answered') story.push({ place: service, text: 'Handled the request.', tone: 'ok' });
    for (const step of steps ?? []) {
      story.push({ place: 'MongoDB', text: `${step.label}: ${OUTCOMES[step.outcome]}.`, tone: step.outcome === 'ok' ? 'ok' : 'bad', ms: step.ms });
    }
  }
  story.push({ place: 'Visitor', text: error ? `Got ${status}: ${error}.` : `Got ${status}.`, tone: status < 400 ? 'ok' : 'bad', ms: ms ?? undefined });
  return story;
}
