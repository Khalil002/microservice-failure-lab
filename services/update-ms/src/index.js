import { Person, startService } from '@lab/shared';

const EDITABLE = ['idType', 'firstName', 'middleName', 'lastName', 'birthDate', 'gender', 'email', 'phone', 'photo'];

startService({
  name: 'update-ms',
  routes: (app, db) => {
    app.patch('/people/:idNumber', async (req, res) => {
      const changes = Object.fromEntries(Object.entries(req.body ?? {}).filter(([key]) => EDITABLE.includes(key)));
      if (Object.keys(changes).length === 0) {
        return res.status(400).json({ error: `Send at least one of: ${EDITABLE.join(', ')}` });
      }
      const person = await db.run('Update person', () =>
        Person.findOneAndUpdate({ idNumber: req.params.idNumber }, { $set: changes }, {
          returnDocument: 'after',
          runValidators: true,
        }),
      );
      if (!person) return res.status(404).json({ error: 'Person not found' });
      await db.audit('update', person);
      res.json(person);
    });
  },
});
