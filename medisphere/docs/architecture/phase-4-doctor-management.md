# Phase 4 — Doctor Management Portal

Status: delivered. Doctors can now manage their practice end-to-end through
the API; the frontend service layer exposes every method, and the doctor
triage page hydrates a live queue when the backend is configured.

## New endpoints (all under `/api/doctor`, DOCTOR role)

| Method + path | Purpose |
|---|---|
| GET `/me` | Own profile incl. specialty, fee, languages, locations, availability |
| PATCH `/me` | Update bio / experienceYears / consultationFee / languages |
| GET `/stats` | todayAppointments · upcomingNext7Days · completedAllTime · cancelledAllTime · distinctPatients |
| GET/POST `/availability` | List / add weekly windows (`dayOfWeek 0-6`, `HH:MM` 24h UTC, slotMinutes, mode) |
| PATCH/DELETE `/availability/:id` | Edit window fields / deactivate (soft delete) |
| GET/POST `/leaves` | List / create leave ranges; overlaps rejected 409 |
| DELETE `/leaves/:id` | Cancel leave → slots reappear immediately |
| GET `/queue` | (existing) upcoming PENDING/CONFIRMED visits |

## Appointment lifecycle

- POST `/api/appointments/:id/status` `{status}` — owning DOCTOR or ADMIN.
- Allowed: `PENDING→CONFIRMED`, `PENDING|CONFIRMED→COMPLETED`,
  `PENDING|CONFIRMED→NO_SHOW`. Anything else → 409 INVALID_TRANSITION.
- Both parties notified in-app; action audited.

## Patient chart access

- GET `/api/patients/:id` (DOCTOR/ADMIN/HOSPITAL_ADMIN) returns the patient
  summary: demographics, history entries, records list (download URLs),
  last 5 triage results and recent appointments. For doctors the appointment
  slice is scoped to their own visits with that patient (need-to-know).
- Aliases added so the phase-1 inline adapter paths resolve:
  GET `/api/patients/me` (= profile+history shape) and
  GET `/api/patients/me/vitals` (VITAL history entries).

## Frontend changes

- `doctorService.js`: myProfile, updateMyProfile, myStats,
  availability/leaves CRUD wrappers, setAppointmentStatus, patientSummary.
- index.html: `hydrateDoctorQueue()` appends live queue rows under the
  "Waiting room" card on the doctor triage page when the API is configured;
  demo rows stay untouched otherwise (honest fallback preserved).

## Integrity notes

- Availability/leave edits are validated server-side (window ordering,
  weekday range, date sanity); leaves hide slots instantly because
  availability computation already excludes leave-overlapping days.
- Every mutation writes an audit-log row.

## Verification

Syntax-clean; degraded smoke: unauthenticated `/api/doctor/*` → 401, invalid
status body → 422, minted-JWT requests reach handlers (500 only because no DB
on this machine). Full pass requires Docker per database/README.md.

## Next

Phase 5 — booking accept/reject workflow + triage-result linkage to bookings.
