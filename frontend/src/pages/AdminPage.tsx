import { useState, type FormEvent } from 'react';
import { useBooking } from '../booking-context';
import { errorText, ErrorMessage, names } from '../components';
import type { Attraction, City, DemoData, NamedRecord } from '../model';

const labels = { cities: 'Gradovi', amenities: 'Sadržaji', categories: 'Kategorije', attractions: 'Atrakcije' };
type Resource = keyof typeof labels;

function referenceCount(data: DemoData, resource: Resource, id: string) {
  if (resource === 'cities') return data.apartments.filter((item) => item.cityId === id).length
    + data.attractions.filter((item) => item.cityId === id).length;
  if (resource === 'amenities') return data.apartments.filter((item) => item.amenityIds.includes(id)).length;
  if (resource === 'categories') return data.attractions.filter((item) => item.categoryId === id).length;
  return data.apartments.filter((item) => item.near.some((link) => link.attractionId === id)).length;
}

export default function AdminPage() {
  const [resource, setResource] = useState<Resource>('cities');

  return <>
    <h1>Šifarnici</h1>
    <nav aria-label="Šifarnici">
      {(Object.keys(labels) as Resource[]).map((key) =>
        <button key={key} aria-pressed={resource === key} onClick={() => setResource(key)}>{labels[key]}</button>,
      )}
    </nav>
    <Catalog key={resource} resource={resource} />
  </>;
}

function Catalog({ resource }: { resource: Resource }) {
  const { data, update } = useBooking();
  const [filter, setFilter] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [error, setError] = useState('');
  const selected = data[resource].find((item) => item.id === selectedId);
  const city = resource === 'cities' ? selected as City | undefined : undefined;
  const attraction = resource === 'attractions' ? selected as Attraction | undefined : undefined;
  const entries = data[resource].filter((item) => item.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase()));

  function write(form: FormData) {
    const id = selected?.id || crypto.randomUUID();
    const name = String(form.get('name')).trim();
    if (name.length < 2) throw new Error('Unesi naziv od najmanje dva znaka.');
    update((draft) => {
      if (draft[resource].some((item) => item.id !== id && item.name.toLocaleLowerCase() === name.toLocaleLowerCase()
        && (resource !== 'attractions' || (item as Attraction).cityId === form.get('cityId')))) {
        throw new Error('Zapis sa tim nazivom već postoji.');
      }
      if (resource === 'cities') {
        const countryCode = String(form.get('countryCode')).toUpperCase();
        const zone = String(form.get('zone')).trim();
        new Intl.DateTimeFormat('sr', { timeZone: zone });
        if (city && city.zone !== zone && referenceCount(draft, resource, id)) throw new Error('Grad je u upotrebi. Promena zone nije dozvoljena.');
        replace(draft.cities, { id, name, countryCode, zone });
      } else if (resource === 'attractions') {
        const cityId = String(form.get('cityId'));
        const categoryId = String(form.get('categoryId'));
        const description = String(form.get('description')).trim();
        if (!description || !draft.cities.some((item) => item.id === cityId) || !draft.categories.some((item) => item.id === categoryId)) {
          throw new Error('Unesi opis i izaberi postojeći grad i kategoriju.');
        }
        if (attraction && attraction.cityId !== cityId && referenceCount(draft, resource, id)) {
          throw new Error('Atrakcija je povezana sa oglasom. Promena grada nije dozvoljena.');
        }
        replace(draft.attractions, { id, name, cityId, categoryId, description });
      } else {
        replace(draft[resource], { id, name });
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      write(new FormData(event.currentTarget));
      event.currentTarget.reset();
      setSelectedId('');
      setError('');
    } catch (failure) {
      setError(failure instanceof RangeError ? 'Unesi ispravnu vremensku zonu, npr. Europe/Belgrade.' : errorText(failure));
    }
  }

  function remove(item: NamedRecord) {
    if (!window.confirm('Obrisati zapis ' + item.name + '?')) return;
    try {
      update((draft) => {
        const count = referenceCount(draft, resource, item.id);
        if (count) throw new Error('Broj veza koje sprečavaju brisanje: ' + count + '.');
        const rows = draft[resource];
        const index = rows.findIndex((row) => row.id === item.id);
        if (index >= 0) rows.splice(index, 1);
      });
      if (selectedId === item.id) setSelectedId('');
      setError('');
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  return <>
    <h2>{labels[resource]}</h2>
    <label>Pretraga po nazivu<input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} /></label>
    <div className="table-wrap"><table>
      <thead><tr><th>Naziv</th><th>Akcije</th></tr></thead>
      <tbody>{entries.length === 0 && <tr><td colSpan={2}>Nema rezultata.</td></tr>}
        {entries.map((item) => <tr key={item.id}>
          <td>{item.name}{'cityId' in item && <> · {names([String(item.cityId)], data.cities)}</>}</td>
          <td className="actions">
            <button onClick={() => { setSelectedId(item.id); setError(''); }}>Izmeni</button>
            <button onClick={() => remove(item)}>Obriši</button>
          </td>
        </tr>)}
      </tbody>
    </table></div>
    <h2>{selected ? 'Izmena zapisa' : 'Novi zapis'}</h2>
    <ErrorMessage message={error} />
    <form className="panel narrow" key={selectedId} onSubmit={submit}>
      <label>Naziv<input name="name" minLength={2} maxLength={100} defaultValue={selected?.name} required /></label>
      {resource === 'cities' && <>
        <label>Oznaka države<input name="countryCode" pattern="[A-Za-z]{2}" defaultValue={city?.countryCode ?? 'RS'} required /></label>
        <label>Vremenska zona<input name="zone" defaultValue={city?.zone ?? 'Europe/Belgrade'} required /></label>
      </>}
      {resource === 'attractions' && <>
        <label>Opis<textarea name="description" maxLength={2000} defaultValue={attraction?.description} required /></label>
        <label>Grad<select name="cityId" defaultValue={attraction?.cityId || ''} required>
          <option value="">Izaberi grad</option>
          {data.cities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Kategorija<select name="categoryId" defaultValue={attraction?.categoryId || ''} required>
          <option value="">Izaberi kategoriju</option>
          {data.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
      </>}
      <div className="actions">
        <button>Sačuvaj zapis</button>
        {selected && <button type="button" onClick={() => setSelectedId('')}>Odustani</button>}
      </div>
    </form>
  </>;
}

function replace<T extends NamedRecord>(records: T[], record: T) {
  const index = records.findIndex((item) => item.id === record.id);
  if (index < 0) records.push(record);
  else records[index] = record;
}
