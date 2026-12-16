# Phase 14 — Patient Dashboard + Personalized Insights (Live)

## Goal
Hydrate the two most visible patient surfaces — the login dashboard and the
"Personalized Health Insights" page — from real records. Previously both showed
hard-coded demo numbers ("Patients Treated 1,284", "BP 126/82", a fabricated AI
health plan). No schema changes.

## Backend
New endpoint `GET /api/patients/me/overview` (PATIENT only) in `patients.service.js`:
- Upcoming appointment (earliest PENDING/CONFIRMED in the future with doctor +
  specialty), last completed visit, total appointment count.
- Latest triage result (level/category/date).
- Scan summary: recent count, how many still PENDING doctor review, latest AI risk
  category.
- Vault size (document record count).
- Vitals series parsed from `VITAL` history entries (last 60, ascending): blood
  pressure via strict `NNN/NN` pattern, heart rate and weight via title hints with
  sane numeric bounds; unparseable entries are skipped, never guessed.
- Allergy entry count; `generatedAt`; honest provenance note.

## Frontend
- **Dashboard**: greeting replaced with a personal line (next visit or none), the four
  fake stats become real ones (appointments total / vault documents / scans awaiting
  review / latest BP with range badge), and the "Patient risk summary" card now shows
  the actual last triage level with an honest empty-state prompting first triage.
- **Insights page**: stat tiles rebuilt from real data (latest BP + trend badge,
  heart rate with bounds-based badge, scan review status, last triage). The fake
  "AI health plan" callout becomes a deterministic summary assembled only from those
  facts (trend direction over ≥3 readings, elevated HR note, pending reviews, next
  visit) plus an explicit "not medical advice" disclaimer.
- Both hydrations keep demo copy untouched when the API is unreachable.

## Verification (degraded local mode)
- Syntax suite; no schema change → prisma not required but re-run.
- Smoke: overview no-auth → 401, doctor token → 403, patient chain → 500-db.
