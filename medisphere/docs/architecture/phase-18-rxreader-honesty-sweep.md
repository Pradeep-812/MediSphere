# Phase 18 — Prescription Reader Bridge + Honesty Sweep

## Goal
Two closing moves for the demo-debt backlog:
1. The "Smart Prescription Reader" never called the real AI prescription endpoint —
   it silently uploaded the image as a plain record and then showed three invented
   medicines ("Metformin 500 mg · Detected"). It now uses the actual OCR gateway and
   feeds its output straight into the Phase 17 pill tracker.
2. A sweep of the remaining dead buttons across portals: each is either given a
   working behavior (navigation) or visibly disabled with an honest tooltip.

## Backend
No new endpoints. The existing `POST /api/ai/prescription/analyze`
(medicinesFound / warnings / ocrQuality / disclaimer, honest offline state) was
already in place; the frontend simply wasn't using it.

## Frontend
- `aiService.analyzePrescriptionImage` → real `/api/ai/prescription/analyze`.
- The rxreader scan branch now calls it instead of `records.uploadReport`, and the
  generic screening panel is replaced by a dedicated prescription renderer.
- **Extracted-schedule card**: demo rows deleted; shows an explicit empty state
  until a scan runs. After a scan: each extracted medicine gets a one-tap
  "Add to tracker" button that writes to `/api/medications` (Phase 17), warnings
  render as callouts, OCR quality is shown when nothing could be read, and the AI
  disclaimer is displayed verbatim. Offline scans show the service's own honest
  "not connected" message. The fake reminder toggle is removed.
- **Honesty sweep** (`markDeadControls`): dead CTAs ('Home medicine kit',
  'Admit patient', 'Calendar view', 'New lab order', 'Review result', 'Refer to
  PHC', 'View factors', 'Open map route', 'Add visit') are disabled with a tooltip;
  booking-intent buttons ('Book doctor', 'Book appointment', 'Contact doctor
  online') now navigate to the real doctors directory.

## Verification (degraded local mode)
- Syntax suite; no schema change.
- Smoke: prescription analyze no-auth → 401, patient chain → 500-db (AI-service
  unreachable path is the designed honest state); medications add still 401/403.
