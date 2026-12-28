export class CircuitOpenError extends Error {
  constructor(retryInMs) {
    super('Circuit breaker is open');
    this.name = 'CircuitOpenError';
    this.retryInMs = retryInMs;
  }
}

/**
 * closed:    calls go through; consecutive failures are counted
 * open:      calls are rejected without being made, for openMs
 * half-open: one trial call goes through; it closes the breaker or opens it again
 */
export class CircuitBreaker {
  #state = 'closed';
  #failures = 0;
  #openedAt = 0;
  // Changes with every state change, so a call that started earlier cannot affect the new state.
  #era = 0;

  /** isFailure decides which errors mean the dependency is unhealthy, rather than the request being wrong. */
  constructor({ failureThreshold = 3, openMs = 5000, isFailure = () => true, now = Date.now } = {}) {
    Object.assign(this, { failureThreshold, openMs, isFailure, now });
  }

  async run(call) {
    if (this.#state === 'open' && this.#retryInMs() === 0) {
      this.#enter('half-open');
    } else if (this.#state !== 'closed') {
      throw new CircuitOpenError(this.#retryInMs());
    }

    const era = this.#era;
    try {
      const result = await call();
      if (era === this.#era) this.#enter('closed');
      return result;
    } catch (err) {
      if (era === this.#era) {
        if (this.isFailure(err)) this.#recordFailure();
        else this.#enter('closed');
      }
      throw err;
    }
  }

  snapshot() {
    const retryInMs = this.#retryInMs();
    return {
      // Once the wait is over, the next call is a trial even though none has arrived yet.
      state: this.#state === 'open' && retryInMs === 0 ? 'half-open' : this.#state,
      failures: this.#failures,
      failureThreshold: this.failureThreshold,
      retryInMs,
    };
  }

  #retryInMs() {
    return this.#state === 'open' ? Math.max(0, this.#openedAt + this.openMs - this.now()) : 0;
  }

  #recordFailure() {
    this.#failures += 1;
    if (this.#state === 'half-open' || this.#failures >= this.failureThreshold) {
      this.#openedAt = this.now();
      this.#enter('open');
    }
  }

  #enter(state) {
    if (state === 'closed') this.#failures = 0;
    if (state === this.#state) return;
    this.#state = state;
    this.#era += 1;
  }
}
