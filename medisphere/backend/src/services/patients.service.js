const patientRepo = require('../repositories/patient.repository');
const accessControl = require('./accessControl.service');
const ApiError = require('../utils/ApiError');
const { getDb } = require('../config/database');

const VALID_HISTORY_TYPES = ['CONDITION', 'MEDICATION', 'ALLERGY', 'SURGERY', 'VITAL', 'LIFESTYLE'];

async function ensureProfile(userId) {
  let profile = await patientRepo.findByUserId(userId);
  if (!profile) {
    await patientRepo.create({ userId });
    profile = await patientRepo.findByUserId(userId);
  }
  return profile;
}

async function getMine(userId) {
  const profile = await patientRepo.findByUserId(userId);
  if (!profile) return { profile: null, history: [] };
  const history = await patientRepo.listHistory(profile.id);
  return { profile, history };
}

async function updateMine(userId, data) {
  const profile = await ensureProfile(userId);
  const patch = {};
  if (data.dateOfBirth !== undefined) patch.dateOfBirth = data.dateOfBirth ? new Date(data.dateOfBirth) : null;
  ['gender', 'bloodGroup', 'address', 'emergencyContactName', 'emergencyContactPhone'].forEach((key) => {
    if (data[key] !== undefined) patch[key] = data[key] === '' ? null : String(data[key]).slice(0, 300);
  });
  return patientRepo.update(profile.id, patch);
}

async function addHistoryEntry(userId, entry) {
  if (!VALID_HISTORY_TYPES.includes(entry.type)) {
    throw ApiError.badRequest('INVALID_HISTORY_TYPE', `type must be one of: ${VALID_HISTORY_TYPES.join(', ')}`);
  }
  const profile = await ensureProfile(userId);
  return patientRepo.createHistory(profile.id, {
    type: entry.type,
    title: String(entry.title).slice(0, 200),
    value: entry.value ? String(entry.value).slice(0, 500) : null,
    notes: entry.notes ? String(entry.notes).slice(0, 1000) : null,
    recordedAt: entry.recordedAt ? new Date(entry.recordedAt) : new Date(),
    source: 'SELF_REPORTED',
  });
}

async function listHistory(userId) {
  const profile = await patientRepo.findByUserId(userId);
  if (!profile) return [];
  return patientRepo.listHistory(profile.id);
}

async function listForStaff(actor, { q, page = 1, take = 25 }) {
  if (actor.role === 'PATIENT') throw ApiError.forbidden('FORBIDDEN_ROLE', 'Patients cannot list other patients');

  const skip = (page - 1) * take;

  if (actor.role === 'ADMIN' || actor.role === 'HOSPITAL_ADMIN') {
    const patients = await patientRepo.list({ q, skip, take });
    return { patients, scope: 'ALL' };
  }

  if (actor.role === 'ASHA_WORKER') {
    throw ApiError.forbidden(
      'NOT_IMPLEMENTED',
      'ASHA worker caseload assignment arrives in a later phase; direct patient listing is disabled'
    );
  }

  const doctor = await getDb().doctorProfile.findUnique({ where: { userId: actor.id } });
  if (!doctor) return { patients: [], scope: 'MY_PATIENTS' };

  const relations = await getDb().appointment.findMany({
    where: { doctorId: doctor.id },
    select: { patientId: true },
    distinct: ['patientId'],
  });

  if (relations.length === 0) return { patients: [], scope: 'MY_PATIENTS' };

  const ids = relations.map((row) => row.patientId);
  const all = await patientRepo.list({ q, skip: 0, take: 500 });
  return { patients: all.filter((patient) => ids.includes(patient.id)), scope: 'MY_PATIENTS' };
}

