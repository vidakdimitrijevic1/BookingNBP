import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { SearchQuery } from '../../../backend/src/common/contracts';
import { defaults, nearest, queryString, readQuery, searchOffers } from '../api/search';
import { useBooking } from '../booking-context';
import { ApartmentPhoto, ErrorMessage, names, RangeFields, readStay } from '../components';
import { nights, price, validRange } from '../dates';
import type { Apartment } from '../model';

export default function SearchPage({ results = false }: { results?: boolean }) {
  const { data } = useBooking();
  const [params] = useSearchParams();
  const firstCity = data.cities[0]?.id || '';
  const query = results ? readQuery(params, firstCity) : defaults(firstCity);
  const found = searchOffers(data, query);
  const searchLink = (next: SearchQuery) => '/search?' + queryString(next);

  return <>
    {results ? <h1>Rezultati pretrage</h1> : <section className="search-intro" aria-labelledby="search-heading">
      <div>
        <h1 id="search-heading">Pronađi svoj <em>sledeći apartman.</em></h1>
        <p>Izaberi grad, datume i broj gostiju.</p>
      </div>
      <img src="/hero-apartman.jpg" alt="" />
    </section>}
    {data.cities.length > 0 ? <SearchForm key={params.toString()} query={query} /> : <p>Šifarnik gradova je prazan.</p>}
    {!results && found.items.length > 0 && <section className="offers-section" aria-labelledby="available-heading">
      <div className="section-heading">
        <h2 id="available-heading">Slobodni apartmani</h2>
        <Link to={searchLink(query)}>Pogledaj sve &rarr;</Link>
      </div>
      <OfferCards offers={found.items.slice(0, 3)} query={query} />
    </section>}
    {results && <section className="offers-section" aria-label="Rezultati">
      <p className="result-count" role="status">Pronađeno apartmana: {found.total}</p>
      {found.total === 0 && <p>Nema apartmana za izabrane kriterijume.
        {' '}<Link to={searchLink({ ...defaults(query.cityId), from: query.from, to: query.to, guests: query.guests })}>
          Ukloni dodatne filtere
        </Link>
      </p>}
      <OfferCards offers={found.items} query={query} />
      {found.pages > 1 && <nav aria-label="Stranice">
        {found.page > 1 && <Link to={searchLink({ ...query, page: found.page - 1 })}>Prethodna</Link>}
        <span>Strana {found.page} od {found.pages}</span>
        {found.page < found.pages && <Link to={searchLink({ ...query, page: found.page + 1 })}>Sledeća</Link>}
      </nav>}
    </section>}
  </>;
}

function OfferCards({ offers, query }: { offers: Apartment[]; query: SearchQuery }) {
  const { data } = useBooking();

  return <div className="offer-grid">
    {offers.map((offer) => {
      const distance = nearest(data, offer, query);
      return <article className="offer" key={offer.id}>
        <div className="offer-image">
          <ApartmentPhoto offer={offer} />
          <span className="available">Slobodno</span>
        </div>
        <div className="offer-description">
          <p>{names([offer.cityId], data.cities)} · Do {offer.capacity} gostiju</p>
          <h3><Link to={'/stay/' + offer.id + '?' + queryString(query)}>{offer.name}</Link></h3>
          {offer.amenityIds.length > 0 && <p>{names(offer.amenityIds, data.amenities)}</p>}
          {distance !== undefined && <p>Do atrakcije: {distance} m</p>}
        </div>
        <div className="offer-price">
          <span><strong>{price(offer.priceCents)}</strong> po noći</span>
          <span>{price(offer.priceCents * nights(query))} ukupno</span>
        </div>
      </article>;
    })}
  </div>;
}

