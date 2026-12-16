# Phase 10 — AI Diagnostic Review Queue (Doctors)

## Goal
Give doctors a real clinical worklist for AI-screened uploads instead of static demo
rows: every scan (injury / jaundice / prescription OCR / generic diagnostic) lands in a
PENDING review queue; a doctor confirms, overrules (with mandatory written reason), or
escalates it. The uploader is notified and every decision is audited. The AI result is
treated strictly as decision support — the doctor's decision is the record of truth.

## Data model changes (`backend/src/models/schema.prisma`)
- New enums:
  - `ImageReviewStatus`: `PENDING | IN_REVIEW | REVIEWED | ESCALATED`
  - `DoctorDecision`: `CONFIRMED | OVERRULED`
- `MedicalImage` gains the review workflow:
  - `patientId` → optional link to `PatientProfile` (auto-set when the uploader is a
    PATIENT with a profile; ASHA/community uploads stay unlinked)
  - `reviewStatus ImageReviewStatus @default(PENDING)`, `reviewedById/reviewedBy`,
    `reviewedAt`, `doctorDecision`, `reviewNotes`
  - index on `reviewStatus`
- Relation back-links: `User.imagesReviewed`, `PatientProfile.images`.

## Backend surface (`/api/ai`)
| Method & path | Roles | Behaviour |
| --- | --- | --- |
| `GET /api/ai/review-queue?status=&type=&take=` | DOCTOR, ADMIN, HOSPITAL_ADMIN | Worklist with latest AI analysis per image + per-status counts |
| `GET /api/ai/images/:id` | same (DOCTOR scoped) | Full detail incl. all analyses |
| `POST /api/ai/images/:id/review` | DOCTOR, ADMIN, HOSPITAL_ADMIN | `{decision:'CONFIRMED'|'OVERRULED', notes?, escalate?}` |
| `GET /api/ai/images/:id/file` | clinicians | Inline scan preview from encrypted-at-rest storage dir |

Scoping (need-to-know):
- **ADMIN / HOSPITAL_ADMIN** see all uploads.
- **DOCTOR** sees scans of patients who have an appointment with them **plus unlinked
  community uploads** (the screening intake has no facility assignment yet). Stated in
  the API response via `scopeNote`.
- Filters validate `status ∈ PENDING|IN_REVIEW|REVIEWED|ESCALATED|ALL` and
  `type ∈ INJURY|JAUNDICE|PRESCRIPTION|OTHER|ALL`; `take` caps at 200.
- Review rules: already-`REVIEWED` images are locked (409 `ALREADY_REVIEWED`);
  `escalate:true` sets ESCALATED without requiring a decision; otherwise `decision`
  is required by zod refinement. Notes are truncated to 500 chars.
- Side effects on review: notification to the uploader (skipped if self-review,
  best-effort) and audit log `MEDICAL_IMAGE_REVIEWED`.
- Patient linkage now also happens for offline/stored-only uploads
  (`storeDiagnosticUpload`), so those still reach the queue for manual review.

## Frontend
- `aiService.js`: `listReviewQueue(filters)` + `reviewImage(id, payload)`.
- Doctor portal "AI Diagnostic Review" card ("Uploads awaiting verification") hydrates
  live rows when logged in as a configured doctor:
  - header badge becomes the real pending count;
  - each row shows patient/community label, scan type icon, AI risk category +
    model version + summary snippet, uploader, UTC timestamp;
  - PENDING rows expose **Confirm**, **Overrule AI** (prompts for a required reason),
    and **Escalate**; completed rows show a status badge with reviewer name;
  - after any action the queue re-hydrates; failures surface inline honestly;
  - demo rows remain only when the backend is unreachable.

## Safety posture preserved
- No AI output is presented as diagnosis; confirm/overrule keeps humans accountable.
- Overruling without a reason is impossible (client prompt + server accepts either
  decision but stores the note trail).
- Offline AI results produce queue items explicitly labelled "no automated result".

## Verification (degraded local mode)
- `node --check` across backend, frontend services and the inline SPA script.
- Smoke probes: queue no-auth → 401; patient token → 403; clinician chains reach
  handlers (500-db locally); review body without decision/escalate → 422.
