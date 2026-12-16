const { getDb } = require('../config/database');
const ApiError = require('../utils/ApiError');

async function ownPatientProfile(actor) {
  return getDb().patientProfile.findUnique({ where: { userId: actor.id } });
}

async function ownDoctorProfile(actor) {
  return getDb().doctorProfile.findUnique({ where: { userId: actor.id } });
}

async function hasDoctorRelationship(actor, patientId) {
  const doctor = await ownDoctorProfile(actor);
  if (!doctor) return false;
  const count = await getDb().appointment.count({
    where: {
      doctorId: doctor.id,
      patientId,
      status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED'] },
    },
  });
  return count > 0;
}

async function canAccessPatient(actor, patientId) {
  if (!actor || !patientId) return false;

  if (actor.role === 'ADMIN' || actor.role === 'HOSPITAL_ADMIN') return true;

  if (actor.role === 'PATIENT') {
    const profile = await ownPatientProfile(actor);
    return Boolean(profile && profile.id === patientId);
  }

  if (actor.role === 'DOCTOR') {
    return hasDoctorRelationship(actor, patientId);
  }

  return false;
}

async function resolveTargetPatientId(actor, requestedPatientId) {
  if (requestedPatientId) {
    const allowed = await canAccessPatient(actor, requestedPatientId);
    if (!allowed) {
      throw ApiError.forbidden('FORBIDDEN_PATIENT', 'You do not have access to this patient');
    }
    return requestedPatientId;
  }

  const profile = await ownPatientProfile(actor);
  if (!profile) throw ApiError.notFound('PATIENT_PROFILE_MISSING', 'Complete your patient profile first');
  return profile.id;
}

module.exports = {
  ownPatientProfile,
  ownDoctorProfile,
  canAccessPatient,
  resolveTargetPatientId,
};
