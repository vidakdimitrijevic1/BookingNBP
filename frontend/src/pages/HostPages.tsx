import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { blockOnDay, deleteApartment, deleteBlock, saveApartment, saveBlock, stateOnDay } from '../api/demo';
import { useBooking } from '../booking-context';
import { ErrorMessage, errorText, names, RangeFields, readDates } from '../components';
import { addDays, formatDate, price, todayIn } from '../dates';
import type { Apartment, ApartmentDraft, Block, NearAttraction } from '../model';

export function HostPage() {
  const { data, session, update } = useBooking();
  const [error, setError] = useState('');
  const hostId = session!.user.id;
  const offers = data.apartments.filter((item) => item.hostId === hostId);

  function remove(offer: Apartment) {
    if (!window.confirm('Obrisati oglas ' + offer.name + '?')) return;
    try {
      update((draft) => deleteApartment(draft, offer.id, hostId));
      setError('');
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  return <>
    <h1>Moji oglasi</h1>
    <p><Link to="/host/new">Dodaj apartman</Link></p>
    <ErrorMessage message={error} />
    {offers.length === 0 ? <p>Još nemaš oglase.</p> : <div className="table-wrap"><table>
      <thead><tr><th>Apartman</th><th>Grad</th><th>Cena po noći</th><th>Akcije</th></tr></thead>
      <tbody>{offers.map((item) => <tr key={item.id}>
        <td>{item.name}</td><td>{names([item.cityId], data.cities)}</td><td>{price(item.priceCents)}</td>
        <td className="actions">
          <Link to={'/host/' + item.id + '/edit'}>Izmeni</Link>
          <Link to={'/host/' + item.id + '/calendar'}>Kalendar</Link>
          <button onClick={() => remove(item)}>Obriši</button>
        </td>
      </tr>)}</tbody>
    </table></div>}
  </>;
}

export function ApartmentPage() {
  const { id } = useParams();
  const { data, session } = useBooking();
  const item = data.apartments.find((offer) => offer.id === id && offer.hostId === session?.user.id);
  if (id && !item) return <p>Oglas nije pronađen. <Link to="/host">Moji oglasi</Link></p>;
  return <ApartmentForm key={id || 'new'} item={item} />;
}

function ApartmentForm({ item }: { item?: Apartment }) {
  const { data, session, update } = useBooking();
  const navigate = useNavigate();
  const [cityId, setCityId] = useState(item?.cityId || data.cities[0]?.id || '');
  const [near, setNear] = useState<NearAttraction[]>(item?.near || []);
  const [error, setError] = useState('');
  const attractions = data.attractions.filter((attraction) => attraction.cityId === cityId);

  function editNear(index: number, change: Partial<NearAttraction>) {
    setNear(near.map((row, position) => position === index ? { ...row, ...change } : row));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const imageKey = String(form.get('image')).trim();
    const draft: ApartmentDraft = {
      cityId,
      name: String(form.get('name')).trim(),
      description: String(form.get('description')).trim(),
      address: String(form.get('address')).trim(),
      capacity: Number(form.get('capacity')),
      priceCents: Math.round(Number(form.get('price')) * 100),
      amenityIds: form.getAll('amenityIds').map(String),
      near,
      imageKey: imageKey || undefined,
    };
    try {
      if (imageKey && !/^https?:\/\//i.test(imageKey)) throw new Error('Adresa fotografije treba da počne sa http:// ili https://.');
      if (draft.amenityIds.length > 50 || near.length > 50) throw new Error('Dozvoljeno je do 50 sadržaja i 50 atrakcija.');
      update((store) => saveApartment(store, draft, session!.user.id, item));
      navigate('/host');
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  return <>
    <Link to="/host">Moji oglasi</Link>
    <h1>{item ? 'Izmena apartmana' : 'Novi apartman'}</h1>
    <form className="panel" onSubmit={submit}>
      <div className="fields">
        <label>Naziv<input name="name" minLength={2} maxLength={100} defaultValue={item?.name} required /></label>
        <label>Adresa<input name="address" minLength={3} maxLength={160} defaultValue={item?.address} required /></label>
        <label>Grad<select value={cityId} onChange={(event) => { setCityId(event.target.value); setNear([]); }} required>
          <option value="">Izaberi grad</option>
          {data.cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
        </select></label>
        <label>Cena po noći (€)<input name="price" type="number" min=".01" max="10000" step=".01"
          defaultValue={item ? item.priceCents / 100 : ''} required /></label>
        <label>Kapacitet<input name="capacity" type="number" min="1" max="20" defaultValue={item?.capacity ?? 2} required /></label>
        <label>URL fotografije<input name="image" type="url" defaultValue={item?.imageKey} /></label>
      </div>
      <label>Opis<textarea name="description" rows={4} maxLength={2000} defaultValue={item?.description} required /></label>
      <fieldset><legend>Sadržaji</legend><div className="checks">
        {data.amenities.map((entry) => <label key={entry.id}>
          <input name="amenityIds" type="checkbox" value={entry.id} defaultChecked={item?.amenityIds.includes(entry.id)} />
          {entry.name}
        </label>)}
      </div></fieldset>
      <fieldset><legend>Atrakcije</legend>
        {near.map((row, index) => <div className="fields" key={index}>
          <label>Atrakcija<select value={row.attractionId} onChange={(event) => editNear(index, { attractionId: event.target.value })} required>
            <option value="">Izaberi atrakciju</option>
            {attractions.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
          </select></label>
          <label>Udaljenost (m)<input type="number" min="0" max="50000" value={row.distanceMeters}
            onChange={(event) => editNear(index, { distanceMeters: event.target.valueAsNumber })} required /></label>
          <button type="button" onClick={() => setNear(near.filter((_, position) => position !== index))}>Ukloni</button>
        </div>)}
        <button type="button" disabled={!attractions.length || near.length >= 50}
          onClick={() => setNear([...near, { attractionId: '', distanceMeters: 0 }])}>Dodaj atrakciju</button>
      </fieldset>
      <ErrorMessage message={error} />
      <button>Sačuvaj oglas</button>
    </form>
  </>;
}

export function CalendarPage() {
  const { id } = useParams();
  const { data, session, update } = useBooking();
  const offer = data.apartments.find((item) => item.id === id && item.hostId === session?.user.id);
  const today = todayIn(offer?.zone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(addDays(today, 1));
  const [editing, setEditing] = useState<Block>();
  const [error, setError] = useState('');
  if (!offer) return <p>Kalendar nije pronađen. <Link to="/host">Moji oglasi</Link></p>;

  const apartmentId = offer.id;
  const hostId = session!.user.id;
  const end = addDays(today, 365);
  const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  const days = Array.from({ length: daysInMonth }, (_, index) => addDays(month + '-01', index));
  const range = editing || { from: selectedDate, to: addDays(selectedDate, 1) };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const fields = readDates(new FormData(event.currentTarget));
      update((draft) => saveBlock(draft, apartmentId, fields, hostId, editing?.id));
      setEditing(undefined);
      setSelectedDate(fields.from);
      setError('');
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  function remove(block: Block) {
    if (!window.confirm('Ukloniti blokadu?')) return;
    try {
      update((draft) => deleteBlock(draft, apartmentId, block.id, hostId));
      setEditing(undefined);
      setError('');
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  return <>
    <Link to="/host">Moji oglasi</Link>
    <h1>Kalendar · {offer.name}</h1>
    <label>Mesec<input type="month" value={month} min={today.slice(0, 7)} max={end.slice(0, 7)}
      onChange={(event) => {
        const value = event.target.value;
        if (value && value >= today.slice(0, 7) && value <= end.slice(0, 7)) setMonth(value);
      }} /></label>
    <div className="table-wrap"><table>
      <thead><tr><th>Datum</th><th>Stanje</th><th>Akcija</th></tr></thead>
      <tbody>{days.map((date) => {
        const state = stateOnDay(data, apartmentId, date);
        const block = blockOnDay(data, apartmentId, date);
        return <tr key={date}>
          <td>{formatDate(date)}</td><td>{state}</td>
          <td>
            {block && <button type="button" onClick={() => setEditing(block)}>Otvori blokadu</button>}
            {!block && state === 'Slobodno' && date > today && date < end &&
              <button type="button" onClick={() => { setEditing(undefined); setSelectedDate(date); }}>Izaberi datum</button>}
          </td>
        </tr>;
      })}</tbody>
    </table></div>
    <h2>{editing ? 'Uređivanje blokade' : 'Nova blokada'}</h2>
    <ErrorMessage message={error} />
    {editing && editing.from <= today ? <p>Blokada je počela. Možeš da je ukloniš.</p> :
      <form className="panel" onSubmit={submit} key={editing?.id || selectedDate}>
        <div className="fields"><RangeFields range={range} zone={offer.zone} /></div>
        <button>{editing ? 'Sačuvaj izmenu' : 'Blokiraj period'}</button>
      </form>}
    {editing && <div className="actions">
      <button type="button" onClick={() => remove(editing)}>Ukloni blokadu</button>
      <button type="button" onClick={() => setEditing(undefined)}>Nova blokada</button>
    </div>}
  </>;
}
