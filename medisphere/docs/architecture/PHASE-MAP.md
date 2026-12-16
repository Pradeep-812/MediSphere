# MediSphere Phase Map (1–19)

Consolidated index of everything delivered, for onboarding and review.

## Foundation
- **1–4 · Frontend refinement + backend API + database layer** — Express + Prisma,
  JWT auth with roles (PATIENT / DOCTOR / ADMIN / HOSPITAL_ADMIN / ASHA_WORKER),
  zod validation middleware (nested body/query/params → 422), audit logging.
- **5 · Doctor management portal** — profile, availability, leaves, stats.
- **6–7 · Booking lifecycle + nearby search** — accept/reject/reschedule/cancel with
  notifications; geocoded doctor search wired to hospitals/specialties.

## Care delivery
- **8 · Telemedicine hardening + notifications + reminders** — session join/end
  rules; notification center; reminder scheduling sweep (`Notification.kind` dedupe).
- **9 · Admin analytics + audit tooling** — overview/appointment series endpoints,
  filterable audit log with CSV export.
- **10 · AI diagnostic review queue** — MedicalImage review workflow
  (PENDING→REVIEWED/ESCALATED), doctor scope = own patients + community uploads,
  submit-review locks, uploader notifications, `MEDICAL_IMAGE_REVIEWED` audits.

## Clinical intelligence
- **11 · Clinical summaries + CDSS** — `/api/clinical/summary/:patientId`
  aggregation; `/api/clinical/cdss/check` with 14 curated interaction pairs,
  allergy-family checks against recorded allergies, urgent-triage context advisory;
  verified live (warfarin+aspirin HIGH hit).
- **12 · Records vault + ABHA** — authenticated downloads via DTO `downloadUrl`;
  ABHA normalize/mask/link (unique) with masked self-service status.

## Community health
- **13 · ASHA field operations** — Household + FieldVisit models; GPS check-in/out
  with server-side duration; one-open-visit rule; honest recency-only household map.
- **16 · Maternal register** — Pregnancy/MaternalVisit models; EDD derivation
  (LMP+280d); ANC cadence guidance (28d); WHO-threshold visit flags
  (BP≥140/90, Hb<11); PNC 42-day window gated on recorded delivery.

## Patient ownership
- **14 · Live dashboard + insights** — real overview endpoint (appointments, triage,
  scans, vault counts, defensively-parsed vitals series); insights assembled only
  from those facts with explicit non-advice disclaimer.
- **15 · Doctor directory + e-prescriptions** — MY_PATIENTS scoping; prescription
  issuance writes PRESCRIPTION records, audits, notifies patient.
- **17 · Pill tracker** — Medication/MedicationDose models; idempotent daily taken
  logs; three pages (tracker/reminders/pregnancy checklist) driven by one hydration.
- **18 · Prescription-reader bridge + honesty sweep** — rxreader now calls the real
  OCR gateway (`/api/ai/prescription/analyze`) and offers one-tap "Add to tracker";
  dead CTAs across portals disabled with tooltips or rewired to navigation.
- **19 · Final polish** — doctor/ASHA dashboards hydrated with real counters;
  content-only pages badged "illustrative" with an explanatory note.

## Conventions worth knowing
- Verification without a DB: minted dev-secret JWTs, fake `DATABASE_URL`,
  expected statuses no-auth→401 / wrong-role→403 / zod→422 / authed→500-db.
- Honest states everywhere: offline queues say so; unavailable modules show "—"
  or are disabled with a tooltip; AI outputs never fabricated.
- Audit actions: RECORD_UPLOADED, PRESCRIPTION_CREATED, MEDICATION_ADDED /
  _DOSE_TAKEN / _STOPPED, PREGNANCY_REGISTERED / _CONCLUDED,
  MATERNAL_VISIT_RECORDED, HOUSEHOLD_REGISTERED, FIELD_CHECKIN / _CHECKOUT,
  HEALTH_ID_LINKED, MEDICAL_IMAGE_REVIEWED.
- Known pending items: run `npx prisma generate` (+ migrate) locally after schema
  phases 10/12/13/16/17; messaging provider not connected (reminders queue only);
  billing/inventory/emergency/family-hub remain intentionally static.
