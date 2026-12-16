const ApiError = require('../utils/ApiError');
const accessControl = require('./accessControl.service');
const { getDb } = require('../config/database');

const SUMMARY_DISCLAIMER =
  'Assembled automatically from structured records in MediSphere (visits, history, triage, scan reviews). ' +
  'It is not an AI-generated diagnosis and must be verified against the full chart before clinical use.';

const CDSS_DISCLAIMER =
  'Rule-based decision support over a small curated interaction table plus the patient\'s recorded allergies. ' +
  'It is not a pharmacy-grade checker and must not replace independent verification.';

function requireClinicalRole(actor) {
  if (!actor || !['DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN'].includes(actor.role)) {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'Clinical tools are available to clinicians only');
  }
}

async function requireAccessiblePatient(actor, patientId) {
  const allowed = await accessControl.canAccessPatient(actor, patientId);
  if (!allowed) throw ApiError.forbidden('FORBIDDEN_PATIENT', 'You do not have access to this patient');
}

function ageFromDob(dob) {
  if (!dob) return null;
  const diff = Date.now() - new Date(dob).getTime();
  return Math.max(0, Math.floor(diff / (365.25 * 24 * 3600 * 1000)));
}

async function buildPatientSummary(actor, patientId) {
  requireClinicalRole(actor);
  await requireAccessiblePatient(actor, patientId);

  const db = getDb();
  const patient = await db.patientProfile.findUnique({
    where: { id: patientId },
    include: { user: { select: { name: true } } },
  });
  if (!patient) throw ApiError.notFound('PATIENT_NOT_FOUND');

  const [history, appointments, triageResults, scans, recordCount] = await Promise.all([
    db.patientHistoryEntry.findMany({ where: { patientId }, orderBy: { recordedAt: 'desc' }, take: 20 }),
    db.appointment.findMany({
      where: { patientId },
      include: { doctor: { include: { user: { select: { name: true } }, specialty: true } } },
      orderBy: { scheduledAt: 'desc' },
      take: 10,
    }),
    db.triageResult.findMany({ where: { patientId }, orderBy: { createdAt: 'desc' }, take: 3 }),
    db.medicalImage.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: { analyses: { orderBy: { createdAt: 'desc' }, take: 1 } },
    }),
    db.medicalRecord.count({ where: { patientId } }),
  ]);

  const conditions = history.filter((h) => h.type === 'CONDITION');
  const medications = history.filter((h) => h.type === 'MEDICATION');
  const allergies = history.filter((h) => h.type === 'ALLERGY');
  const pendingScanReviews = scans.filter((s) => s.reviewStatus === 'PENDING').length;
  const latestTriage = triageResults[0] || null;

  const narrativeParts = [];
  const age = ageFromDob(patient.dateOfBirth);
  narrativeParts.push(
    `${patient.user ? patient.user.name : 'Patient'}` +
      `${age ? `, ${age}` : ''}${patient.gender ? ` (${String(patient.gender).toLowerCase()})` : ''}` +
      `${patient.bloodGroup ? `, blood group ${patient.bloodGroup}` : ''}.`
  );
  if (conditions.length) {
    narrativeParts.push(
      `Recorded conditions: ${conditions.map((c) => c.title).join(', ')}.`
    );
  } else {
    narrativeParts.push('No chronic conditions recorded.');
  }
  if (medications.length) {
    narrativeParts.push(`Active medication entries: ${medications.map((m) => m.title).join(', ')}.`);
  }
  if (allergies.length) {
    narrativeParts.push(`ALLERGIES on file: ${allergies.map((a) => a.title).join(', ')} — verify before prescribing.`);
  } else {
    narrativeParts.push('No adverse drug reactions recorded.');
  }
  narrativeParts.push(
    `${appointments.length} most recent visit(s) on file; ${recordCount} document record(s) overall.`
  );
  if (latestTriage) {
    narrativeParts.push(
      `Latest AI triage: ${latestTriage.level}${latestTriage.riskCategory ? ` (${latestTriage.riskCategory})` : ''} on ${latestTriage.createdAt.toISOString().slice(0, 10)}.`
    );
  }
  if (scans.length) {
    narrativeParts.push(
      `${scans.length} recent scan upload(s); ${pendingScanReviews} still awaiting clinician review.`
    );
  }

  return {
    patient: {
      id: patient.id,
      name: patient.user ? patient.user.name : 'Unknown',
      ageYears: age,
      gender: patient.gender,
      bloodGroup: patient.bloodGroup,
    },
    generatedAt: new Date().toISOString(),
    counts: {
      visitsTotal: appointments.length,
      records: recordCount,
      scansRecent: scans.length,
      pendingScanReviews,
    },
    sections: {
      conditions: conditions.map((c) => ({ title: c.title, value: c.value, notes: c.notes, recordedAt: c.recordedAt.toISOString() })),
      medications: medications.map((m) => ({ title: m.title, value: m.value, recordedAt: m.recordedAt.toISOString() })),
      allergies: allergies.map((a) => ({ title: a.title, value: a.value, recordedAt: a.recordedAt.toISOString() })),
      appointments: appointments.map((a) => ({
        id: a.id,
        status: a.status,
        mode: a.mode,
        scheduledAt: a.scheduledAt.toISOString(),
        doctorName: a.doctor && a.doctor.user ? a.doctor.user.name : null,
        specialtyName: a.doctor && a.doctor.specialty ? a.doctor.specialty.name : null,
        reason: a.reason,
      })),
      triage: triageResults.map((t) => ({ id: t.id, level: t.level, riskCategory: t.riskCategory, createdAt: t.createdAt.toISOString() })),
      scans: scans.map((s) => ({
        id: s.id,
        kind: s.kind,
        reviewStatus: s.reviewStatus,
        riskCategory: s.analyses[0] ? s.analyses[0].riskCategory : null,
        createdAt: s.createdAt.toISOString(),
      })),
    },
    narrative: narrativeParts.join(' '),
    disclaimer: SUMMARY_DISCLAIMER,
  };
}

