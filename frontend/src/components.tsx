import { useState } from "react";
import type {
  DateRange,
  DateRangeWithGuests,
} from "../../backend/src/common/contracts";
import { addDays, formatDate, nights, price, todayIn } from "./dates";
import type { NamedRecord } from "./model";

export function RangeFields({
  range,
  zone = "Europe/Belgrade",
}: {
  range: DateRange;
  zone?: string;
}) {
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const today = todayIn(zone);

  function changeFrom(value: string) {
    setFrom(value);
    if (value && value >= to) setTo(addDays(value, 1));
  }

  return (
    <>
      <label>
        Dolazak
        <input
          name="from"
          type="date"
          min={addDays(today, 1)}
          max={addDays(today, 364)}
          value={from}
          onChange={(event) => changeFrom(event.target.value)}
          required
        />
      </label>
      <label>
        Odlazak
        <input
          name="to"
          type="date"
          min={addDays(from || today, 1)}
          max={addDays(today, 365)}
          value={to}
          onChange={(event) => setTo(event.target.value)}
          required
        />
      </label>
      {from && to && nights({ from, to }) > 0 && (
        <small>Broj noći: {nights({ from, to })}</small>
      )}
    </>
  );
}

export function readDates(fields: FormData): DateRange {
  return { from: String(fields.get("from")), to: String(fields.get("to")) };
}

export function readStay(fields: FormData): DateRangeWithGuests {
  return { ...readDates(fields), guests: Number(fields.get("guests")) };
}

export function StaySummary({
  from,
  to,
  guests,
  totalCents,
}: DateRangeWithGuests & { totalCents: number }) {
  return (
    <p>
      {formatDate(from)} – {formatDate(to)} · {nights({ from, to })} noći ·
      Gostiju: {guests}
      {" · "}
      <strong>{price(totalCents)}</strong>
    </p>
  );
}

export function ErrorMessage({ message }: { message: string }) {
  return (
    message && (
      <p className="error" role="alert">
        {message}
      </p>
    )
  );
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Radnja nije uspela.";
}

export function names(ids: string[], records: NamedRecord[]) {
  return ids
    .map((id) => records.find((item) => item.id === id)?.name)
    .filter(Boolean)
    .join(", ");
}

const demoPhotos: Record<string, string> = {
  "nis-cair": "/demo-cair.jpg",
  "nis-dupleks": "/demo-dupleks.jpg",
  "bg-dorcol": "/demo-dorcol.jpg",
  "bg-kalemegdan": "/demo-cair.jpg",
  "ns-park": "/demo-dupleks.jpg",
};

export function ApartmentPhoto({
  offer,
}: {
  offer: {
    id: string;
    name: string;
    imageKey?: string | null;
  };
}) {
  const photo = offer.imageKey || demoPhotos[offer.id] || "/demo-apartman.jpg";
  return (
    <img
      className="apartment-photo"
      src={photo}
      alt={offer.imageKey ? offer.name : "Ilustrativna fotografija enterijera"}
      loading="lazy"
      onError={(event) => {
        if (event.currentTarget.getAttribute("src") !== "/demo-apartman.jpg") {
          event.currentTarget.src = "/demo-apartman.jpg";
        }
      }}
    />
  );
}
