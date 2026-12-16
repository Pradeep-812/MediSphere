# Phase 2+3 — Backend API & Database

Status: delivered. Express (CommonJS) + Prisma + PostgreSQL, ~65 files under
`medisphere/backend/`. The API is contract-compatible with the Phase 1
frontend service layer.

## Layout

```
backend/
├── src/
│   ├── server.js / app.js        boot, graceful shutdown, degraded mode
│   ├── config/                   env parsing, lazy Prisma client
│   ├── middleware/               auth (JWT), validate (zod), errors,
│   │                             rate limits, multer uploads
│   ├── repositories/             thin data-access wrappers
│   ├── services/                 auth, users, patients, doctors,
│   │                             hospitals, appointments, availability,
│   │                             ai (gateway), medicalRecords,
│   │                             telemedicine, notifications,
│   │                             accessControl
│   ├── controllers/              HTTP handlers per domain
│   ├── routes/                   mounted under /api
│   ├── rules/                    redFlags.js + triageRules.js (deterministic)
│   ├── agents/                   assistant orchestrator v0
│   ├── models/schema.prisma      20 tables (Phase 3)
│   └── utils/                    ApiError, jwt, password(bcryptjs), storage…
├── prisma/seed.js                idempotent demo data
└── package.json                  prisma.schema → src/models/schema.prisma
```

## Endpoint matrix (matches frontend contracts exactly)

| Area | Method + path |
|---|---|
| Health | GET `/api/health` |
| Auth | POST `/api/auth/login` (`identifier`, accepts username or email) · POST `/api/auth/register` · POST `/api/auth/logout` · POST `/api/auth/password-reset` · GET `/api/auth/me` |
| Doctors | GET `/api/doctors?specialty&mode&q&verifiedOnly&page&take` (+`/search`,`/nearby`,`/:id`) · GET `/api/doctor/queue` (DOCTOR) |
| Hospitals | GET/POST `/api/hospitals` · GET/POST `/api/specialties` |
| Appointments | GET `/api/appointments/availability?doctor&date[&mode]` → `{slots:["10:30 AM",…]}` · POST `/api/appointments` `{doctor,date,time}` · GET `/api/appointments[?status]` · GET `/:id` · POST `/:id/cancel` · POST `/:id/reschedule` |
| AI | POST `/api/ai/injury/analyze` · `/jaundice/analyze` · `/prescription/analyze` (multipart `file`) · POST `/api/ai/diagnostics/uploads` · POST `/api/ai/triage` · POST `/api/ai/assistant/ask` · GET `/api/ai/results[/:id]` |
| Records | GET/POST `/api/medical-records…` incl. `/uploads` (multipart `file`), `/notes`, `/prescriptions[/:patientId]`, `/entry/:id[/download]` · GET `/api/reports/labs[/:patientId]` |
| Telemedicine | POST `/api/telemedicine/sessions` · GET `/sessions/:id` · POST `/sessions/:id/join` · POST `/sessions/:id/end` |
| Notifications | GET `/api/notifications/mine` · PATCH `/api/notifications/:id/read` |
| Patients | GET/PUT `/api/patients/me/profile` · GET/POST `/api/patients/me/history` · GET `/api/patients` (staff) |
| Users | GET/PATCH `/api/users/me` |
| Admin | GET `/api/admin/stats` · GET `/admin/doctors/pending` · PATCH `/admin/doctors/:id/verification` · GET `/admin/audit-logs` |

## Behavioural decisions

- **Booking integrity**: slot truth lives server-side.
  `slotKey = doctorId:scheduledAtISO` is unique; booking/reschedule run in a
  Serializable transaction that re-checks the key. Cancellation nulls it.
- **Slot labels**: availability returns human labels (`"10:30 AM"`); the parser
  also accepts 24h input. Everything is UTC — documented limitation.
- **Honesty contract**: if the Python AI service is unreachable, screening
  endpoints return `200 {connected:false, imageSaved:true}` and persist NO
  AiAnalysis row. Assistant questions matching red-flag regexes escalate to
  URGENT before any model call; otherwise a safe fallback reply is returned.
  Triage always runs locally via deterministic rules-v1 and persists results.
- **Auth**: JWT (12 h default). Login accepts `identifier` = email or username.
  Public registration limited to PATIENT / ASHA_WORKER / DOCTOR (doctor starts
  PENDING until an admin verifies). bcryptjs cost 10.
- **Uploads**: memory storage → private `storage/uploads/{scans,records}`
  tree with UUID names; download only via permission-checked endpoint.
- **Degraded mode**: boots without DB/AI service; `/api/health` reports state.

## Verification status

- `node --check` clean on every file; `npx prisma generate` validates schema.
- Degraded smoke test: health 200/degraded, validation 422, auth-guard 401.
- Full DB path requires Docker (unavailable on this machine): see
  `database/README.md`.

## Next

Phase 4 (Doctor management portal) builds on doctors/admin endpoints here.
