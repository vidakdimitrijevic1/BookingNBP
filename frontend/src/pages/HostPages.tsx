import { useEffect, useRef, useState, type FormEvent } from "react";

import { Link, useNavigate, useParams } from "react-router-dom";

import {
  listHostAccommodations,
  createAccommodation,
  updateAccommodation,
  deleteAccommodation,
  getCalendar,
  createBlock,
  getBlock,
  updateBlock,
  deleteBlock,
  type HostAccommodation,
  type HostDraft,
} from "../api/host";

import { listCities, loadCatalog } from "../api/catalog";
import { useBooking } from "../booking-context";

import {
  ErrorMessage,
  errorText,
  names,
  RangeFields,
  readDates,
} from "../components";

import { addDays, formatDate, price, todayIn } from "../dates";

import type { City, NearAttraction } from "../model";

import type {
  Block,
  HostCalendar,
  CalendarDay,
} from "../../../backend/src/inventory/blocks/block.types";

type CatalogData = Awaited<ReturnType<typeof loadCatalog>>;

export function HostPage() {
  const { session } = useBooking();
  const token = session?.accessToken;

  const [offers, setOffers] = useState<HostAccommodation[] | null>(null);

  const [cities, setCities] = useState<City[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!token) return;

    let active = true;

    Promise.all([listHostAccommodations(token), listCities()])
      .then(([apartments, cityList]) => {
        if (active) {
          setOffers(apartments);
          setCities(cityList);
        }
      })
      .catch((failure) => {
        if (active) setError(errorText(failure));
      });

    return () => {
      active = false;
    };
  }, [token]);

  async function remove(offer: HostAccommodation) {
    if (!token) return;

    if (!window.confirm("Obrisati oglas " + offer.name + "?")) {
      return;
    }

    setPending(true);
    setError("");

    try {
      await deleteAccommodation(offer.id, offer.version, token);

      setOffers(
        (current) => current?.filter((item) => item.id !== offer.id) ?? [],
      );
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  if (!token) {
    return <Link to="/login">Prijavi se</Link>;
  }

  return (
    <>
      <h1>Moji oglasi</h1>

      <p>
        <Link to="/host/new">Dodaj apartman</Link>
      </p>

      <ErrorMessage message={error} />

      {!offers && !error && <p>Učitavanje oglasa...</p>}

      {offers?.length === 0 && <p>Još nemaš oglase.</p>}

      {offers && offers.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Apartman</th>
                <th>Grad</th>
                <th>Cena po noći</th>
                <th>Akcije</th>
              </tr>
            </thead>

            <tbody>
              {offers.map((item) => (
                <tr key={item.id}>
                  <td>{item.name}</td>
                  <td>{names([item.cityId], cities)}</td>
                  <td>{price(item.priceCents)}</td>

                  <td className="actions">
                    <Link to={"/host/" + item.id + "/edit"}>Izmeni</Link>

                    <Link to={"/host/" + item.id + "/calendar"}>Kalendar</Link>

                    <button disabled={pending} onClick={() => remove(item)}>
                      Obriši
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function ApartmentPage() {
  const { id } = useParams();
  const { session } = useBooking();

  const token = session?.accessToken;

  const [data, setData] = useState<CatalogData | null>(null);

  const [item, setItem] = useState<HostAccommodation | undefined>();

  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;

    let active = true;

    setData(null);
    setItem(undefined);
    setError("");

    Promise.all([
      loadCatalog(),
      id
        ? listHostAccommodations(token)
        : Promise.resolve([] as HostAccommodation[]),
    ])
      .then(([catalog, apartments]) => {
        if (!active) return;

        const apartment = apartments.find((offer) => offer.id === id);

        if (id && !apartment) {
          setError("Oglas nije pronađen.");
          return;
        }

        setItem(apartment);
        setData(catalog);
      })
      .catch((failure) => {
        if (active) setError(errorText(failure));
      });

    return () => {
      active = false;
    };
  }, [id, token]);

  if (!token) {
    return <Link to="/login">Prijavi se</Link>;
  }

  if (error) {
    return <ErrorMessage message={error} />;
  }

  if (!data) {
    return <p>Učitavanje podataka...</p>;
  }

  return (
    <ApartmentForm key={id || "new"} item={item} data={data} token={token} />
  );
}

function ApartmentForm({
  item,
  data,
  token,
}: {
  item?: HostAccommodation;
  data: CatalogData;
  token: string;
}) {
  const navigate = useNavigate();

  const [cityId, setCityId] = useState(
    item?.cityId || data.cities[0]?.id || "",
  );

  const [near, setNear] = useState<NearAttraction[]>(item?.near || []);

  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [newId] = useState(() => crypto.randomUUID());

  const attractions = data.attractions.filter(
    (attraction) => attraction.cityId === cityId,
  );

  function editNear(index: number, change: Partial<NearAttraction>) {
    setNear(
      near.map((row, position) =>
        position === index ? { ...row, ...change } : row,
      ),
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);

    const imageKey = String(form.get("image")).trim();

    const draft: HostDraft = {
      cityId,
      name: String(form.get("name")).trim(),
      description: String(form.get("description")).trim(),
      address: String(form.get("address")).trim(),
      capacity: Number(form.get("capacity")),
      priceCents: Math.round(Number(form.get("price")) * 100),
      amenityIds: form.getAll("amenityIds").map(String),
      near,
      imageKey: imageKey || null,
    };

    setPending(true);
    setError("");

    try {
      if (imageKey && !/^https?:\/\//i.test(imageKey)) {
        throw new Error("Unesi ispravan URL fotografije.");
      }

      if (draft.amenityIds.length > 50 || near.length > 50) {
        throw new Error("Dozvoljeno je do 50 sadržaja i 50 atrakcija.");
      }

      if (item) {
        await updateAccommodation(item.id, item.version, draft, token);
      } else {
        await createAccommodation(newId, draft, token);
      }

      navigate("/host");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Link to="/host">Moji oglasi</Link>
      <h1>{item ? "Izmena apartmana" : "Novi apartman"}</h1>
      <form className="panel" onSubmit={submit}>
        <div className="fields">
          <label>
            Naziv
            <input
              name="name"
              minLength={2}
              maxLength={100}
              defaultValue={item?.name}
              required
            />
          </label>
          <label>
            Adresa
            <input
              name="address"
              minLength={3}
              maxLength={160}
              defaultValue={item?.address}
              required
            />
          </label>
          <label>
            Grad
            <select
              value={cityId}
              onChange={(event) => {
                setCityId(event.target.value);
                setNear([]);
              }}
              required
            >
              <option value="">Izaberi grad</option>
              {data.cities.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Cena po noći (€)
            <input
              name="price"
              type="number"
              min=".01"
              max="10000"
              step=".01"
              defaultValue={item ? item.priceCents / 100 : ""}
              required
            />
          </label>
          <label>
            Kapacitet
            <input
              name="capacity"
              type="number"
              min="1"
              max="20"
              defaultValue={item?.capacity ?? 2}
              required
            />
          </label>
          <label>
            URL fotografije
            <input
              name="image"
              type="url"
              defaultValue={item?.imageKey ?? ""}
            />
          </label>
        </div>
        <label>
          Opis
          <textarea
            name="description"
            rows={4}
            maxLength={2000}
            defaultValue={item?.description}
            required
          />
        </label>
        <fieldset>
          <legend>Sadržaji</legend>
          <div className="checks">
            {data.amenities.map((entry) => (
              <label key={entry.id}>
                <input
                  name="amenityIds"
                  type="checkbox"
                  value={entry.id}
                  defaultChecked={item?.amenityIds.includes(entry.id)}
                />
                {entry.name}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Atrakcije</legend>
          {near.map((row, index) => (
            <div className="fields" key={index}>
              <label>
                Atrakcija
                <select
                  value={row.attractionId}
                  onChange={(event) =>
                    editNear(index, { attractionId: event.target.value })
                  }
                  required
                >
                  <option value="">Izaberi atrakciju</option>
                  {attractions.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Udaljenost (m)
                <input
                  type="number"
                  min="0"
                  max="50000"
                  value={row.distanceMeters}
                  onChange={(event) =>
                    editNear(index, {
                      distanceMeters: event.target.valueAsNumber,
                    })
                  }
                  required
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setNear(near.filter((_, position) => position !== index))
                }
              >
                Ukloni
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={!attractions.length || near.length >= 50}
            onClick={() =>
              setNear([...near, { attractionId: "", distanceMeters: 0 }])
            }
          >
            Dodaj atrakciju
          </button>
        </fieldset>
        <ErrorMessage message={error} />
        <button disabled={pending}>
          {pending ? "Čuvanje..." : "Sačuvaj oglas"}
        </button>
      </form>
    </>
  );
}

export function CalendarPage() {
  const { id } = useParams();
  const { session } = useBooking();

  const token = session?.accessToken;

  const [offer, setOffer] = useState<HostAccommodation | null>(null);

  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;

    let active = true;

    setOffer(null);
    setError("");

    listHostAccommodations(token)
      .then((items) => {
        if (!active) return;

        const apartment = items.find((item) => item.id === id);

        if (!apartment) {
          setError("Apartman nije pronađen.");
          return;
        }

        setOffer(apartment);
      })
      .catch((failure) => {
        if (active) setError(errorText(failure));
      });

    return () => {
      active = false;
    };
  }, [id, token]);

  if (!token) {
    return <Link to="/login">Prijavi se</Link>;
  }

  if (error) {
    return <ErrorMessage message={error} />;
  }

  if (!offer || offer.id !== id) {
    return <p>Učitavanje kalendara...</p>;
  }

  return <CalendarView key={offer.id} offer={offer} token={token} />;
}

const calendarStates: Record<CalendarDay["state"], string> = {
  FREE: "Slobodno",
  HELD: "Privremeno zauzeto",
  BOOKED: "Rezervisano",
  BLOCKED: "Blokirano",
};

function CalendarView({
  offer,
  token,
}: {
  offer: HostAccommodation;
  token: string;
}) {
  const today = todayIn(offer.zone);
  const end = addDays(today, 365);

  const [month, setMonth] = useState(today.slice(0, 7));

  const [selectedDate, setSelectedDate] = useState(addDays(today, 1));

  const [calendar, setCalendar] = useState<HostCalendar | null>(null);

  const [editing, setEditing] = useState<Block>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const blockRequest = useRef<{
    payload: string;
    key: string;
  } | null>(null);

  const monthStart = month + "-01";

  const daysInMonth = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5)),
    0,
  ).getDate();

  const monthEnd = addDays(monthStart, daysInMonth);

  const from = monthStart < today ? today : monthStart;
  const to = monthEnd > end ? end : monthEnd;

  useEffect(() => {
    if (from >= to) {
      setCalendar(null);
      return;
    }

    let active = true;

    setCalendar(null);

    getCalendar(offer.id, { from, to }, token)
      .then((result) => {
        if (active) setCalendar(result);
      })
      .catch((failure) => {
        if (active) setError(errorText(failure));
      });

    return () => {
      active = false;
    };
  }, [offer.id, from, to, token, refresh]);

  function reloadCalendar() {
    setCalendar(null);
    setRefresh((value) => value + 1);
  }

  async function openBlock(id: string) {
    setPending(true);
    setError("");

    try {
      setEditing(await getBlock(id, token));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!calendar) return;

    const fields = readDates(new FormData(event.currentTarget));

    setPending(true);
    setError("");

    try {
      if (editing) {
        await updateBlock(editing.id, editing.version, fields, token);
      } else {
        const input = {
          ...fields,
          offerVersion: calendar.version,
        };

        const payload = JSON.stringify(input);

        const key =
          blockRequest.current?.payload === payload
            ? blockRequest.current.key
            : crypto.randomUUID();

        blockRequest.current = { payload, key };

        await createBlock(offer.id, input, token, key);

        blockRequest.current = null;
      }

      setEditing(undefined);
      setSelectedDate(fields.from);

      reloadCalendar();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  async function remove(block: Block) {
    if (!window.confirm("Ukloniti blokadu?")) return;

    setPending(true);
    setError("");

    try {
      await deleteBlock(block.id, block.version, token);

      setEditing(undefined);

      reloadCalendar();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  const range = editing || {
    from: selectedDate,
    to: addDays(selectedDate, 1),
  };

  return (
    <>
      <Link to="/host">Moji oglasi</Link>

      <h1>Kalendar · {offer.name}</h1>

      <label>
        Mesec
        <input
          type="month"
          value={month}
          min={today.slice(0, 7)}
          max={addDays(end, -1).slice(0, 7)}
          disabled={pending}
          onChange={(event) => {
            const value = event.target.value;

            if (
              !value ||
              value < today.slice(0, 7) ||
              value > addDays(end, -1).slice(0, 7)
            ) {
              return;
            }

            setMonth(value);
            setEditing(undefined);
            setError("");
            setCalendar(null);

            const firstDay = value + "-01";
            const tomorrow = addDays(today, 1);

            setSelectedDate(firstDay < tomorrow ? tomorrow : firstDay);
          }}
        />
      </label>

      <button
        disabled={pending}
        onClick={() => {
          setError("");
          reloadCalendar();
        }}
      >
        Osveži kalendar
      </button>

      {!calendar && !error && <p>Učitavanje kalendara...</p>}

      {calendar && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Datum</th>
                <th>Stanje</th>
                <th>Akcija</th>
              </tr>
            </thead>

            <tbody>
              {calendar.days.map((day) => (
                <tr key={day.date}>
                  <td>{formatDate(day.date)}</td>
                  <td>{calendarStates[day.state]}</td>

                  <td>
                    {day.blockId && (
                      <button
                        disabled={pending}
                        onClick={() => openBlock(day.blockId!)}
                      >
                        Otvori blokadu
                      </button>
                    )}

                    {day.state === "FREE" &&
                      day.date > today &&
                      day.date < end && (
                        <button
                          disabled={pending}
                          onClick={() => {
                            setEditing(undefined);
                            setSelectedDate(day.date);
                          }}
                        >
                          Izaberi datum
                        </button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>{editing ? "Uređivanje blokade" : "Nova blokada"}</h2>

      <ErrorMessage message={error} />

      {editing && editing.from <= today ? (
        <p>Blokada je počela. Možeš da je ukloniš.</p>
      ) : (
        <form
          className="panel"
          onSubmit={submit}
          key={editing ? editing.id + ":" + editing.version : selectedDate}
        >
          <div className="fields">
            <RangeFields range={range} zone={offer.zone} />
          </div>

          <button disabled={pending || !calendar}>
            {editing ? "Sačuvaj izmenu" : "Blokiraj period"}
          </button>
        </form>
      )}

      {editing && (
        <div className="actions">
          <button disabled={pending} onClick={() => remove(editing)}>
            Ukloni blokadu
          </button>

          <button disabled={pending} onClick={() => setEditing(undefined)}>
            Nova blokada
          </button>
        </div>
      )}
    </>
  );
}