const INTERACTION_RULES = [
  { pair: ['warfarin', 'aspirin'], severity: 'HIGH', note: 'Combined antiplatelet + anticoagulant — major bleeding risk. Avoid unless explicitly directed by a specialist.' },
  { pair: ['warfarin', 'ibuprofen'], severity: 'HIGH', note: 'NSAID + warfarin — bleeding risk and reduced anticoagulant control. Prefer paracetamol.' },
  { pair: ['warfarin', 'diclofenac'], severity: 'HIGH', note: 'NSAID + warfarin — bleeding risk and reduced anticoagulant control.' },
  { pair: ['metformin', 'contrast'], severity: 'HIGH', note: 'Metformin with iodinated contrast — hold metformin around imaging; risk of lactic acidosis in renal impairment.' },
  { pair: ['metoprolol', 'diltiazem'], severity: 'HIGH', note: 'Beta blocker + non-dihydropyridine calcium channel blocker — bradycardia and heart block risk.' },
  { pair: ['metoprolol', 'verapamil'], severity: 'HIGH', note: 'Beta blocker + non-dihydropyridine calcium channel blocker — bradycardia and heart block risk.' },
  { pair: ['amlodipine', 'simvastatin'], severity: 'MODERATE', note: 'Amlodipine raises simvastatin exposure — cap simvastatin at 20 mg/day.' },
  { pair: ['enalapril', 'spironolactone'], severity: 'MODERATE', note: 'ACE inhibitor + potassium-sparing diuretic — monitor potassium and renal function.' },
  { pair: ['lisinopril', 'spironolactone'], severity: 'MODERATE', note: 'ACE inhibitor + potassium-sparing diuretic — monitor potassium and renal function.' },
  { pair: ['sertraline', 'ibuprofen'], severity: 'MODERATE', note: 'SSRI + NSAID — increased upper-GI bleeding risk; consider gastroprotection.' },
  { pair: ['fluoxetine', 'tramadol'], severity: 'HIGH', note: 'SSRI + tramadol — serotonin syndrome and seizure threshold risk.' },
  { pair: ['ciprofloxacin', 'theophylline'], severity: 'MODERATE', note: 'Ciprofloxacin raises theophylline levels — monitor for toxicity.' },
  { pair: ['atorvastatin', 'clarithromycin'], severity: 'MODERATE', note: 'Macrolide raises statin exposure — myopathy risk; pause or switch statin during the course.' },
  { pair: ['glibenclamide', 'ciprofloxacin'], severity: 'MODERATE', note: 'Fluoroquinolone can potentiate sulfonylureas — hypoglycaemia risk; monitor glucose.' },
];