async function patientSummary(actor, patientId) {
  const allowed = await accessControl.canAccessPatient(actor, patientId);
  if (!allowed) {
    throw ApiError.forbidden('FORBIDDEN_PATIENT', 'You do not have access to this patient');
  }

  const profile = await getDb().patientProfile.findUnique({
    where: { id: patientId },
    include: { user: { select: { id: true, name: true, email: true, phone: true } } },
  });
  if (!profile) throw ApiError.notFound('PATIENT_NOT_FOUND');

  const [history, records, triageResults] = await Promise.all([
    patientRepo.listHistory(patientId),
    getDb().medicalRecord.findMany({
      where: { patientId },
      orderBy: { recordDate: 'desc' },
      take: 25,
      include: { uploadedBy: { select: { id: true, name: true } }, patient: { include: { user: { select: { id: true, name: true } } } } },
    }),
    getDb().triageResult.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, level: true, riskCategory: true, advice: true, engine: true, createdAt: true },
    }),
  ]);

  let doctor = null;
  let appointmentWhere = { patientId };
  if (actor.role === 'DOCTOR') {
    doctor = await accessControl.ownDoctorProfile(actor);
    if (doctor) appointmentWhere = { patientId, doctorId: doctor.id };
  }

  const appointments = await getDb().appointment.findMany({
    where: appointmentWhere,
    orderBy: { scheduledAt: 'desc' },
    take: 10,
    select: {
      id: true,
      scheduledAt: true,
      status: true,
      mode: true,
      reason: true,
      doctor: { select: { id: true, user: { select: { name: true } }, specialty: { select: { name: true } } } },
    },
  });

  return {
    patient: {
      id: profile.id,
      name: profile.user.name,
      email: profile.user.email,
      phone: profile.user.phone,
      dateOfBirth: profile.dateOfBirth ? profile.dateOfBirth.toISOString().slice(0, 10) : null,
      gender: profile.gender,
      bloodGroup: profile.bloodGroup,
      address: profile.address,
      emergencyContactName: profile.emergencyContactName,
      emergencyContactPhone: profile.emergencyContactPhone,
    },
    history,
    records: records.map((record) => ({
      id: record.id,
      type: record.type,
      title: record.title,
      recordDate: record.recordDate.toISOString(),
      hasFile: Boolean(record.storagePath),
      downloadUrl: record.storagePath ? `/api/medical-records/entry/${record.id}/download` : null,
    })),
    triageResults: triageResults.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    })),
    appointments: appointments.map((appointment) => ({
      id: appointment.id,
      scheduledAt: appointment.scheduledAt.toISOString(),
      status: appointment.status,
      mode: appointment.mode,
      reason: appointment.reason,
      doctorName: appointment.doctor.user.name,
      specialtyName: appointment.doctor.specialty ? appointment.doctor.specialty.name : null,
    })),
    scopeNote:
      actor.role === 'DOCTOR'
        ? doctor
          ? 'Appointments shown are your visits with this patient.'
          : 'Doctor profile missing; showing all visits for this patient.'
        : 'Administrative view.',
  };
}

function parseBpValue(value) {
  const m = /^\s*(\d{2,3})\s*\/\s*(\d{2,3})\s*$/.exec(String(value || ''));
  return m ? { systolic: Number(m[1]), diastolic: Number(m[2]) } : null;
}

function parseNumericValue(value) {
  const n = Number(String(value == null ? '' : value).trim());
  return Number.isFinite(n) ? n : null;
}

