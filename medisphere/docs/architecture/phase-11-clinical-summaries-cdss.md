# Phase 11 — Clinical Summaries + CDSS Wiring

## Goal
Replace the last two static doctor-workspace pages (Automated Clinical Summaries,
Clinical Decision Support) with honest, deterministic clinical tooling built on real
records. No invented AI: summaries are assembled from structured data, CDSS runs a
curated rule table plus the patient's recorded allergy history.

## Backend (new `/api/clinical`, roles DOCTOR / ADMIN / HOSPITAL_ADMIN)

### `GET /api/clinical/summary/:patientId`
- Access: `accessControl.canAccessPatient` (doctor relationship = active/past
  appointment; admins unrestricted).
- Aggregates: profile + age from DOB, history entries by type
  (`CONDITION/MEDICATION/ALLERGY`), 10 most recent appointments with doctor +
  specialty, latest triage results, 5 most recent scans with their AI analysis and
  review status, total document record count.
- Returns structured `sections` + counts **and** a deterministic narrative string.
- Every response carries the disclaimer that this is assembled from records and is
  not an AI-generated diagnosis.

### `POST /api/clinical/cdss/check`
Body: `{ medications: string[1..20], patientId? }`.
- **Interaction rules**: 14 curated pairs (warfarin×NSAID/aspirin, metformin×contrast,
  beta-blocker×diltiazem/verapamil, ACE-inhibitor×spironolactone, SSRI×NSAID/tramadol,
  amlodipine×simvastatin, ciprofloxacin×theophylline/theophylline-sulfonylurea,
  atorvastatin×clarithromycin) with HIGH/MODERATE severity and actionable notes.
- **Allergy conflicts** (needs patient context): beta-lactam, sulfonamide, NSAID and
  opioid families matched against `PatientHistoryEntry(type=ALLERGY)` → HIGH alert.
- **Context advisory**: any EMERGENCY/URGENT triage result in the last 7 days.
- Output sorted HIGH → MODERATE → LOW with `alertCount`, rule-table sizes for honesty,
  and a "not pharmacy-grade" disclaimer.

## Frontend
- New `clinicalService.js`; script tag added before adminService.
- **Clinical Summaries card**: hydrates live for doctors — picks the first distinct
  booked patient, renders name + real narrative in place of the demo callout, badge
  shows generation time (UTC), and the trends row shows true visit/record/scan/pending-
  review counts. Stashes the active patient id for CDSS context. Falls back to demo
  copy with the failure reason if unavailable.
- **CDSS card**: gains a medication input + Check button. Results render as alert rows
  (icon per kind, severity badge) above the rule-table disclaimer; empty results say so
  explicitly; HIGH-severity findings surface via the inline status message.

## Verification (degraded local mode)
- `node --check` backend + frontend services + inline SPA script.
- Smoke probes: summary no-auth → 401, patient token → 403, doctor chain → 500-db;
  cdss/check empty medications → 422; cdss/check doctor chain → 500-db.
- No schema changes this phase; prisma validate not required but re-run for safety.
