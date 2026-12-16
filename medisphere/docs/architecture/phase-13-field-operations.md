# Phase 13 — ASHA Field Operations (Family Registry + GPS Check-in)

## Goal
Turn the ASHA worker portal's demo registry and fake "GPS captured" check-in into a
real field-operations loop: register households, check in with live GPS, check out
with notes/vitals, and see visit recency across the household list and risk map.

## Data model (`backend/src/models/schema.prisma`)
- Enums: `RationCategory` (BPL/APL/ANTODAYA/NONE), `FieldVisitType`
  (ANC/PNC/VACCINATION/GENERAL), `FieldVisitStatus` (OPEN/CLOSED).
- `Household`: headName, phone/village/address, rationCategory, optional GPS,
  `registeredBy` (ASHA worker), visit relation.
- `FieldVisit`: optional household link, type/status, free-text notes, structured
  vitals captured at checkout (BP, hemoglobin, weight, danger symptoms), GPS stamp,
  `checkInAt` / `checkedOutAt` / server-computed `durationMin`.
- User back-relations: `householdsRegistered`, `fieldVisits`.

## Backend (`/api/field`, roles ASHA_WORKER + ADMIN)
| Route | Behaviour |
| --- | --- |
| `POST /households` | Register a household; audits `HOUSEHOLD_REGISTERED`. |
| `GET /households` | ASHA sees own registrations, ADMIN all; includes visit count + last visit + open visit. |
| `POST /checkins` | Requires GPS coordinates (400 without); one open visit per worker (409 otherwise); audits `FIELD_CHECKIN`. |
| `POST /visits/:id/checkout` | Owner-only; closes the visit, computes duration server-side, accepts optional vitals/notes; audits `FIELD_CHECKOUT`. |
| `GET /visits` | Worker's recent field log (`all=true` for admins). |

## Frontend
- New `fieldOpsService.js`; script tag added.
- **Family Registry**: live household rows (visit counts, village, ration category,
  last-visit recency badge) that work with the existing search filter; the previously
  dead "Register New Family" button now toggles an inline registration form and saves
  through the API, then re-hydrates.
- **GPS Visit Check-in**: the demo handler is replaced by a real flow — geolocation
  → `POST /checkins` → button becomes "Check out"; checkout prompts for notes/danger
  symptoms and reports the true duration. Permission denial records nothing (honest
  failure). Demo text remains only when the API isn't configured.
- **Household Risk Map**: appends live rows under the map placeholder. Badges encode
  **visit recency** (green ≤7d, amber ≤30d, red older/never) — explicitly labelled as
  recency, not clinical risk, to avoid inventing risk scores.

## Verification (degraded local mode)
- Syntax suite; prisma validate (schema changed).
- Smoke probes: households/checkins no-auth → 401, patient token → 403;
  check-in without GPS → 422; bad ration category → 422; ASHA chains → 500-db.