async function getMyOverview(actor) {
  if (!actor || actor.role !== 'PATIENT') {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'Only patients have a personal overview');
  }
  const profile = await ensureProfile(actor.id);
  const now = new Date();

  const [upcoming, lastCompleted, appointmentsTotal, lastTriage, scans, recordCount, vitalRows, allergyCount] =
    await Promise.all([
      getDb().appointment.findFirst({
        where: { patientId: profile.id, status: { in: ['PENDING', 'CONFIRMED'] }, scheduledAt: { gte: now } },
        orderBy: { scheduledAt: 'asc' },
        include: { doctor: { include: { user: { select: { name: true } }, specialty: true } } },
      }),
      getDb().appointment.findFirst({
        where: { patientId: profile.id, status: 'COMPLETED' },
        orderBy: { scheduledAt: 'desc' },
        select: { scheduledAt: true, doctor: { select: { user: { select: { name: true } } } } },
      }),
      getDb().appointment.count({ where: { patientId: profile.id } }),
      getDb().triageResult.findFirst({
        where: { patientId: profile.id },
        orderBy: { createdAt: 'desc' },
        select: { level: true, riskCategory: true, createdAt: true },
      }),
      getDb().medicalImage.findMany({
        where: { patientId: profile.id },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: { analyses: { orderBy: { createdAt: 'desc' }, take: 1 } },
      }),
      getDb().medicalRecord.count({ where: { patientId: profile.id } }),
      getDb().patientHistoryEntry.findMany({
        where: { patientId: profile.id, type: 'VITAL' },
        orderBy: { recordedAt: 'desc' },
        take: 60,
      }),
      getDb().patientHistoryEntry.count({ where: { patientId: profile.id, type: 'ALLERGY' } }),
    ]);

  const bloodPressure = [];
  const heartRate = [];
  const weightKg = [];
  vitalRows.forEach((row) => {
    const stamp = row.recordedAt.toISOString();
    const bp = parseBpValue(row.value);
    if (bp) {
      bloodPressure.push({ ...bp, date: stamp });
      return;
    }
    if (/heart|pulse/i.test(row.title)) {
      const hr = parseNumericValue(row.value);
      if (hr !== null && hr > 20 && hr < 250) heartRate.push({ value: hr, date: stamp });
      return;
    }
    if (/weight/i.test(row.title)) {
      const kg = parseNumericValue(row.value);
      if (kg !== null && kg > 1 && kg < 500) weightKg.push({ value: kg, date: stamp });
    }
  });

  const pendingScanReviews = scans.filter((s) => s.reviewStatus === 'PENDING').length;

  return {
    profile: {
      bloodGroup: profile.bloodGroup,
      gender: profile.gender,
    },
    upcomingAppointment: upcoming
      ? {
          id: upcoming.id,
          scheduledAt: upcoming.scheduledAt.toISOString(),
          status: upcoming.status,
          mode: upcoming.mode,
          doctorName: upcoming.doctor && upcoming.doctor.user ? upcoming.doctor.user.name : null,
          specialtyName: upcoming.doctor && upcoming.doctor.specialty ? upcoming.doctor.specialty.name : null,
        }
      : null,
    lastCompletedVisit: lastCompleted
      ? {
          scheduledAt: lastCompleted.scheduledAt.toISOString(),
          doctorName: lastCompleted.doctor && lastCompleted.doctor.user ? lastCompleted.doctor.user.name : null,
        }
      : null,
    latestTriage: lastTriage
      ? { level: lastTriage.level, riskCategory: lastTriage.riskCategory, createdAt: lastTriage.createdAt.toISOString() }
      : null,
    scans: {
      recentCount: scans.length,
      pendingReview: pendingScanReviews,
      lastRiskCategory:
        scans.length > 0 && scans[0].analyses.length > 0 ? scans[0].analyses[0].riskCategory : null,
    },
    counts: { records: recordCount, appointmentsTotal },
    allergiesOnFile: allergyCount,
    vitals: {
      bloodPressure: bloodPressure.slice(-10),
      heartRate: heartRate.slice(-10),
      weightKg: weightKg.slice(-10),
    },
    generatedAt: new Date().toISOString(),
    note: 'Assembled live from your MediSphere records.',
  };
}

module.exports = {
  ensureProfile,
  getMine,
  updateMine,
  addHistoryEntry,
  listHistory,
  listForStaff,
  patientSummary,
  getMyOverview,
  VALID_HISTORY_TYPES,
};
