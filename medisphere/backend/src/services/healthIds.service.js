const ApiError = require('../utils/ApiError');
const auditLogRepo = require('../repositories/auditLog.repository');
const accessControl = require('./accessControl.service');
const { getDb } = require('../config/database');

function normalizeAbha(input) {
  const digits = String(input || '').replace(/\D/g, '');
  if (digits.length !== 14) return null;
  return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}-${digits.slice(10, 14)}`;
}

function maskAbha(abhaNumber) {
  if (!abhaNumber) return null;
  const parts = abhaNumber.split('-');
  if (parts.length !== 4) return '••••';
  return `${parts[0]}-${parts[1]}-••••-••••`;
}

async function linkAbha(actor, { abhaNumber, mobile }) {
  if (!actor || actor.role !== 'PATIENT') {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'Only patients can link an ABHA ID to their chart');
  }
  const normalized = normalizeAbha(abhaNumber);
  if (!normalized) {
    throw ApiError.badRequest('INVALID_ABHA', 'ABHA number must contain exactly 14 digits (format XX-XXXX-XXXX-XXXX)');
  }
  const profile = await accessControl.ownPatientProfile(actor);
  if (!profile) throw ApiError.notFound('PATIENT_PROFILE_MISSING', 'Complete your patient profile first');

  const clash = await getDb().patientProfile.findUnique({ where: { abhaNumber: normalized } });
  if (clash && clash.id !== profile.id) {
    throw ApiError.conflict('ABHA_ALREADY_LINKED', 'This ABHA number is already linked to another patient record');
  }

  const updated = await getDb().patientProfile.update({
    where: { id: profile.id },
    data: { abhaNumber: normalized, abhaLinkedAt: new Date() },
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'HEALTH_ID_LINKED',
    entityType: 'PatientProfile',
    entityId: updated.id,
    metaJson: { masked: maskAbha(normalized), mobileProvided: Boolean(mobile) },
  });

  return {
    linked: true,
    abhaNumberMasked: maskAbha(normalized),
    linkedAt: updated.abhaLinkedAt.toISOString(),
    note:
      'Linked locally with your consent. National sync stays disabled until the ABDM gateway credentials are configured.',
  };
}

async function myHealthId(actor) {
  if (!actor || actor.role !== 'PATIENT') {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'Only patients have a personal health ID view');
  }
  const profile = await accessControl.ownPatientProfile(actor);
  if (!profile || !profile.abhaNumber) {
    return { linked: false, abhaNumberMasked: null, linkedAt: null };
  }
  return {
    linked: true,
    abhaNumberMasked: maskAbha(profile.abhaNumber),
    linkedAt: profile.abhaLinkedAt ? profile.abhaLinkedAt.toISOString() : null,
  };
}

module.exports = { linkAbha, myHealthId, normalizeAbha, maskAbha };
