import { useEffect, useState, type FormEvent } from "react";

import { useBooking } from "../booking-context";

import { errorText, ErrorMessage, names } from "../components";

import { loadCatalog, type Versioned } from "../api/catalog";

import {
  createRecord,
  updateRecord,
  deleteRecord,
  type Resource,
  type CatalogInput,
} from "../api/admin";

import type { Attraction, City, NamedRecord } from "../model";

const labels = {
  cities: "Gradovi",
  amenities: "Sadržaji",
  categories: "Kategorije",
  attractions: "Atrakcije",
};

type CatalogData = Awaited<ReturnType<typeof loadCatalog>>;

export default function AdminPage() {
  const [resource, setResource] = useState<Resource>("cities");

  return (
    <>
      <h1>Šifarnici</h1>

      <nav aria-label="Šifarnici">
        {(Object.keys(labels) as Resource[]).map((key) => (
          <button
            key={key}
            aria-pressed={resource === key}
            onClick={() => setResource(key)}
          >
            {labels[key]}
          </button>
        ))}
      </nav>

      <Catalog key={resource} resource={resource} />
    </>
  );
}

function Catalog({ resource }: { resource: Resource }) {
  const { session } = useBooking();
  const token = session?.accessToken;

  const [data, setData] = useState<CatalogData | null>(null);
  const [filter, setFilter] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;

    loadCatalog()
      .then((catalog) => {
        if (active) setData(catalog);
      })
      .catch((failure) => {
        if (active) setError(errorText(failure));
      });

    return () => {
      active = false;
    };
  }, []);

  const selected = data?.[resource].find((item) => item.id === selectedId);

  const city =
    resource === "cities"
      ? (selected as Versioned<City> | undefined)
      : undefined;

  const attraction =
    resource === "attractions"
      ? (selected as Versioned<Attraction> | undefined)
      : undefined;

  const entries =
    data?.[resource].filter((item) =>
      item.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase()),
    ) ?? [];

  async function reload() {
    setData(await loadCatalog());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token) return;

    const element = event.currentTarget;
    const form = new FormData(element);

    const name = String(form.get("name")).trim();

    let input: CatalogInput = { name };

    if (resource === "cities") {
      input = {
        name,
        countryCode: String(form.get("countryCode")).toUpperCase(),
        zone: String(form.get("zone")).trim(),
      };
    }

    if (resource === "attractions") {
      input = {
        name,
        cityId: String(form.get("cityId")),
        categoryId: String(form.get("categoryId")),
        description: String(form.get("description")).trim(),
      };
    }

    setPending(true);
    setError("");

    try {
      if (selected) {
        await updateRecord(
          resource,
          selected.id,
          selected.version,
          input,
          token,
        );
      } else {
        await createRecord(resource, input, token);
      }

      element.reset();
      setSelectedId("");

      await reload();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  async function remove(item: Versioned<NamedRecord>) {
    if (!token) return;

    if (!window.confirm("Obrisati zapis " + item.name + "?")) {
      return;
    }

    setPending(true);
    setError("");

    try {
      await deleteRecord(resource, item.id, item.version, token);

      if (selectedId === item.id) {
        setSelectedId("");
      }

      await reload();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  async function refresh() {
    setPending(true);
    setError("");

    try {
      await reload();
      setSelectedId("");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  if (!data) {
    return (
      <>
        {error ? (
          <ErrorMessage message={error} />
        ) : (
          <p>Učitavanje šifarnika...</p>
        )}
      </>
    );
  }

  return (
    <>
      <h2>{labels[resource]}</h2>

      <label>
        Pretraga po nazivu
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      </label>

      <button disabled={pending} onClick={refresh}>
        Osveži
      </button>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Naziv</th>
              <th>Akcije</th>
            </tr>
          </thead>

          <tbody>
            {entries.length === 0 && (
              <tr>
                <td colSpan={2}>Nema rezultata.</td>
              </tr>
            )}

            {entries.map((item) => (
              <tr key={item.id}>
                <td>
                  {item.name}

                  {"cityId" in item && (
                    <> · {names([String(item.cityId)], data.cities)}</>
                  )}
                </td>

                <td className="actions">
                  <button
                    disabled={pending}
                    onClick={() => {
                      setSelectedId(item.id);
                      setError("");
                    }}
                  >
                    Izmeni
                  </button>

                  <button disabled={pending} onClick={() => remove(item)}>
                    Obriši
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>{selected ? "Izmena zapisa" : "Novi zapis"}</h2>

      <ErrorMessage message={error} />

      <form className="panel narrow" key={selectedId} onSubmit={submit}>
        <label>
          Naziv
          <input
            name="name"
            minLength={2}
            maxLength={100}
            defaultValue={selected?.name}
            required
          />
        </label>

        {resource === "cities" && (
          <>
            <label>
              Oznaka države
              <input
                name="countryCode"
                pattern="[A-Za-z]{2}"
                defaultValue={city?.countryCode ?? "RS"}
                required
              />
            </label>

            <label>
              Vremenska zona
              <input
                name="zone"
                defaultValue={city?.zone ?? "Europe/Belgrade"}
                required
              />
            </label>
          </>
        )}

        {resource === "attractions" && (
          <>
            <label>
              Opis
              <textarea
                name="description"
                maxLength={2000}
                defaultValue={attraction?.description}
                required
              />
            </label>

            <label>
              Grad
              <select
                name="cityId"
                defaultValue={attraction?.cityId || ""}
                required
              >
                <option value="">Izaberi grad</option>

                {data.cities.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Kategorija
              <select
                name="categoryId"
                defaultValue={attraction?.categoryId || ""}
                required
              >
                <option value="">Izaberi kategoriju</option>

                {data.categories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        <div className="actions">
          <button disabled={pending}>
            {pending ? "Čuvanje..." : "Sačuvaj zapis"}
          </button>

          {selected && (
            <button
              type="button"
              disabled={pending}
              onClick={() => setSelectedId("")}
            >
              Odustani
            </button>
          )}
        </div>
      </form>
    </>
  );
}
