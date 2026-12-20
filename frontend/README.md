# Booking NBP — frontend

React i TypeScript klijent za pretragu i rezervaciju apartmana.

## Pokretanje

Iz foldera `frontend`:

```bash
npm ci
npm run dev
```

Otvori adresu koju Vite ispiše. Za proveru kompilacije pokreni `npm run build`.

## Proba funkcionalnosti

- **Pretraga** — izaberi grad, datume i broj gostiju. Dodatni filteri su cena, sadržaji, atrakcija, kategorija i udaljenost. Otvori naziv apartmana da vidiš detalje, dostupnost i slične oglase.
- **Gost** — na stranici za prijavu klikni na `Gost 1`. Zadrži slobodan termin, potom ga potvrdi. U **Moje rezervacije** možeš da otkažeš predstojeću rezervaciju.
- **Domaćin** — izaberi `Domaćin 1`. U **Moji oglasi** možeš da dodaš, izmeniš i obrišeš oglas. U kalendaru možeš da dodaš, izmeniš i ukloniš blokadu.
- **Administrator** — izaberi `Administrator`. U **Šifarnici** možeš da uređuješ gradove, sadržaje, kategorije i atrakcije.

Demo promene čuvaju se u skladištu pregledača za tu adresu. Prijava se pamti do osvežavanja stranice ili odjave. Demo je namenjen proveri ekrana u jednom pregledaču.

## Veza sa backendom

Forma za prijavu koristi postojeće rute `POST /auth/login` i `GET /auth/me`. Za nju pokreni konfigurisani NestJS backend na portu 3000. Vite preusmerava samo `/api/auth` zahteve. Demo dugmad rade i kada backend nije pokrenut.

Pretraga, rezervacije, oglasi i šifarnici trenutno koriste lokalne demo podatke. Kada odgovarajuće backend rute budu dostupne, taj deo poziva se povezuje sa API-jem.

Ilustrativna fotografija apartmana je [Irena Oze / Unsplash](https://unsplash.com/photos/eDKrWCFn8is).

Dodatne ilustrativne fotografije: [Jake Goossen](https://unsplash.com/photos/MM7nD2FjI3U),
[eran design](https://unsplash.com/photos/cHPcSH4Sf-M), [Gerson Lozano](https://unsplash.com/photos/W4T83gYvH58)
i [Blake Wisz](https://unsplash.com/photos/hGFu6Wbu7Lw), Unsplash.
