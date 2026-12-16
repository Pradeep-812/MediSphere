# Phase 15 — Doctor Patient Directory + E-Prescription

## Goal
Wire the two remaining demo doctor pages to real data:
1. "My Patients" — fake rows ("Rajiv Menon, 54 | Hypertension | Last visit 12 Aug")
   become the doctor's actual patient list.
2. "E-Prescription & Consultation Notes" — the dead textarea (which posted to a
   fabricated patient id) and the decorative prescription card become working tools.
No schema changes.

## Backend
- New `POST /api/medical-records/prescriptions` (DOCTOR, ADMIN):
  - zod: `patientId` required, `notes` 3..5000, optional `title`/ISO `recordDate`.
  - Service `createPrescription` resolves the patient via accessControl
    (`resolveTargetPatientId` — doctor relationship enforced), stores a
    `PRESCRIPTION` record with `sourceNote: 'DOCTOR_NOTE'`, audits
    `PRESCRIPTION_CREATED`, and best-effort notifies the patient
    ("New prescription issued") via the notifications service. Notification failure
    never fails the prescription.

## Frontend
- **My Patients**: live directory from `GET /api/patients` (doctor scope =
  MY_PATIENTS — patients with appointment history), age computed from date of
  birth, last completed visit cross-referenced client-side from the doctor's own
  appointments; the search input now filters live rows by name/email. Honest empty
  state explains that patients appear once appointment history exists.
- **E-Prescription page**:
  - Consultation notes: real patient selector + notes saved as a CLINICAL_NOTE to
    the vault (the old handler silently posted to a non-existent patient id and is
    replaced along with its DOM).
  - Digital prescription pad: patient selector, add/remove medicine rows
    (name + dosage), Issue writes a numbered PRESCRIPTION record and confirms;
    explicit note that ASHA handoff is not part of the current API (the fake
    "Push to patient / Push to ASHA" buttons are gone).
- Errors surface verbatim in the UI; nothing is silently faked or queued offline.

## Verification (degraded local mode)
- Syntax suite; prisma validate (no schema change but re-run for safety).
- Smoke: prescriptions no-auth → 401, patient token → 403, bad body → 422,
  doctor chain → 500-db.
