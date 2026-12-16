# Phase 9 — Admin Analytics + Audit-Log Tooling

Status: delivered. Admins get live database-derived metrics, a filterable
audit feed with CSV export, and the admin dashboard/audit pages hydrate from
the API when configured.

> Incident note: during this phase, `frontend/index.html` was accidentally
> overwritten by a mis-targeted file write. It was fully reconstructed by
> replaying the recorded edit history (opencode part store) onto an earlier
> full-file snapshot — all 37 subsequent edits re-applied cleanly with zero
> conflicts, verified by marker checks and syntax validation.

## Backend

### Analytics (`src/services/analytics.service.js`)

- GET `/api/admin/analytics/overview` (ADMIN/HOSPITAL_ADMIN): users by role,
  doctors by verification status, appointments by status, patients total,
  active appointments today + next 7 days, hospitals, medical records,
  triage results, active telemedicine sessions. Every figure is a live
  database count — empty systems return real zeros.
- GET `/api/admin/analytics/appointments?days=1..90`: daily buckets
  (JS-aggregated, DB-portable) of PENDING/CONFIRMED/COMPLETED/CANCELLED/
  NO_SHOW counts.

### Audit tooling

- `GET /api/admin/audit-logs` now supports filters (`action` contains,
  `entityType`, `actorId`) and returns `total`.
- `GET /api/admin/audit-logs/export` → **CSV download** (max 1000 rows,
  same filters) with proper CSV escaping and a dated filename.

## Frontend

- New `adminService.js` (overview, appointmentSeries, stats, auditLogs,
  pendingDoctors, verifyDoctor).
- Admin dashboard: "Live platform metrics" card appended below the demo KPIs
  when logged in as admin with a configured backend — clearly labelled live
  counts with a generated-at timestamp.
- Audit page: last 15 real audit entries appended under the demo table with
  actor/action/entity/time, plus a working **Export CSV** button
  (authenticated fetch → blob → download).

## Verification

Syntax-clean backend + frontend; `prisma validate` passes. Degraded smoke:
analytics unauth 401 / patient-role 403 / admin chain reached; audit list +
export chains reached; series endpoint honours days bounds.

## Next

Phase 10 — AI diagnostic review queue wiring for doctors.
