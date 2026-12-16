const config = require('../config');
const storage = require('../utils/storage');
const accessControl = require('./accessControl.service');
const recordRepo = require('../repositories/medicalRecord.repository');
const auditLogRepo = require('../repositories/auditLog.repository');
const notifications = require('./notifications.service');
const { getDb } = require('../config/database');
const ApiError = require('../utils/ApiError');

function toRecordDto(record) {
  return {
    id: record.id,
    type: record.type,
    title: record.title,
    notes: record.notes,
    recordDate: record.recordDate ? record.recordDate.toISOString() : null,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    hasFile: Boolean(record.storagePath),
    downloadUrl: record.storagePath ? `/api/medical-records/entry/${record.id}/download` : null,
    patient: { id: record.patient.id, name: record.patient.user.name },
    uploadedBy: record.uploadedBy ? { id: record.uploadedBy.id, name: record.uploadedBy.name } : null,
    createdAt: record.createdAt.toISOString(),
  };
}

async function listRecords(actor, requestedPatientId, filters = {}) {
  const patientId = await accessControl.resolveTargetPatientId(actor, requestedPatientId || null);
  const rows =
    actor.role === 'ADMIN' || actor.role === 'HOSPITAL_ADMIN'
      ? await (async () => {
          if (patientId) return recordRepo.listForPatient(patientId, filters);
          return recordRepo.listAll(filters);
        })()
      : await recordRepo.listForPatient(patientId, filters);

  return { records: rows.map(toRecordDto), total: rows.length };
}

async function getRecord(actor, recordId) {
  const record = await recordRepo.findById(recordId);
  if (!record) throw ApiError.notFound('RECORD_NOT_FOUND');
  const allowed = await accessControl.canAccessPatient(actor, record.patientId);
  if (!allowed) throw ApiError.forbidden('FORBIDDEN_RESOURCE', 'You do not have access to this record');
  return toRecordDto(record);
}

async function uploadRecord({ actor, file, patientId, recordType, title, notes, recordDate }) {
  if (!file) throw ApiError.badRequest('FILE_REQUIRED', 'Attach a file in the "file" field');

  const targetPatientId = await accessControl.resolveTargetPatientId(
    actor,
    patientId && patientId !== actor.id ? patientId : null
  );

  const relativePath = storage.saveBuffer(config.uploadDir, 'records', file.buffer, file.originalname);

  const created = await recordRepo.create({
    patientId: targetPatientId,
    uploadedById: actor.id,
    type: recordType,
    title: String(title || file.originalname || 'Uploaded document').slice(0, 200),
    notes: notes ? String(notes).slice(0, 2000) : null,
    recordDate: recordDate ? new Date(recordDate) : new Date(),
    mimeType: file.mimetype,
    sizeBytes: file.size,
    originalName: String(file.originalname || 'upload').slice(0, 255),
    storagePath: relativePath,
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'RECORD_UPLOADED',
    entityType: 'MedicalRecord',
    entityId: created.id,
    metaJson: { type: created.type, sizeBytes: created.sizeBytes },
  });

  return toRecordDto(created);
}

async function createClinicalNote({ actor, patientId, title, notes, recordDate }) {
  if (actor.role === 'PATIENT' && patientId) {
    throw ApiError.forbidden('FORBIDDEN_PATIENT');
  }
  const targetPatientId = await accessControl.resolveTargetPatientId(actor, patientId || null);

  const created = await recordRepo.create({
    patientId: targetPatientId,
    uploadedById: actor.id,
    type: 'CLINICAL_NOTE',
    title: String(title || 'Clinical note').slice(0, 200),
    notes: notes ? String(notes).slice(0, 5000) : null,
    recordDate: recordDate ? new Date(recordDate) : new Date(),
    sourceNote: actor.role === 'DOCTOR' ? 'DOCTOR_NOTE' : 'PATIENT_NOTE',
  });

  return toRecordDto(created);
}

async function createPrescription({ actor, patientId, title, notes, recordDate }) {
  if (!['DOCTOR', 'ADMIN'].includes(actor.role)) {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'Only clinicians can issue prescriptions');
  }
  const targetPatientId = await accessControl.resolveTargetPatientId(actor, patientId || null);

  const created = await recordRepo.create({
    patientId: targetPatientId,
    uploadedById: actor.id,
    type: 'PRESCRIPTION',
    title: String(title || 'Prescription').slice(0, 200),
    notes: String(notes).slice(0, 5000),
    recordDate: recordDate ? new Date(recordDate) : new Date(),
    sourceNote: 'DOCTOR_NOTE',
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'PRESCRIPTION_CREATED',
    entityType: 'MedicalRecord',
    entityId: created.id,
    metaJson: { patientId: targetPatientId },
  });

  try {
    const profile = await getDb().patientProfile.findUnique({
      where: { id: targetPatientId },
      select: { userId: true },
    });
    if (profile) {
      await notifications.pushToUser(profile.userId, {
        title: 'New prescription issued',
        body: `${actor.name || 'Your clinician'} added "${created.title}" to your records.`,
        relatedType: 'MEDICAL_RECORD',
        relatedId: created.id,
        kind: 'PRESCRIPTION',
      });
    }
  } catch (err) {
    // notification is best-effort; the prescription itself is already persisted
  }

  return toRecordDto(created);
}

async function listByType(actor, requestedPatientId, types) {
  if (requestedPatientId) {
    const allowed = await accessControl.canAccessPatient(actor, requestedPatientId);
    if (!allowed) throw ApiError.forbidden('FORBIDDEN_PATIENT', 'You do not have access to this patient');
    const all = await recordRepo.listForPatient(requestedPatientId, {});
    return all.filter((r) => types.includes(r.type)).map(toRecordDto);
  }

  if (actor.role === 'DOCTOR') {
    const doctor = await accessControl.ownDoctorProfile(actor);
    if (!doctor) return [];
    const db = getDb();
    const rows = await db.medicalRecord.findMany({
      where: {
        type: { in: types },
        patient: { appointments: { some: { doctorId: doctor.id, status: { in: ['COMPLETED', 'CONFIRMED', 'PENDING'] } } } },
      },
      include: { patient: { include: { user: { select: { id: true, name: true } } } }, uploadedBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map(toRecordDto);
  }

  const patientId = await accessControl.resolveTargetPatientId(actor, null);
  const all = await recordRepo.listForPatient(patientId, {});
  return all.filter((r) => types.includes(r.type)).map(toRecordDto);
}

async function openFile(actor, recordId) {
  const record = await recordRepo.findById(recordId);
  if (!record || !record.storagePath) throw ApiError.notFound('RECORD_FILE_NOT_FOUND');
  const allowed = await accessControl.canAccessPatient(actor, record.patientId);
  if (!allowed) throw ApiError.forbidden('FORBIDDEN_RESOURCE');

  try {
    return {
      absolutePath: storage.resolvePath(config.uploadDir, record.storagePath),
      fileName: record.originalName || 'record',
      mimeType: record.mimeType,
    };
  } catch (err) {
    throw ApiError.internal('Stored file path is invalid');
  }
}

module.exports = {
  listRecords,
  getRecord,
  uploadRecord,
  createClinicalNote,
  createPrescription,
  listByType,
  openFile,
  toRecordDto,
};
