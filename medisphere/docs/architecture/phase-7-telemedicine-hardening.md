# Phase 7 — Telemedicine Room Hardening

Status: delivered. Video rooms are now gated by identity-checked, short-lived
join tokens, locked to confirmed appointments only, and torn down when visits
are cancelled or declined.

## Join tokens (`src/utils/joinToken.js`)

- Stateless HMAC-SHA256 tokens: `base64url(payload).base64url(sig)` signed
  with the server secret (`JWT_SECRET`). Payload binds `sessionId`, `userId`,
  `role`, and a 30-minute expiry.
- `verify()` never throws — returns `{ok:false, reason:'MALFORMED'|
  'BAD_SIGNATURE'|'EXPIRED'}` with timing-safe signature comparison.
- Unit-verifiable without a database (see verification section).

## Behaviour changes

| Rule | Before | Now |
|---|---|---|
| Room creation | PENDING or CONFIRMED VIDEO visits | **CONFIRMED only** — rooms open after the doctor accepts |
| Join | Released the raw demo URL to any participant of record | Identity-checked via appointment participants; issues per-user token + URL; flips SCHEDULED→LIVE and stamps first-join presence |
| Cancel / decline | Session stayed SCHEDULED | Linked sessions auto-move to **CANCELLED** with `endedAt` (patient cancel, doctor decline) |
| End | Unchanged | Unchanged |

## Schema

`TelemedicineSession.patientJoinedAt`, `doctorJoinedAt` (absorbed into the
initial migration).

## API

- POST `/api/telemedicine/sessions/:id/join` →
  `{ sessionId, provider, joinUrl, joinToken, expiresAt, demoProvider,
     note, appointment }`. Audited as `TELEMEDICINE_JOIN_TOKEN_ISSUED`.
- GET `/sessions/:id` returns sanitized session detail (never a join URL).
- Honest limitation preserved in the response note and UI copy: the demo
  Jitsi transport cannot itself enforce per-user access; the app-side gate +
  audit trail is what MediSphere guarantees today.

## Frontend

- `telemedicineService.joinSession(id)`.
- Patient **Telemedicine** and doctor **Telehealth** pages hydrate when the
  backend is configured: next CONFIRMED video visit row with a
  "Prepare secure room" button → createSession → joinSession → opens the
  room URL in a new tab, showing token expiry and the demo-transport caveat.
  With no confirmed visit, the copy explains that rooms unlock on doctor
  confirmation. Local camera/WebRTC preview buttons are untouched.

## Verification

Syntax-clean backend + frontend; `prisma validate` passes. Token lifecycle
unit-checked offline (issue→verify OK; tampered→BAD_SIGNATURE; stale→EXPIRED).
Degraded smoke: unauthenticated join → 401; authenticated join/detail reach
handlers (500 only from missing local DB).

## Next

Phase 8 — notifications center wiring + reminder scheduling.
