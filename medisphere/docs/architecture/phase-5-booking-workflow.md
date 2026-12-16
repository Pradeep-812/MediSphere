# Phase 5 — Booking Accept/Reject Workflow + Triage Linkage

Status: delivered. Bookings are no longer auto-confirmed; doctors explicitly
accept or decline requests, and triage results flow into bookings to drive
urgent-first queueing.

## Workflow changes

- POST `/api/appointments` now creates **PENDING** requests (schema default
  updated too). The slot stays reserved while pending — the unique `slotKey`
  still blocks double-booking, and PENDING remains an active status for
  availability computation.
- POST `/api/appointments/:id/accept` (owning DOCTOR or ADMIN):
  `PENDING → CONFIRMED`. Notifies both parties (`APPOINTMENT_ACCEPTED` audit).
  Non-pending visits → 409 INVALID_TRANSITION.
- POST `/api/appointments/:id/reject` `{reason?}` (owning DOCTOR or ADMIN):
  `PENDING|CONFIRMED → CANCELLED` with `cancelReason = "DECLINED: …"`,
  **slotKey nulled so the slot becomes bookable again immediately**, patient
  notified with the reason (`APPOINTMENT_REJECTED` audit).
- The generic `/status` endpoint from Phase 4 remains for COMPLETED / NO_SHOW
  / CONFIRMED transitions.

## Triage linkage

Schema (absorbed into the initial migration since none exists yet):

- `Appointment.triageResultId` + relation to `TriageResult`
  (`TriageResult.appointments` back-relation).
- Denormalised `urgencyLevel` / `urgencyCategory` snapshots on Appointment
  for cheap queue sorting.

Behaviour:

- Booking accepts optional `triageResultId`; validated against the booking
  account (`triage.userId === actor.id || triage.patientId === profile.id`),
  else 400 INVALID_TRIAGE_LINK.
- GET `/api/doctor/queue` now ranks rows: EMERGENCY < URGENT <
  ROUTINE_CLINIC < SELF_CARE (unlinked last), then chronologically. Each row
  carries `urgency`, `riskCategory`, a 140-char `triageAdvice` snippet and
  `triageLinkedCount` is returned.
- Appointment DTOs expose `triageResultId`, `urgencyLevel`,
  `urgencyCategory`.

## Frontend

- `appointmentService.js`: `acceptAppointment(id)`, `rejectAppointment(id, reason)`.
- Patient flow: a completed AI triage run stashes its result id
  (`window.__lastTriageResultId`) and confirm-booking attaches it; cleared
  after success. Copy now says the request awaits doctor confirmation.
- Doctor queue card: live rows show PENDING chip, urgency badge
  (EMERGENCY/URGENT amber, ROUTINE_CLINIC blue, SELF_CARE green) and
  Accept / Decline buttons wired to the new endpoints with inline status
  feedback (`.sync-state.error` styling added).

## Verification

Syntax-clean across backend + frontend. Degraded smoke (minted JWTs): accept
with PATIENT token → 403, accept/reject with DOCTOR token reach handlers
(500 only because this machine has no database), bad reject body → 422.
Full behavioural pass needs Docker per database/README.md.

## Next

Phase 6 — geocoding-backed nearby search + hospital directory wiring.
