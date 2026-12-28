import { Router } from 'express';

export const FAULT_MODES = ['none', 'slow', 'down', 'db'];

/**
 * Simulates failures inside the process, so the lab never needs access to Docker.
 *   slow: hold every request longer than the gateway is willing to wait
 *   down: drop the connection without answering, as a crashed process would
 *   db:   keep answering, but let every database call hang (see database.js)
 * /__fault is the control channel and keeps working in every mode.
 */
export function faultInjection({ slowMs = 5000 } = {}) {
  const router = Router();
  let mode = 'none';

  router.get('/__fault', (_req, res) => res.json({ mode }));
  router.put('/__fault', (req, res) => {
    if (!FAULT_MODES.includes(req.body?.mode)) {
      return res.status(400).json({ error: `mode must be one of: ${FAULT_MODES.join(', ')}` });
    }
    mode = req.body.mode;
    res.json({ mode });
  });

  router.use((req, res, next) => {
    if (mode === 'down') return req.socket.destroy();
    if (mode === 'slow') {
      const timer = setTimeout(next, slowMs);
      // If the caller gives up, drop the work instead of doing it later.
      res.on('close', () => clearTimeout(timer));
      return;
    }
    next();
  });

  return { router, mode: () => mode };
}
