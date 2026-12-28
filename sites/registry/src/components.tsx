import { useState, type FormEvent, type ReactNode } from 'react';
import { errorOf, findPerson, type ApiResult, type Person } from './api.ts';
import placeholder from './assets/placeholder-photo.jpg';
import { LAB_URL } from './links.ts';
import { shrinkPhoto } from './photo.ts';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function IdNumberInput({ required = true }: { required?: boolean }) {
  return (
    <input name="idNumber" inputMode="numeric" pattern="[1-9][0-9]{0,9}" maxLength={10} title="Up to 10 digits" placeholder="Document number" required={required} />
  );
}

/** Shows what happened and links to the same request in the lab. */
export function Outcome({ result, success }: { result: ApiResult | null; success?: string }) {
  if (!result) return null;
  const ok = result.status >= 200 && result.status < 300;
  if (ok && !success) return null;
  return (
    <div className="outcome" data-ok={ok} role="status">
      <strong>{ok ? success : errorOf(result)}</strong>
      {result.requestId && <a href={`${LAB_URL}/?request=${result.requestId}`} target="lab">See request {result.requestId} in the lab</a>}
    </div>
  );
}

/** Looks a person up by document number. Used by the find, modify and delete pages. */
export function PersonSearch({ onResult }: { onResult: (person: Person | null, result: ApiResult) => void }) {
  const [busy, setBusy] = useState(false);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const idNumber = String(new FormData(event.currentTarget).get('idNumber'));
    setBusy(true);
    const result = await findPerson(idNumber);
    setBusy(false);
    onResult(result.status === 200 ? (result.body as Person) : null, result);
  }

  return (
    <form className="search" onSubmit={search}>
      <Field label="Document number"><IdNumberInput /></Field>
      <button disabled={busy}>{busy ? 'Searching' : 'Search'}</button>
    </form>
  );
}

const dateOnly = (iso?: string) => iso?.slice(0, 10);

export function PersonDetails({ person, children }: { person: Person; children?: ReactNode }) {
  const rows: [string, ReactNode][] = [
    ['Document', [person.idType, person.idNumber].filter(Boolean).join(' ')],
    ['Name', [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ')],
    ['Birth date', dateOnly(person.birthDate)],
    ['Gender', person.gender],
    ['Email', person.email],
    ['Phone', person.phone],
  ];
  return (
    <div className="card details">
      <dl>
        {rows.filter(([, value]) => value).map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <img className="photo" src={person.photo ?? placeholder} alt={person.photo ? `Photo of ${person.firstName}` : ''} />
      {children}
    </div>
  );
}

const NAME = { pattern: "[\\p{L}][\\p{L} '\\-]*", title: 'Letters only', maxLength: 60 };

interface PersonFormProps {
  initial?: Partial<Person>;
  /** The document number identifies the person, so it cannot be changed later. */
  editing?: boolean;
  submitLabel: string;
  busy: boolean;
  onSubmit: (person: Person) => void;
  children?: ReactNode;
}

export function PersonForm({ initial = {}, editing = false, submitLabel, busy, onSubmit, children }: PersonFormProps) {
  const [photo, setPhoto] = useState(initial.photo);
  const [photoError, setPhotoError] = useState(false);

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    try {
      setPhoto(await shrinkPhoto(file));
      setPhotoError(false);
    } catch {
      setPhotoError(true);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { idNumber, photoFile: _, ...fields } = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    onSubmit({ ...fields, idNumber: editing ? initial.idNumber! : Number(idNumber), ...(photo && { photo }) } as Person);
  }

  return (
    <form className="card person-form" onSubmit={submit}>
      <Field label="Document type">
        <select name="idType" defaultValue={initial.idType}>
          <option>Identity Card</option>
          <option>Cedula</option>
        </select>
      </Field>
      <Field label="Document number">
        {editing ? <output>{initial.idNumber}</output> : (
          <input name="idNumber" inputMode="numeric" pattern="[1-9][0-9]{0,9}" maxLength={10} title="Up to 10 digits" defaultValue={initial.idNumber} required />
        )}
      </Field>
      <Field label="First name"><input name="firstName" {...NAME} defaultValue={initial.firstName} required /></Field>
      <Field label="Second name (optional)"><input name="middleName" {...NAME} defaultValue={initial.middleName} /></Field>
      <Field label="Last name"><input name="lastName" {...NAME} defaultValue={initial.lastName} required /></Field>
      <Field label="Birth date">
        <input name="birthDate" type="date" min="1900-01-01" max={new Date().toLocaleDateString('en-CA')} defaultValue={dateOnly(initial.birthDate)} required />
      </Field>
      <Field label="Gender">
        <select name="gender" defaultValue={initial.gender}>
          <option>Male</option>
          <option>Female</option>
          <option>Non binary</option>
          <option>I prefer not to say</option>
        </select>
      </Field>
      <Field label="Email"><input name="email" type="email" defaultValue={initial.email} required /></Field>
      <Field label="Phone"><input name="phone" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} title="10 digits" defaultValue={initial.phone} required /></Field>
      <Field label="Photo (optional)">
        <span>
          <input name="photoFile" type="file" accept="image/*" onChange={(e) => choosePhoto(e.target.files?.[0])} />
          {photoError && <small>That file could not be read as an image.</small>}
        </span>
      </Field>
      <div className="form-end">
        <div className="buttons">
          <button disabled={busy}>{busy ? 'Sending' : submitLabel}</button>
          {children}
        </div>
        <img className="photo" src={photo ?? placeholder} alt="" />
      </div>
    </form>
  );
}
