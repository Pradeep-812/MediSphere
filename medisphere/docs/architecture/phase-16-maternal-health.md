# Phase 16 — Maternal Health: Pregnancy Tracker + ANC/PNC

## Goal
Replace the fabricated maternal-health surfaces with a real, shared register:
- Patient "Pregnancy Tracker" (fake "Week 24 of 40", EDD 02 Dec 2024).
- ASHA "Antenatal Care (ANC)" and "Postnatal Care (PNC)" pages (invented mothers
  with invented vitals).

## Schema (new models)
- `PregnancyStatus` (ACTIVE / CONCLUDED / LOST_TO_FOLLOWUP), `MaternalVisitType`
  (ANC / PNC) enums.
- `Pregnancy`: patient (cascade), status, LMP date, EDD date, deliveredAt,
  gravida/para, registeredBy (User "RegisteredPregnancies"), visits;
  `@@index([patientId, status])`.
- `MaternalVisit`: pregnancy (cascade), visitType, BP/weight/hemoglobin/notes,
  recordedBy (User "MaternalVisitAuthor"); `@@index([pregnancyId, recordedAt])`.

## Backend — `/api/maternal`
- `POST /pregnancies` (DOCTOR, ADMIN): one ACTIVE pregnancy per patient
  (409 `PREGNANCY_ALREADY_ACTIVE`); EDD auto-derived as LMP + 280 days when absent.
- `GET /pregnancies` (DOCTOR, ADMIN, HOSPITAL_ADMIN, ASHA_WORKER): register list,
  default ACTIVE; scope string is honest (`COMMUNITY_REGISTER` for ASHA).
- `GET /pregnancies/mine` (PATIENT): own active tracker + deterministic next-ANC
  guidance (28-day cadence, overdue flagged), or `{ pregnancy: null }`.
- `POST /pregnancies/:id/visits` (ASHA_WORKER + clinical roles): ANC blocked unless
  ACTIVE; PNC requires a recorded delivery date (`PNC_BEFORE_DELIVERY`). Deterministic
  flags returned: BP ≥ 140/90 → `HIGH_BP`; hemoglobin < 11 → `ANEMIA` (WHO threshold).
  Audits `MATERNAL_VISIT_RECORDED`.
- `POST /pregnancies/:id/conclude` (DOCTOR, ADMIN): sets CONCLUDED + deliveredAt
  (defaults to now), enabling the PNC window. Audits `PREGNANCY_CONCLUDED`.

## Frontend
- `maternalService.js` + script tag.
- **Patient tracker**: real week/trimester math from LMP, progress bar, true EDD,
  next-ANC line; health-records card rebuilt from the latest ANC visit (BP and
  hemoglobin with WHO-based badges); honest empty states when nothing is tracked.
  The tablet-checklist card is left for the future medications phase (no model yet).
- **ASHA ANC page**: live community register rows (weeks, EDD, last ANC summary,
  on-track/overdue badges by 28-day cadence) + inline "Record an ANC visit" form;
  saving shows server flags ("HIGH_BP", "ANEMIA") prominently and refreshes rows.
- **ASHA PNC page**: CONCLUDED pregnancies inside the 42-day window rendered as
  "Day N of 42" + inline PNC visit form; explicit note that mothers appear only
  after a clinician records delivery.

## Verification (degraded local mode)
- Syntax suite + prisma validate.
- Smoke: mine no-auth → 401; doctor token on /mine → 403; ASHA token on POST
  /pregnancies → 403; bad body → 422; authed chains → 500-db.