const ALLERGY_FAMILIES = [
  { triggers: ['penicillin', 'amoxicillin', 'ampicillin', 'augmentin', 'amox-clav'], family: 'beta-lactam / penicillin' },
  { triggers: ['sulfamethoxazole', 'co-trimoxazole', 'septran', 'sulfonamide'], family: 'sulfonamide' },
  { triggers: ['ibuprofen', 'diclofenac', 'aspirin', 'naproxen'], family: 'NSAID' },
  { triggers: ['codeine', 'morphine', 'tramadol'], family: 'opioid' },
];

function normalizeMedToken(token) {
  return String(token || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
}

async function runCdssCheck(actor, payload) {
  requireClinicalRole(actor);

  const meds = (payload.medications || [])
    .map(normalizeMedToken)
    .filter(Boolean)
    .filter((m, i, arr) => arr.indexOf(m) === i);
  if (!meds.length) {
    throw ApiError.badRequest('MEDICATIONS_REQUIRED', 'Provide at least one medication to check');
  }

  const checks = [];

  for (const rule of INTERACTION_RULES) {
    const [a, b] = rule.pair;
    const hasA = meds.some((m) => m.includes(a));
    const hasB = meds.some((m) => m.includes(b));
    if (hasA && hasB) {
      checks.push({
        kind: 'INTERACTION',
        severity: rule.severity,
        title: `Potential interaction: ${a} + ${b}`,
        detail: rule.note,
      });
    }
  }

  let allergiesOnFile = [];
  if (payload.patientId) {
    await requireAccessiblePatient(actor, payload.patientId);
    const rows = await getDb().patientHistoryEntry.findMany({
      where: { patientId: payload.patientId, type: 'ALLERGY' },
      orderBy: { recordedAt: 'desc' },
    });
    allergiesOnFile = rows.map((r) => r.title);
    const lowered = allergiesOnFile.map((t) => String(t).toLowerCase());
    for (const fam of ALLERGY_FAMILIES) {
      const medHit = meds.some((m) => fam.triggers.some((trig) => m.includes(trig)));
      const allergyHit = lowered.some((title) =>
        title.split(/[,;/]/).some((piece) => {
          const p = normalizeMedToken(piece);
          return fam.triggers.some((trig) => p && (p.includes(trig) || trig.includes(p)));
        })
      );
      if (medHit && allergyHit) {
        checks.push({
          kind: 'ALLERGY',
          severity: 'HIGH',
          title: `Allergy conflict: ${fam.family}`,
          detail: `Patient has "${allergiesOnFile.join('", "')}" on file and the list includes a ${fam.family} agent. Do not prescribe without senior review.`,
        });
      }
    }
    const urgentTriage = await getDb().triageResult.findFirst({
      where: {
        patientId: payload.patientId,
        level: { in: ['EMERGENCY', 'URGENT'] },
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 3600 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (urgentTriage) {
      checks.push({
        kind: 'CONTEXT',
        severity: 'MODERATE',
        title: 'Recent urgent triage result',
        detail: `This patient screened ${urgentTriage.level} on ${urgentTriage.createdAt.toISOString().slice(0, 10)}. Reconcile today's plan with that outcome.`,
      });
    }
  }

  const severityRank = { HIGH: 0, MODERATE: 1, LOW: 2 };
  checks.sort((x, y) => severityRank[x.severity] - severityRank[y.severity]);

  return {
    checkedMedications: meds,
    patientId: payload.patientId || null,
    alertCount: checks.length,
    checks,
    evaluatedAgainst: { interactionRules: INTERACTION_RULES.length, allergyFamilies: ALLERGY_FAMILIES.length },
    generatedAt: new Date().toISOString(),
    disclaimer: CDSS_DISCLAIMER,
  };
}

module.exports = { buildPatientSummary, runCdssCheck };
