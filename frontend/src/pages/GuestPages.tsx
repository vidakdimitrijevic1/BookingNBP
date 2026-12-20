import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { cancelBooking, confirmHold, createHold, isAvailable, releaseHold, stateOnDay } from '../api/demo';
import { queryString, readQuery, similarOffers } from '../api/search';
import { useBooking } from '../booking-context';
import { ApartmentPhoto, ErrorMessage, errorText, names, RangeFields, readStay, StaySummary } from '../components';
import { addDays, formatDate, nights, price, statusOf, validRange } from '../dates';

export function StayPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { data, session, update } = useBooking();
  const [error, setError] = useState('');
  const [editedForm, setEditedForm] = useState('');
  const offer = data.apartments.find((item) => item.id === id);
  if (!offer) return <p>Oglas nije pronađen. <Link to="/">Nazad na pretragu</Link></p>;

  const query = readQuery(params, offer.cityId);
  const available = isAvailable(data, offer, query);
  const length = validRange(query, offer.zone) ? nights(query) : 0;
  const similar = similarOffers(data, offer, query);
  const currentOffer = offer;
  const formKey = offer.id + location.search;
  const needsCheck = editedForm === formKey;

  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = readStay(new FormData(event.currentTarget));
    if (!validRange(fields, currentOffer.zone)) {
      setError('Izaberi termin od 1 do 30 noći.');
      return;
    }
    setError('');
    setEditedForm('');
    setParams(queryString({ ...query, ...fields }), { replace: true });
  }

  function hold() {
    if (!session) {
      navigate('/login', { state: { from: location.pathname + location.search } });
      return;
    }
    try {
      const hold = update((draft) => createHold(draft, currentOffer.id, currentOffer.version, {
        from: query.from, to: query.to, guests: query.guests,
      }, session.user));
      navigate('/hold/' + hold.id);
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  return <>
    <Link to={'/search?' + queryString(query)}>Nazad na rezultate</Link>
    <h1>{offer.name}</h1>
    <div className="stay-overview">
      <ApartmentPhoto offer={offer} />
      <div className="panel">
        <p>{offer.description}</p>
        <p>Adresa: {offer.address} · {names([offer.cityId], data.cities)} · Kapacitet: {offer.capacity}</p>
        <p>Sadržaji: {names(offer.amenityIds, data.amenities) || 'Nema unetih sadržaja'}</p>
        {offer.near.length > 0 && <>
          <h2>Atrakcije u blizini</h2>
          <ul>{[...offer.near].sort((a, b) => a.distanceMeters - b.distanceMeters).map((item) =>
            <li key={item.attractionId}>{names([item.attractionId], data.attractions)} · {item.distanceMeters} m</li>)}</ul>
        </>}
      </div>
    </div>
    <h2>Dostupnost</h2>
    <form className="panel" key={formKey} onSubmit={check} onChange={() => setEditedForm(formKey)}>
      <div className="fields">
        <RangeFields range={query} zone={offer.zone} />
        <label>Broj gostiju<input name="guests" type="number" min="1" max="20" defaultValue={query.guests} required /></label>
      </div>
      <button>Proveri termin</button>
    </form>
    <p>{needsCheck ? 'Proveri dostupnost za novi termin.' : available ? 'Izabrani termin je slobodan.' : 'Izabrani termin nije dostupan.'}</p>
    <p>{price(offer.priceCents)} po noći {length > 0 && <strong>· Ukupno {price(offer.priceCents * length)}</strong>}</p>
    {length > 0 && <details><summary>Dostupnost po noćima</summary>
      <ul>{Array.from({ length }, (_, index) => {
        const date = addDays(query.from, index);
        return <li key={date}>{formatDate(date)}: {stateOnDay(data, offer.id, date) === 'Slobodno' ? 'Slobodno' : 'Zauzeto'}</li>;
      })}</ul>
    </details>}
    {available && (!session || session.user.role === 'GUEST') &&
      <p><button type="button" className="primary-button" onClick={hold} disabled={needsCheck}>{session ? 'Zadrži termin' : 'Prijavi se za rezervaciju'}</button></p>}
    <ErrorMessage message={error} />
    <h2>Slični apartmani</h2>
    {similar.length === 0 ? <p>Nema sličnih dostupnih apartmana.</p> : <ul>
      {similar.map(({ item, sharedAmenities, sharedAttractions }) => <li key={item.id}>
        <Link to={'/stay/' + item.id + '?' + queryString(query)}>{item.name}</Link>
        {' · '}{names(sharedAmenities, data.amenities)}
        {sharedAttractions.length > 0 && <> · Blizu: {names(sharedAttractions, data.attractions)}</>}
      </li>)}
    </ul>}
  </>;
}

export function HoldPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data, session, update } = useBooking();
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const guestId = session?.user.id || '';
  const hold = data.holds.find((item) => item.id === id && item.guestId === guestId);
  const booking = data.bookings.find((item) => item.id === id && item.guestId === guestId);
  const seconds = hold ? Math.max(0, Math.ceil((hold.expiresAt - now) / 1000)) : 0;

  if (booking) return <p>Rezervacija je potvrđena. <Link to={'/me/' + booking.id}>Prikaži rezervaciju</Link></p>;
  if (!hold) return <p>Termin nije pronađen ili je istekao. <Link to="/">Nazad na pretragu</Link></p>;
  const { apartmentId, from, to, guests } = hold;

  function confirm() {
    try {
      const result = update((draft) => confirmHold(draft, id, guestId));
      navigate('/me/' + result.id, { replace: true });
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  function release() {
    try {
      update((draft) => releaseHold(draft, id, guestId));
      const params = new URLSearchParams({ from, to, guests: String(guests) });
      navigate('/stay/' + apartmentId + '?' + params, { replace: true });
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  return <>
    <h1>Potvrda boravka</h1>
    <h2>{hold.name}</h2>
    <StaySummary {...hold} />
    <p>{price(hold.unitCents)} po noći</p>
    {seconds > 0 ? <p>Preostalo vreme: {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>
      : <p role="status">Vreme za potvrdu je isteklo.</p>}
    <ErrorMessage message={error} />
    <div className="actions">
      <button className="primary-button" onClick={confirm} disabled={seconds === 0}>Potvrdi rezervaciju</button>
      <button onClick={release}>{seconds ? 'Odustani' : 'Nazad na oglas'}</button>
    </div>
  </>;
}

export function ReservationsPage() {
  const { data, session } = useBooking();
  const [filter, setFilter] = useState('');
  const bookings = data.bookings.filter((item) =>
    item.guestId === session?.user.id && (!filter || statusOf(item) === filter),
  ).reverse();

  return <>
    <h1>Moje rezervacije</h1>
    <label>Status<select value={filter} onChange={(event) => setFilter(event.target.value)}>
      <option value="">Sve</option>
      {['Predstojeća', 'U toku', 'Prošla', 'Otkazana'].map((item) => <option key={item}>{item}</option>)}
    </select></label>
    {bookings.length === 0 && <p>Nema rezervacija.</p>}
    {bookings.map((item) => <article className="panel" key={item.id}>
      <h2><Link to={'/me/' + item.id}>{item.name}</Link></h2>
      <StaySummary {...item} />
      <p>{statusOf(item)}</p>
    </article>)}
  </>;
}

export function BookingPage() {
  const { id } = useParams();
  const { data, session, update } = useBooking();
  const [error, setError] = useState('');
  const booking = data.bookings.find((item) => item.id === id && item.guestId === session?.user.id);
  if (!booking) return <p>Rezervacija nije pronađena. <Link to="/me">Moje rezervacije</Link></p>;

  function cancel() {
    if (!window.confirm('Otkazati ovu rezervaciju?')) return;
    try {
      update((draft) => cancelBooking(draft, booking!.id, session!.user.id));
      setError('');
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  return <>
    <Link to="/me">Moje rezervacije</Link>
    <h1>{booking.name}</h1>
    <StaySummary {...booking} />
    <p>Status: {statusOf(booking)}</p>
    {statusOf(booking) === 'Predstojeća' && <button onClick={cancel}>Otkaži rezervaciju</button>}
    <ErrorMessage message={error} />
  </>;
}
