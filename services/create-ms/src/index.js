import { Person, startService } from '@lab/shared';

startService({
  name: 'create-ms',
  routes: (app, db) => {
    app.post('/people', async (req, res) => {
      const {
        idNumber, idType, firstName, middleName, lastName, birthDate, gender, email, phone, photo, sample,
      } = req.body ?? {};
      const person = await db.run('Save person', () =>
        Person.create({ idNumber, idType, firstName, middleName, lastName, birthDate, gender, email, phone, photo, sample }),
      );
      await db.audit('create', person);
      res.status(201).json(person);
    });
  },
});
