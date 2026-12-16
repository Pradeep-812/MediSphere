# Phase 6 — Geocoding-Backed Nearby Search + Hospital Directory Wiring

Status: delivered. Nearby doctor search now computes real distances, and the
patient directory hydrates live doctors + network hospitals when the API is
configured.

## Backend

### Geocoding (`src/utils/geocoding.js`)

- Dependency-free offline table of ~60 Indian cities → coordinates.
- `haversineKm()` for straight-line distance.
- `resolvePoint({lat, lng, city})`: GPS coords validated (lat ±90, lng ±180)
  → `{source:'gps'}`; else city lookup → `{source:'city'}`; else
  400 MISSING_COORDS with honest guidance. Bad numbers → 400 INVALID_COORDS.
- An external geocoder can replace `lookupCity` later without touching callers.

### Schema

- `Hospital.latitude Float?`, `Hospital.longitude Float?` (absorbed into the
  initial migration — none exists yet). Seed data geocodes both hospitals
  (Chennai 13.0827/80.2707, Coimbatore 11.0168/76.9558).

### GET `/api/doctors/nearby`

Params: `lat`+`lng` **or** `city`; optional `radiusKm` (1–200, default 25),
`specialty`, `q`, `mode`, `take`.

- Verified+active doctors only; mode filter honoured pre-sort.
- Per doctor: nearest reachable practice site. Hospital GPS coords preferred;
  falls back to city-level offline geocode (marked `accuracy:'city'`);
  sites with neither are skipped and counted in `skippedWithoutLocation`.
- Sorted by distance then experience; response carries `center`
  `{latitude, longitude, source}`, `radiusKm`, `total`, `doctors[]`
  (each with `distanceKm`, nearest hospital/city/address), and an honesty
  note that distances are straight-line.

## Frontend

- New `hospitalService.js` (`listHospitals`, `listSpecialties`) wired into
  the service layer script chain.
- Doctor directory page (`#doctorList`) when logged in as patient with a
  configured backend:
  - Live rows for verified doctors (filter-aware via `data-specialty` /
    `data-mode`, Book buttons reuse the booking flow).
  - A "Network hospitals" strip from `/api/hospitals` (public read).
  - **Use my location** button in the filter bar: browser geolocation →
    `/api/doctors/nearby` within 50 km; demo rows hide while live nearby
    results (with km badges) show. Permission denial / unsupported browsers
    degrade honestly to the full directory.
- Filter application extracted to `applyDoctorFilters()` so hydration and
  the GPS flow re-filter consistently.

## Verification

Syntax-clean backend + frontend; `prisma validate` passes with the new
columns. Degraded smoke: nearby without coords → 400 MISSING_COORDS;
`city=chennai` reaches the handler (500 only because this machine has no
database); `/api/hospitals` public read reaches handler.

## Next

Phase 7 — telemedicine room hardening (session tokens, join guards).
