import { Person, startService } from '@lab/shared';

startService({
  name: 'read-ms',
  routes: (app, db) => {
    app.get('/people', async (req, res) => {
      const filter = req.query.sample ? { sample: req.query.sample === 'true' } : {};
      res.json(await db.run('List people', () => Person.find(filter).select('-photo').sort({ createdAt: -1 }).limit(50)));
    });

    app.get('/people/:idNumber', async (req, res) => {
      const person = await db.run('Find person', () => Person.findOne({ idNumber: req.params.idNumber }));
      if (!person) return res.status(404).json({ error: 'Person not found' });
      await db.audit('read', person);
      res.json(person);
    });
  },
});