function SearchForm({ query }: { query: SearchQuery }) {
  const { data } = useBooking();
  const navigate = useNavigate();
  const [cityId, setCityId] = useState(data.cities.some((item) => item.id === query.cityId) ? query.cityId : data.cities[0]?.id);
  const [attractionId, setAttractionId] = useState(query.attractionId || '');
  const [categoryId, setCategoryId] = useState(query.categoryId || '');
  const [error, setError] = useState('');
  const filtersSet = query.minCents !== undefined || query.maxCents !== undefined
    || Boolean(query.amenityIds?.length || query.attractionId || query.categoryId || query.sort === 'priceDesc');

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = readStay(form);
    const zone = data.cities.find((item) => item.id === cityId)?.zone;
    const min = String(form.get('minPrice'));
    const max = String(form.get('maxPrice'));
    const minCents = min ? Math.round(Number(min) * 100) : undefined;
    const maxCents = max ? Math.round(Number(max) * 100) : undefined;
    const amenityIds = form.getAll('amenities').map(String);
    if (!cityId || !zone || !validRange(fields, zone)) {
      setError('Izaberi grad i termin od 1 do 30 noći.');
      return;
    }
    if (amenityIds.length > 20) {
      setError('Izaberi najviše 20 sadržaja.');
      return;
    }
    if (minCents !== undefined && maxCents !== undefined && minCents > maxCents) {
      setError('Minimalna cena ne može biti veća od maksimalne.');
      return;
    }
    const distance = form.get('maxMeters');
    const filters: SearchQuery = {
      ...fields, cityId, minCents, maxCents, amenityIds,
      attractionId: attractionId || undefined, categoryId: categoryId || undefined,
      maxMeters: distance ? Number(distance) : undefined,
      sort: form.get('sort') === 'priceDesc' ? 'priceDesc' : 'priceAsc', page: 1,
    };
    setError('');
    navigate('/search?' + queryString(filters));
  }

  return <form onSubmit={search} className="panel search-form">
    <div className="search-top">
      <div className="fields search-fields">
        <label>Grad<select value={cityId} onChange={(event) => { setCityId(event.target.value); setAttractionId(''); }} required>
          {data.cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
        </select></label>
        <RangeFields key={cityId} range={query} zone={data.cities.find((city) => city.id === cityId)?.zone} />
        <label>Broj gostiju<input name="guests" type="number" min="1" max="20" defaultValue={query.guests} required /></label>
      </div>
      <button className="primary-button search-submit">Pretraži</button>
    </div>
    <details className="search-filters" open={filtersSet || undefined} onInvalid={(event) => { event.currentTarget.open = true; }}>
      <summary>Dodatni filteri</summary>
      <div className="fields">
        <label>Najniža cena po noći (€)
          <input name="minPrice" type="number" min="0" max="10000" step="0.01" defaultValue={query.minCents !== undefined ? query.minCents / 100 : ''} />
        </label>
        <label>Najviša cena po noći (€)
          <input name="maxPrice" type="number" min="0" max="10000" step="0.01" defaultValue={query.maxCents !== undefined ? query.maxCents / 100 : ''} />
        </label>
        <label>Kategorija atrakcije<select value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setAttractionId(''); }}>
          <option value="">Sve kategorije</option>
          {data.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Atrakcija<select value={attractionId} onChange={(event) => setAttractionId(event.target.value)}>
          <option value="">Sve atrakcije</option>
          {data.attractions.filter((item) => item.cityId === cityId && (!categoryId || item.categoryId === categoryId))
            .map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Udaljenost (m)<input name="maxMeters" type="number" min="0" max="50000"
          defaultValue={query.maxMeters ?? 1000} disabled={!attractionId && !categoryId} /></label>
        <label>Sortiranje<select name="sort" defaultValue={query.sort}>
          <option value="priceAsc">Od najniže cene</option>
          <option value="priceDesc">Od najviše cene</option>
        </select></label>
      </div>
      <div className="checks">
        {data.amenities.map((item) => <label key={item.id}>
          <input name="amenities" type="checkbox" value={item.id} defaultChecked={query.amenityIds?.includes(item.id)} />
          {item.name}
        </label>)}
      </div>
    </details>
    <ErrorMessage message={error} />
  </form>;
}
