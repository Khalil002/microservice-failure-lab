export class UpstreamError extends Error {
  constructor(service, reason) {
    super(reason === 'timeout' ? `${service} did not answer in time` : `${service} is unreachable`);
    this.reason = reason;
    this.status = reason === 'timeout' ? 504 : 503;
  }
}

/** Calls a service and returns { status, body, steps }. Throws UpstreamError if no complete answer arrives. */
export async function callService(service, path, { method = 'GET', body, timeoutMs }) {
  // fetch does not allow a body on GET, so one sent by a client is dropped.
  const sendsBody = body !== undefined && method !== 'GET' && method !== 'HEAD';
  // Built outside the try, so an invalid request is never blamed on the service.
  const request = new Request(service.url + path, {
    method,
    headers: sendsBody ? { 'content-type': 'application/json' } : {},
    body: sendsBody ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });

  try {
    const res = await fetch(request);
    const steps = JSON.parse(res.headers.get('x-lab-steps') ?? '[]');
    return { status: res.status, body: await res.json(), steps };
  } catch (err) {
    throw new UpstreamError(service.name, err.name === 'TimeoutError' ? 'timeout' : 'unreachable');
  }
}
