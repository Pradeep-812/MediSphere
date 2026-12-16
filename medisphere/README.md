# Medinpx prisma db seedSphere

AI-Powered Healthcare Screening, Triage and Doctor Consultation Platform.

> **Status: PHASES 1–19 complete** (frontend refinement, backend API, database
> layer, doctor management portal, booking accept/reject + triage linkage,
> geocoded nearby search + hospital wiring, telemedicine hardening,
> notifications + reminder scheduling, admin analytics + audit tooling,
> AI diagnostic review queue, clinical summaries + CDSS, records vault + ABHA,
> ASHA field operations, live patient dashboard + insights,
> doctor patient directory + e-prescriptions, maternal health ANC/PNC register,
> personal pill tracker + reminders, prescription-reader bridge + honesty sweep,
> staff dashboards + illustrative-content labeling). See docs/architecture/PHASE-MAP.md.

## Structure

```
medisphere/
├── frontend/          # Dashboard (preserved) + service layer
│   ├── index.html     # Refined dashboard (all original modules intact)
│   └── src/services/  # Single gateway to all backend/AI APIs
├── backend/           # Express + Prisma API  → docs/architecture/phase-2-backend.md
├── ai-service/        # Phase 7+: Python / FastAPI / PyTorch
├── database/          # PostgreSQL via Docker; see database/README.md
├── docs/              # architecture/, api/, ai/, security/
└── tests/             # Phase 28+
```

## Run the full stack (with Docker)

```bash
docker compose up -d                 # PostgreSQL on :5432
cd medisphere/backend
npm install
npx prisma migrate dev --name init
                   # demo accounts, password123
npm run dev                          # http://localhost:4000/api/health
```

Then point the frontend at it: set `window.MEDISPHERE_API_BASE =
'http://localhost:4000'` before the app loads (see below), and serve:

```bash
cd medisphere/frontend
python -m http.server 5173           # open http://localhost:5173
```

Demo logins (seeded): `john` · `anita` · `sarah` · `priya` · `admin` /
`password123` — or register from any portal.

## Run frontend only (demo mode)

Open `medisphere/frontend/index.html`, or serve it over HTTP as above without
setting an API base. Every screen then shows clearly-labelled offline states.

### Connecting the backend to the frontend

Create/edit `medisphere/frontend/src/config.js`:

```js
window.MEDISPHERE_API_BASE = 'http://localhost:4000';
```

and load it before `src/services/api.js` in index.html. Without a base URL the
HTTP client resolves in demo mode (`null`) and no network calls are made.

The backend also boots **without** a reachable database (degraded mode) so you
can exercise routing/validation/auth guards; `/api/health` reports
`db.connected`.

## Safety rules baked into Phases 1–3

- Model confidence is displayed separately from risk level (never "injury %").
- No bilirubin or lab values are ever derived from photographs.
- AI panels always carry the decision-support disclaimer.
- Triage red flags force URGENT client-side (Phase 1) AND server-side
  (rules-v1 engine) before any model output can influence the level.
- When the AI service is offline, screening endpoints return honest
  unavailable states and persist nothing that looks like a result.
