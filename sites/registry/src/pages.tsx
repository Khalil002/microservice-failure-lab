import { useState, type FormEvent } from 'react';
import { createPerson, deletePerson, readLog, updatePerson, type ApiResult, type LogEntry, type Person } from './api.ts';
import createIcon from './assets/create-icon.png';
import deleteIcon from './assets/delete-icon.png';
import hero from './assets/hero-img.png';
import searchIcon from './assets/search-icon.png';
import updateIcon from './assets/update-icon.png';
import { Field, IdNumberInput, Outcome, PersonDetails, PersonForm, PersonSearch } from './components.tsx';

const FEATURES = [
  { href: '#/create', icon: createIcon, title: 'Create', text: 'Record a new person with their details and photo.' },
  { href: '#/modify', icon: updateIcon, title: 'Update', text: 'Keep a person’s details up to date.' },
  { href: '#/delete', icon: deleteIcon, title: 'Delete', text: 'Remove records that are wrong or no longer needed.' },
  { href: '#/find', icon: searchIcon, title: 'Find', text: 'Look a person up by document number.' },
];

export function Home() {
  return (
    <>
      <section className="hero">
        <div>
          <h1>Simplify your data</h1>
          <p>Managing your data has never been easier</p>
        </div>
        <img src={hero} alt="" />
      </section>
      <section className="features">
        {FEATURES.map(({ href, icon, title, text }) => (
          <a key={href} href={href}>
            <img src={icon} alt="" />
            <h2>{title}</h2>
            <p>{text}</p>
          </a>
        ))}
      </section>
    </>
  );
}

function examplePerson(): Person {
  return {
    idType: 'Cedula',
    idNumber: 1_000_000 + Math.floor(Math.random() * 98_000_000),
    firstName: 'Ana',
    middleName: 'Lucía',
    lastName: 'Example',
    birthDate: '1994-05-17',
    gender: 'Female',
    email: 'ana@example.com',
    phone: '3005550123',
  };
}

export function CreatePage() {
  // A new key remounts the form, which is how it is filled in or cleared.
  const [form, setForm] = useState<{ key: number; initial?: Person }>({ key: 0 });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ApiResult | null>(null);

  const reset = (initial?: Person) => {
    setForm(({ key }) => ({ key: key + 1, initial }));
    setResult(null);
  };

  async function submit(person: Person) {
    setBusy(true);
    setResult(await createPerson(person));
    setBusy(false);
  }

  const created = result?.status === 201 ? (result.body as Person) : null;
  return (
    <>
      <h1>Create Person</h1>
      <p className="hint">This is a demo, so please don’t enter real personal data.</p>
      <PersonForm key={form.key} initial={form.initial} submitLabel="Create" busy={busy} onSubmit={submit}>
        <button type="button" className="secondary" onClick={() => reset(examplePerson())}>Use example</button>
        <button type="button" className="secondary" onClick={() => reset()}>Clear</button>
      </PersonForm>
      <Outcome result={result} success={created ? `Created person ${created.idNumber}` : undefined} />
    </>
  );
}

export function FindPage() {
  const [found, setFound] = useState<{ person: Person | null; result: ApiResult } | null>(null);
  return (
    <>
      <h1>Find Person</h1>
      <PersonSearch onResult={(person, result) => setFound({ person, result })} />
      <Outcome result={found?.result ?? null} success="Person found" />
      {found?.person && <PersonDetails person={found.person} />}
    </>
  );
}

export function ModifyPage() {
  const [person, setPerson] = useState<Person | null>(null);
  const [searches, setSearches] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ApiResult | null>(null);

  async function submit({ idNumber, ...changes }: Person) {
    setBusy(true);
    setResult(await updatePerson(idNumber, changes));
    setBusy(false);
  }

  return (
    <>
      <h1>Modify Person</h1>
      <PersonSearch
        onResult={(found, searchResult) => {
          setPerson(found);
          setSearches((n) => n + 1);
          setResult(found ? null : searchResult);
        }}
      />
      {person && <PersonForm key={searches} initial={person} editing submitLabel="Save" busy={busy} onSubmit={submit} />}
      <Outcome result={result} success="Changes saved" />
    </>
  );
}

export function DeletePage() {
  const [person, setPerson] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ApiResult | null>(null);

  async function remove() {
    setBusy(true);
    const deleted = await deletePerson(person!.idNumber);
    setBusy(false);
    setResult(deleted);
    if (deleted.status === 200) setPerson(null);
  }

  return (
    <>
      <h1>Delete Person</h1>
      <PersonSearch
        onResult={(found, searchResult) => {
          setPerson(found);
          setResult(found ? null : searchResult);
        }}
      />
      {person && (
        <PersonDetails person={person}>
          <button type="button" className="danger" disabled={busy} onClick={remove}>
            {busy ? 'Deleting' : `Delete ${person.firstName} permanently`}
          </button>
        </PersonDetails>
      )}
      <Outcome result={result} success="Person deleted" />
    </>
  );
}

export function LogPage() {
  const [result, setResult] = useState<ApiResult | null>(null);
  const [busy, setBusy] = useState(false);
  const entries = result?.status === 200 ? (result.body as LogEntry[]) : null;

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { idNumber, action, date } = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true);
    setResult(await readLog({ idNumber, action, date }));
    setBusy(false);
  }

  return (
    <>
      <h1>Log</h1>
      <form className="search" onSubmit={search}>
        <Field label="Document number"><IdNumberInput required={false} /></Field>
        <Field label="Date"><input name="date" type="date" /></Field>
        <Field label="Action">
          <select name="action">
            <option value="">Any</option>
            <option value="create">Create</option>
            <option value="read">Read</option>
            <option value="update">Update</option>
            <option value="delete">Delete</option>
          </select>
        </Field>
        <button disabled={busy}>{busy ? 'Searching' : 'Search'}</button>
      </form>
      <Outcome result={result} />
      {entries?.length === 0 && <p className="hint">No entries match. The log keeps one day of activity.</p>}
      {entries && entries.length > 0 && (
        <table>
          <thead><tr><th>Document number</th><th>Action</th><th>Date</th></tr></thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry._id}>
                <td>{entry.idNumber}</td>
                <td className="action">{entry.action}</td>
                <td>{new Date(entry.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
