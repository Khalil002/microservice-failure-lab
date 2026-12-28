import { Person, startService } from '@lab/shared';

startService({
  name: 'delete-ms',
  routes: (app, db) => {
    app.delete('/people/:idNumber', async (req, res) => {
      const person = await db.run('Delete person', () => Person.findOneAndDelete({ idNumber: req.params.idNumber }));
      if (!person) return res.status(404).json({ error: 'Person not found' });
      await db.audit('delete', person);
      res.json(person);
    });
  },
});
