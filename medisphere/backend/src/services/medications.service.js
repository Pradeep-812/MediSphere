const { getDb } = require('../config/database');
const auditLogRepo = require('../repositories/auditLog.repository');
const ApiError = require('../utils/ApiError');

const DAY_MS = 24 * 3600 * 1000;

function startOfUtcDay(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function toMedicationDto(med, now) {
  const dayStart = startOfUtcDay(now).getTime();
  const todays = med.doses.filter((d) => d.takenAt.getTime() >= dayStart);
  const takenToday = todays.find((d) => d.status === 'TAKEN') || null;
  return {
    id: med.id,
    name: med.name,
    dosage: med.dosage,
    instruction: med.instruction,
    takenToday: Boolean(takenToday),
    takenAtToday: takenToday ? takenToday.takenAt.toISOString() : null,
  };
}

async function getOwnProfile(actor) {
  if (!actor || actor.role !== 'PATIENT') {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'Only patients manage their own medication list');
  }
  const profile = await getDb().patientProfile.findUnique({ where: { userId: actor.id } });
  if (!profile) throw ApiError.notFound('PROFILE_NOT_FOUND');
  return profile;
}

async function listMine(actor) {
  const profile = await getOwnProfile(actor);
  const now = new Date();
  const weekAgo = new Date(startOfUtcDay(now).getTime() - 6 * DAY_MS);

  const meds = await getDb().medication.findMany({
    where: { patientId: profile.id, active: true },
    orderBy: { createdAt: 'asc' },
    include: { doses: { where: { takenAt: { gte: weekAgo } }, orderBy: { takenAt: 'desc' } } },
  });

  const medications = meds.map((med) => toMedicationDto(med, now));
  const weekDoses = meds.reduce((sum, med) => sum + med.doses.length, 0);

  return {
    medications,
    counts: {
      total: medications.length,
      takenToday: medications.filter((m) => m.takenToday).length,
      loggedLast7Days: weekDoses,
    },
    generatedAt: now.toISOString(),
    note: 'Day boundaries are UTC. Mark doses honestly — this list is yours alone.',
  };
}

async function addMine(actor, data) {
  const profile = await getOwnProfile(actor);
  const created = await getDb().medication.create({
    data: {
      patientId: profile.id,
      name: String(data.name).trim().slice(0, 120),
      dosage: data.dosage ? String(data.dosage).trim().slice(0, 80) : null,
      instruction: data.instruction ? String(data.instruction).trim().slice(0, 160) : null,
      createdById: actor.id,
    },
  });
  await auditLogRepo.create({
    actorId: actor.id,
    action: 'MEDICATION_ADDED',
    entityType: 'Medication',
    entityId: created.id,
    metaJson: { patientId: profile.id },
  });
  return toMedicationDto({ ...created, doses: [] }, new Date());
}

async function getOwnedMedication(actor, medicationId) {
  const profile = await getOwnProfile(actor);
  const med = await getDb().medication.findFirst({
    where: { id: medicationId, patientId: profile.id },
  });
  if (!med) throw ApiError.notFound('MEDICATION_NOT_FOUND', 'No such medicine in your list');
  return med;
}

async function toggleToday(actor, medicationId, { taken }) {
  const med = await getOwnedMedication(actor, medicationId);
  const now = new Date();
  const dayStart = startOfUtcDay(now);

  if (taken) {
    const existing = await getDb().medicationDose.findFirst({
      where: { medicationId: med.id, status: 'TAKEN', takenAt: { gte: dayStart } },
    });
    if (!existing) {
      await getDb().medicationDose.create({ data: { medicationId: med.id, status: 'TAKEN' } });
      await auditLogRepo.create({
        actorId: actor.id,
        action: 'MEDICATION_DOSE_TAKEN',
        entityType: 'Medication',
        entityId: med.id,
        metaJson: { day: dayStart.toISOString() },
      });
    }
  } else {
    const todays = await getDb().medicationDose.findMany({
      where: { medicationId: med.id, takenAt: { gte: dayStart } },
    });
    for (const dose of todays) {
      await getDb().medicationDose.delete({ where: { id: dose.id } });
    }
  }

  return { id: med.id, name: med.name, takenToday: Boolean(taken) };
}

async function deactivate(actor, medicationId) {
  const med = await getOwnedMedication(actor, medicationId);
  await getDb().medication.update({ where: { id: med.id }, data: { active: false } });
  await auditLogRepo.create({
    actorId: actor.id,
    action: 'MEDICATION_STOPPED',
    entityType: 'Medication',
    entityId: med.id,
  });
  return { id: med.id, active: false };
}

module.exports = { listMine, addMine, toggleToday, deactivate };
