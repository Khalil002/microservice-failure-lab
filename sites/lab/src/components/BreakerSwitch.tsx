import type { Breaker } from '../api.ts';

/** A knife switch drawn on the request line it controls. The service card says the same in words. */
export function BreakerSwitch({ breaker }: { breaker: Breaker }) {
  return (
    <svg className="breaker" data-breaker={breaker.state} viewBox="0 0 30 20">
      <circle cx="3" cy="10" r="2.5" />
      <circle cx="27" cy="10" r="2.5" />
      <line x1="3" y1="10" x2="27" y2="10" />
    </svg>
  );
}
