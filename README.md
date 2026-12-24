# Booking NBP

Studentski projekat iz predmeta Napredne baze podataka.

Aplikacija omogućava pretragu i rezervaciju apartmana,
upravljanje smeštajem i administraciju šifarnika.

## Tehnologije

- NestJS, React i TypeScript
- Redis i Neo4j
- Docker Compose

## Pokretanje projekta

Potrebno je imati instalirane Node.js, Git i Docker Desktop.

## Generisanje JWT ključa

Izvršiti sledeću komandu u terminalu:

```cmd
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Dobijenu vrednost kopirati u `.env` fajl:

```env
AUTH_JWT_SECRET=generisana_vrednost
```

JWT token se automatski generiše nakon uspešnog prijavljivanja korisnika.

## Testni nalozi

| Korisničko ime | Lozinka          | Uloga         |
| -------------- | ---------------- | ------------- |
| guest1         | BookingDemo2027! | Gost          |
| host1          | BookingDemo2027! | Domaćin       |
| admin          | BookingDemo2027! | Administrator |

Nalozi su namenjeni lokalnom testiranju.

### 1. Backend

U backend folderu kopirati .env.example u .env, uneti generisani JWT ključ i postaviti Neo4j lozinku. Testni nalozi su već definisani u .env.example fajlu

```cmd
cd backend
npm install
docker compose --env-file .env up -d
```

Pri prvom pokretanju sa praznom Redis bazom:

```cmd
docker compose --env-file .env exec redis redis-cli SET store:id booking-nbp-local NX
docker compose --env-file .env exec redis redis-cli SET catalog:epoch 0 NX
```

Vrednost `store:id` mora odgovarati promenljivoj `REDIS_STORE_ID`.

Pokretanje backenda:

```cmd
npm run start:dev
```

### 2. Frontend

U drugom terminalu, iz glavnog foldera projekta:

```cmd
cd frontend
npm install
npm run dev
```

## Pristup aplikaciji

- Frontend: http://localhost:5173
- Backend: http://localhost:3000
- Swagger: http://localhost:3000/docs

Pri prvom pokretanju potrebno je preko administratorskog naloga
popuniti šifarnike, a preko naloga domaćina dodati apartmane.
