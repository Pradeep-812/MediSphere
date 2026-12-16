const { getDb } = require('../config/database');
const auditLogRepo = require('../repositories/auditLog.repository');
const ApiError = require('../utils/ApiError');

const DAY_MS = 24 * 3600 * 1000;
const EDD_OFFSET_DAYS = 280;
const PNC_TOTAL_DAYS = 42;
const ANC_CADENCE_DAYS = 28;

const CLINICAL_ROLES = ['DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN'];
const FIELD_ROLES = ['ASHA_WORKER', 'DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN'];

function startOfUtcDay(date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function daysBetween(from, to) {
  return Math.floor((startOfUtcDay(to) - startOfUtcDay(from)) / DAY_MS);
}

function deriveTimeline(pregnancy, now) {
  const out = {};
  if (pregnancy.lmpDate) {
    const days = daysBetween(new Date(pregnancy.lmpDate), now);
    out.gestationalDays = days;
    out.gestationalWeeks = Math.floor(days / 7);
    out.trimester = days < 98 ? 1 : days < 196 ? 2 : 3;
  }
  if (pregnancy.eddDate) {
    out.eddDate = pregnancy.eddDate.toISOString();
    out.daysToEdd = daysBetween(now, new Date(pregnancy.eddDate));
  }
  if (pregnancy.deliveredAt) {
    out.deliveredAt = pregnancy.deliveredAt.toISOString();
    out.pncDays = daysBetween(new Date(pregnancy.deliveredAt), now) + 1;
    out.pncTotalDays = PNC_TOTAL_DAYS;
  }
  return out;
}

function toVisitDto(visit) {
  return {
    id: visit.id,
    visitType: visit.visitType,
    systolic: visit.systolic,
    diastolic: visit.diastolic,
    weightKg: visit.weightKg,
    hemoglobin: visit.hemoglobin,
    notes: visit.notes,
    recordedAt: visit.recordedAt.toISOString(),
    recordedBy: visit.recordedBy ? visit.recordedBy.name : null,
  };
}

function toPregnancyDto(pregnancy, now) {
  const visits = Array.isArray(pregnancy.visits) ? pregnancy.visits : [];
  const lastAnc = visits.find((v) => v.visitType === 'ANC');
  const lastPnc = visits.find((v) => v.visitType === 'PNC');
  return {
    id: pregnancy.id,
    status: pregnancy.status,
    gravida: pregnancy.gravida,
    para: pregnancy.para,
    riskNote: pregnancy.riskNote,
    patient: pregnancy.patient
      ? { id: pregnancy.patient.id, name: pregnancy.patient.user ? pregnancy.patient.user.name : null }
      : null,
    ...deriveTimeline(pregnancy, now),
    visitCount: visits.length,
    lastAncVisit: lastAnc ? toVisitDto(lastAnc) : null,
    lastPncVisit: lastPnc ? toVisitDto(lastPnc) : null,
  };
}

const PREGNANCY_INCLUDE = {
  patient: { select: { id: true, user: { select: { name: true } } } },
  visits: { orderBy: { recordedAt: 'desc' }, take: 10, include: { recordedBy: { select: { name: true } } } },
};

async function assertRoles(actor, roles, message) {
  if (!actor || !roles.includes(actor.role)) {
    throw ApiError.forbidden('FORBIDDEN_ROLE', message || 'You do not have access to maternal records');
  }
}

async function getPregnancyOr404(pregnancyId) {
  const pregnancy = await getDb().pregnancy.findUnique({
    where: { id: pregnancyId },
    include: PREGNANCY_INCLUDE,
  });
  if (!pregnancy) throw ApiError.notFound('PREGNANCY_NOT_FOUND');
  return pregnancy;
}

async function createPregnancy(actor, data) {
  await assertRoles(actor, ['DOCTOR', 'ADMIN'], 'Only clinicians can register a pregnancy');

  const profile = await getDb().patientProfile.findUnique({ where: { id: data.patientId } });
  if (!profile) throw ApiError.notFound('PATIENT_NOT_FOUND');

  const existing = await getDb().pregnancy.findFirst({
    where: { patientId: profile.id, status: 'ACTIVE' },
  });
  if (existing) throw ApiError.conflict('PREGNANCY_ALREADY_ACTIVE', 'This patient already has an active pregnancy record');

  let lmpDate = data.lmpDate ? new Date(data.lmpDate) : null;
  let eddDate = data.eddDate ? new Date(data.eddDate) : null;
  if (!eddDate && lmpDate) eddDate = new Date(lmpDate.getTime() + EDD_OFFSET_DAYS * DAY_MS);
  if (lmpDate && isNaN(lmpDate.getTime())) lmpDate = null;
  if (eddDate && isNaN(eddDate.getTime())) eddDate = null;

  const created = await getDb().pregnancy.create({
    data: {
      patientId: profile.id,
      lmpDate,
      eddDate,
      gravida: data.gravida != null ? data.gravida : null,
      para: data.para != null ? data.para : null,
      registeredById: actor.id,
    },
    include: PREGNANCY_INCLUDE,
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'PREGNANCY_REGISTERED',
    entityType: 'Pregnancy',
    entityId: created.id,
    metaJson: { patientId: profile.id },
  });

  return toPregnancyDto(created, new Date());
}

async function listPregnancies(actor, filters = {}) {
  await assertRoles(actor, CLINICAL_ROLES.concat(['ASHA_WORKER']));

  const statusFilter = ['ACTIVE', 'CONCLUDED'].includes(filters.status) ? filters.status : 'ACTIVE';
  const take = Math.min(Number(filters.take) > 0 ? Number(filters.take) : 50, 100);

  const rows = await getDb().pregnancy.findMany({
    where: { status: statusFilter },
    orderBy: { createdAt: 'asc' },
    take,
    include: PREGNANCY_INCLUDE,
  });

  return {
    pregnancies: rows.map((row) => toPregnancyDto(row, new Date())),
    total: rows.length,
    scope:
      actor.role === 'ASHA_WORKER'
        ? 'COMMUNITY_REGISTER: all tracked pregnancies in the shared register'
        : actor.role === 'DOCTOR'
          ? 'CLINICAL_REGISTER'
          : 'ALL',
  };
}

async function myPregnancy(actor) {
  await assertRoles(actor, ['PATIENT'], 'Only patients have a personal pregnancy tracker');
  const profile = await getDb().patientProfile.findUnique({ where: { userId: actor.id } });
  if (!profile) return { pregnancy: null };
  const pregnancy = await getDb().pregnancy.findFirst({
    where: { patientId: profile.id, status: 'ACTIVE' },
    include: PREGNANCY_INCLUDE,
  });
  if (!pregnancy) return { pregnancy: null };

  const dto = toPregnancyDto(pregnancy, new Date());
  let nextAntenatal = null;
  if (dto.lastAncVisit) {
    const daysSince = daysBetween(new Date(dto.lastAncVisit.recordedAt), new Date());
    nextAntenatal =
      daysSince >= ANC_CADENCE_DAYS
        ? 'ANC visit overdue — due since ' + daysSince + ' days ago (monthly cadence)'
        : 'Next routine ANC check in ' + (ANC_CADENCE_DAYS - daysSince) + ' days';
  } else if (dto.gestationalWeeks != null) {
    nextAntenatal = 'No ANC visit recorded yet — book the first check-up';
  }
  return { pregnancy: { ...dto, nextAntenatal } };
}

function visitFlags(data) {
  const flags = [];
  if ((data.systolic != null && data.systolic >= 140) || (data.diastolic != null && data.diastolic >= 90)) {
    flags.push({ kind: 'HIGH_BP', detail: 'BP at or above 140/90 — clinician review / referral advised' });
  }
  if (data.hemoglobin != null && data.hemoglobin < 11) {
    flags.push({ kind: 'ANEMIA', detail: 'Hemoglobin below 11 g/dL — below WHO pregnancy threshold' });
  }
  return flags;
}

async function recordVisit(actor, pregnancyId, data) {
  await assertRoles(actor, FIELD_ROLES);

  const pregnancy = await getPregnancyOr404(pregnancyId);

  if (data.visitType === 'ANC') {
    if (pregnancy.status !== 'ACTIVE') {
      throw ApiError.conflict('PREGNANCY_NOT_ACTIVE', 'ANC visits can only be recorded while the pregnancy is active');
    }
  } else if (!pregnancy.deliveredAt) {
    throw ApiError.badRequest('PNC_BEFORE_DELIVERY', 'PNC visits require a recorded delivery date first');
  }

  const visit = await getDb().maternalVisit.create({
    data: {
      pregnancyId: pregnancy.id,
      visitType: data.visitType,
      systolic: data.systolic != null ? data.systolic : null,
      diastolic: data.diastolic != null ? data.diastolic : null,
      weightKg: data.weightKg != null ? data.weightKg : null,
      hemoglobin: data.hemoglobin != null ? data.hemoglobin : null,
      notes: data.notes ? String(data.notes).slice(0, 2000) : null,
      recordedById: actor.id,
    },
    include: { recordedBy: { select: { name: true } } },
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'MATERNAL_VISIT_RECORDED',
    entityType: 'MaternalVisit',
    entityId: visit.id,
    metaJson: { pregnancyId: pregnancy.id, visitType: visit.visitType },
  });

  return { visit: toVisitDto(visit), flags: visitFlags(data) };
}

async function concludePregnancy(actor, pregnancyId, data) {
  await assertRoles(actor, ['DOCTOR', 'ADMIN'], 'Only clinicians can conclude a pregnancy record');
  const pregnancy = await getPregnancyOr404(pregnancyId);
  if (pregnancy.status !== 'ACTIVE') {
    throw ApiError.conflict('PREGNANCY_NOT_ACTIVE', 'This pregnancy record is already concluded');
  }
  const deliveredAt = data && data.deliveredAt ? new Date(data.deliveredAt) : new Date();

  const updated = await getDb().pregnancy.update({
    where: { id: pregnancy.id },
    data: { status: 'CONCLUDED', deliveredAt },
    include: PREGNANCY_INCLUDE,
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'PREGNANCY_CONCLUDED',
    entityType: 'Pregnancy',
    entityId: pregnancy.id,
    metaJson: { deliveredAt: deliveredAt.toISOString() },
  });

  return toPregnancyDto(updated, new Date());
}

module.exports = { createPregnancy, listPregnancies, myPregnancy, recordVisit, concludePregnancy };
