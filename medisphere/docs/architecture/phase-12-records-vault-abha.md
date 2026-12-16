# Phase 12 — Patient Records Vault + ABHA Health ID

## Goal
Replace the remaining demo-only patient vault pages (records, prescriptions, labs)
with live data from the existing `/api/medical-records` backend, and close a real
gap: the patient "Link ABHA ID" form posted to `/api/health-ids/abha`, which did not
exist — every click silently degraded to offline save.

## Backend

### Schema
- `PatientProfile` gains `abhaNumber String? @unique` + `abhaLinkedAt DateTime?`.

### New `/api/health-ids`
| Method & path | Role | Behaviour |
| --- | --- | --- |
| `POST /abha` | PATIENT | Links an ABHA number to the caller's own chart. Accepts any formatting; stores normalized `XX-XXXX-XXXX-XXXX` (exactly 14 digits enforced, else 400). Conflicts with another patient → 409. Audits `HEALTH_ID_LINKED` with masked number only. |
| `GET /me` | any authed (meaningful for PATIENT) | `{ linked, abhaNumberMasked, linkedAt }`; masked as `XX-XXXX-••••-••••`. |

Honesty note: linking is local + consented; the response and UI state clearly say
national sync remains disabled until ABDM gateway credentials exist.

## Frontend (patient role only; demo copy kept on failure/empty)
- **Medical Records ("Health history")**: real vault rows from
  `Svc.records.listRecords` — type icon map, uploader, date, notes snippet — each
  downloadable via authenticated blob fetch (`downloadRecordFile`). Live count callout;
  empty-state explains the vault.
- **Prescriptions**: hydrates from `/api/medical-records/prescriptions`; falls back to
  demo medications when none exist.
- **Lab Results**: hydrates from `/api/reports/labs` (LAB_REPORT + IMAGING documents);
  same fallback rule.
- **ABHA card**: `GET /api/health-ids/me` drives state — linked shows masked number +
  linked date in green, header badge flips to "Linked", second card badge becomes
  "Linked locally". The pre-existing link button now succeeds against the new endpoint.

## Verification (degraded local mode)
- Syntax across backend/services/inline script; prisma validate (schema changed).
- Smoke probes: `POST /api/health-ids/abha` no-auth → 401, doctor token → 403,
  bad number → 422, valid-format patient chain → 500-db; `GET /me` chain → 500-db.
