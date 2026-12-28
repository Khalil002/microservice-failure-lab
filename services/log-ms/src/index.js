import { AuditLog, startService } from '@lab/shared';

startService({
  name: 'log-ms',
  routes: (app, db) => {
    app.get('/logs', async (req, res) => {
      const filter = {};
      if (req.query.idNumber) filter.idNumber = req.query.idNumber;
      if (req.query.action) filter.action = req.query.action;
      if (req.query.sample) filter.sample = req.query.sample === 'true';
      if (req.query.from) filter.createdAt = { ...filter.createdAt, $gte: req.query.from };
      if (req.query.to) filter.createdAt = { ...filter.createdAt, $lt: req.query.to };
      res.json(await db.run('Read audit log', () => AuditLog.find(filter).sort({ createdAt: -1 }).limit(50)));
    });
  },
});
