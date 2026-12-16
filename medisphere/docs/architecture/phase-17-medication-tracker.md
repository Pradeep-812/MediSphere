# Phase 17 — Pill Tracker + Medicine Reminders

## Goal
The patient's medication surfaces were pure demo: four invented medicines on the
Pill Tracker ("2 of 4 taken"), Iron/Folic-acid rows on the pregnancy checklist and
Medicine Reminders page, and a toggle that only wrote "Dose status saved locally."
They now run on a real per-patient medication list with daily taken-logging.

## Schema (new models)
- `DoseStatus` enum (TAKEN / SKIPPED).
- `Medication`: patient (cascade), name, dosage, instruction, active flag,
  createdBy (User "MedicationAuthor"); `@@index([patientId, active])`.
- `MedicationDose`: medication (cascade), status, note, takenAt;
  `@@index([medicationId, takenAt])`. No pre-generated dose schedule — logs are
  recorded when the patient acts, so nothing can drift from reality.

## Backend — `/api/medications` (PATIENT-only, owner-scoped)
- `GET /mine`: active meds + today's taken state + honest counters (taken today,
  doses logged in the last 7 days; day boundaries are UTC and labelled as such).
- `POST /`: add a medicine to your own list (audited `MEDICATION_ADDED`).
- `POST /:id/toggle {taken}`: creates today's TAKEN log once (idempotent) or
  removes today's logs on untoggle; audited. Other patients' meds → 404 by design.
- `DELETE /:id`: soft-deactivates.

## Frontend
One hydration (`hydrateMedications`) drives three pages from the same data:
- **Pill Tracker**: live dose list with real toggles, "X of Y taken" badge,
  truthful status row (7-day log counts instead of "Last update: 1 hour ago"),
  an add-medicine form, a live adherence snapshot behind the report button
  (previously dead), and the existing WhatsApp/SMS reminder button untouched —
  it already hits the real reminders endpoint.
- **Medicine Reminders**: switches bound to real toggles; callout rewritten to say
  messaging dispatch activates only once a provider is connected.
- **Pregnancy tablet checklist**: same live list as checkboxes.
Toggles sync immediately, show inline errors, and revert the checkbox if the
server rejects; nothing is "saved locally" anymore.

## Verification (degraded local mode)
- Syntax suite + prisma validate (schema change).
- Smoke: mine no-auth → 401; doctor token → 403; bad add body → 422;
  authed chains → 500-db.
