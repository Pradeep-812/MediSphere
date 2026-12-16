# Phase 8 — Notifications Center + Reminder Scheduling

Status: delivered. The bell is live, reminders are generated idempotently by
a background worker, and channel-based reminder requests queue honestly.

## Backend

### Schema

- `Notification.kind String?` + `@@index([kind, relatedId])` — the marker
  that makes reminder generation idempotent (absorbed into the initial
  migration).

### Reminders worker (`src/services/reminders.service.js`)

- `runReminderSweep()` scans CONFIRMED appointments starting within the next
  24h; for each it ensures `REMINDER_24H` (and `REMINDER_1H` inside the last
  hour) notifications exist for **both** patient and doctor.
- Idempotent via kind+relatedId existence checks: sweeps can run as often as
  configured and recover windows missed during downtime without duplicates.
- `startRemindersWorker()` runs the sweep every `REMINDER_INTERVAL_SECONDS`
  (default 60s, min 15s), guards overlapping runs, unref'd timer, returns a
  stop function. Started from `server.js` **only when the database connects**
  (degraded mode stays worker-free); stopped on shutdown.

### New endpoints (`/api/notifications`, authenticated)

| Method + path | Purpose |
|---|---|
| GET `/mine` | List + unreadCount (existing) |
| PATCH `/:id/read` | Mark one read (existing) |
| POST `/read-all` | Mark all read |
| DELETE `/read` | Delete all read notifications |
| POST `/reminders` | Queue a channel reminder `{message, recipient?, channel?}` |

`POST /reminders` maps channels to the schema enum (`whatsapp-sms|sms → SMS`,
`email → EMAIL`) and stores a QUEUED row — the response states plainly that
outbound WhatsApp/SMS dispatch needs a messaging provider that isn't wired.

## Frontend

- New `notificationService.js` (list/markRead/markAllRead/clearRead/
  requestReminder) in the service chain.
- Bell hydration (`hydrateNotifications`): when logged in with a configured
  backend, the static demo rows are replaced by live notifications with
  type-aware icons, unread emphasis, click-to-mark-read, a "Mark all read"
  button, and an honest footer line ("Live data · … · N unread"). Badge shows
  the real unread count and hides at zero; failures fall back silently to the
  demo copy.
- The pill-tracker "Send WhatsApp/SMS reminder" now hits the real endpoint;
  its success copy no longer claims a message was *sent*.

## Verification

Syntax-clean backend + frontend; `prisma validate` passes. Degraded smoke:
unauthenticated `/mine` → 401; authenticated list/read-all/read chains reach
handlers; `/reminders` with empty body → 422 (message required).

## Next

Phase 9 — audit-log viewer hardening + admin analytics endpoints.
