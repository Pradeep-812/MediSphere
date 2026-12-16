const doctorRepo = require('../repositories/doctor.repository');
const auditLogRepo = require('../repositories/auditLog.repository');
const notificationRepo = require('../repositories/notification.repository');
const ApiError = require('../utils/ApiError');
const geocoding = require('../utils/geocoding');
const { getDb } = require('../config/database');

function toDoctorDto(profile) {
  if (!profile) return null;
  const modes = [...new Set((profile.availability || []).map((window) => window.mode))];
  const primaryLocation = (profile.locations || []).find((location) => location.isPrimary) ||
    (profile.locations || [])[0] || null;

  return {
    id: profile.id,
    name: profile.user ? profile.user.name : 'Unknown',
    specialtyName: profile.specialty ? profile.specialty.name : null,
    specialty: profile.specialty ? profile.specialty.name : null,
    bio: profile.bio || null,
    experienceYears: profile.experienceYears,
    experience: profile.experienceYears,
    consultationFee: profile.consultationFee ? Number(profile.consultationFee) : null,
    fee: profile.consultationFee ? Number(profile.consultationFee) : null,
    verificationStatus: profile.verificationStatus,
    languages: profile.languages || [],
    hospitalName: primaryLocation ? primaryLocation.hospital.name : null,
    hospital: primaryLocation ? primaryLocation.hospital.name : null,
    city: primaryLocation ? primaryLocation.hospital.city : null,
    modes: modes.length > 0 ? modes : ['IN_PERSON'],
    qualifications: (profile.qualifications || []).map((qualification) => ({
      degree: qualification.degree,
      institution: qualification.institution,
      year: qualification.year,
    })),
  };
}

function buildSearchWhere({ specialty, q }) {
  const where = { verificationStatus: 'VERIFIED', user: { isActive: true } };

  if (specialty && specialty.toLowerCase() !== 'all') {
    where.specialty = { name: { equals: specialty, mode: 'insensitive' } };
  }

  if (q) {
    where.OR = [
      { user: { name: { contains: q, mode: 'insensitive' } } },
      { specialty: { name: { contains: q, mode: 'insensitive' } } },
      { bio: { contains: q, mode: 'insensitive' } },
      { locations: { some: { hospital: { name: { contains: q, mode: 'insensitive' } } } } },
    ];
  }
  return where;
}

function filterByMode(list, mode) {
  if (!mode || mode === 'all') return list;
  const wanted = mode === 'online' ? 'VIDEO' : mode === 'in-person' ? 'IN_PERSON' : mode.toUpperCase();
  return list.filter((doctor) => doctor.modes.includes(wanted));
}

async function search(filters = {}) {
  let list = await doctorRepo.list(buildSearchWhere(filters));
  list = filterByMode(list, filters.mode);

  const dtos = list.map(toDoctorDto);
  const page = Number(filters.page) || 1;
  const take = Math.min(Number(filters.take) || 50, 100);

  return { doctors: dtos.slice(0, take), total: dtos.length, page };
}

async function getById(doctorId) {
  const profile = await doctorRepo.findById(doctorId);
  if (!profile || !profile.user.isActive) throw ApiError.notFound('DOCTOR_NOT_FOUND');

  const dto = toDoctorDto(profile);
  dto.locations = (profile.locations || []).map((location) => ({
    hospitalId: location.hospitalId,
    hospitalName: location.hospital.name,
    address: location.hospital.address,
    city: location.hospital.city,
    roomNumber: location.roomNumber,
    isPrimary: location.isPrimary,
  }));
  dto.availability = (profile.availability || [])
    .filter((window) => window.isActive)
    .map((window) => ({
      dayOfWeek: window.dayOfWeek,
      startTime: window.startTime,
      endTime: window.endTime,
      slotMinutes: window.slotMinutes,
      mode: window.mode,
    }));
  return dto;
}

async function nearby(query = {}) {
  const requestedRadius = Number(query.radiusKm);
  const radiusKm = Number.isFinite(requestedRadius)
    ? Math.min(Math.max(requestedRadius, 1), 200)
    : 25;
  const point = geocoding.resolvePoint(query);

  const where = buildSearchWhere({ specialty: query.specialty, q: query.q });
  const doctors = await getDb().doctorProfile.findMany({
    where,
    include: {
      user: { select: { name: true } },
      specialty: true,
      qualifications: true,
      availability: true,
      locations: { include: { hospital: true } },
    },
  });

  const results = [];
  let skippedWithoutLocation = 0;

  for (const profile of doctors) {
    const dto = toDoctorDto(profile);
    if (query.mode && query.mode !== 'all' && !filterByMode([dto], query.mode).length) continue;

    let nearest = null;
    for (const location of profile.locations || []) {
      const hospital = location.hospital;
      let coords = null;
      let accuracy = 'gps';
      if (hospital.latitude !== null && hospital.latitude !== undefined &&
          hospital.longitude !== null && hospital.longitude !== undefined) {
        coords = { latitude: hospital.latitude, longitude: hospital.longitude };
      } else {
        const cityPoint = geocoding.lookupCity(hospital.city);
        if (cityPoint) {
          coords = cityPoint;
          accuracy = 'city';
        }
      }
      if (!coords) continue;
      const distanceKm = geocoding.haversineKm(
        point.latitude,
        point.longitude,
        coords.latitude,
        coords.longitude
      );
      if (!nearest || distanceKm < nearest.distanceKm) {
        nearest = {
          distanceKm: Math.round(distanceKm * 10) / 10,
          accuracy,
          hospitalName: hospital.name,
          city: hospital.city,
          address: hospital.address,
        };
      }
    }

    if (!nearest) {
      skippedWithoutLocation += 1;
      continue;
    }
    results.push({ ...dto, ...nearest });
  }

  results.sort((a, b) => {
    if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    return (b.experienceYears || 0) - (a.experienceYears || 0);
  });

  const inRadius = results.filter((row) => row.distanceKm <= radiusKm);
  const take = Math.min(Number(query.take) || 50, 100);

  return {
    center: { latitude: point.latitude, longitude: point.longitude, source: point.source },
    radiusKm,
    total: inRadius.length,
    doctors: inRadius.slice(0, take),
    skippedWithoutLocation,
    note:
      'Distances are straight-line (haversine). Hospital GPS coordinates when available, otherwise city-level offline geocoding.',
  };
}

async function clinicalQueue(actor) {
  const doctor = await getDb().doctorProfile.findUnique({ where: { userId: actor.id } });
  if (!doctor) throw ApiError.forbidden('NOT_A_DOCTOR', 'Only doctors have a clinical queue');

  const appointments = await getDb().appointment.findMany({
    where: { doctorId: doctor.id, status: { in: ['PENDING', 'CONFIRMED'] } },
    include: {
      patient: { include: { user: { select: { name: true } } } },
      triageResult: { select: { level: true, riskCategory: true, advice: true } },
    },
    orderBy: { scheduledAt: 'asc' },
    take: 100,
  });

  const URGENCY_RANK = { EMERGENCY: 0, URGENT: 1, ROUTINE_CLINIC: 2, SELF_CARE: 3 };

  const urgentFirst = appointments
    .map((appointment) => {
      const urgency =
        appointment.urgencyLevel ||
        (appointment.triageResult ? appointment.triageResult.level : null) ||
        null;
      return {
        appointmentId: appointment.id,
        patientName: appointment.patient.user.name,
        scheduledAt: appointment.scheduledAt.toISOString(),
        mode: appointment.mode,
        status: appointment.status,
        reason: appointment.reason,
        urgency,
        riskCategory:
          appointment.urgencyCategory ||
          (appointment.triageResult ? appointment.triageResult.riskCategory : null),
        triageAdvice: appointment.triageResult
          ? String(appointment.triageResult.advice).slice(0, 140)
          : null,
      };
    })
    .sort((a, b) => {
      const rankA = a.urgency && URGENCY_RANK[a.urgency] !== undefined ? URGENCY_RANK[a.urgency] : 4;
      const rankB = b.urgency && URGENCY_RANK[b.urgency] !== undefined ? URGENCY_RANK[b.urgency] : 4;
      if (rankA !== rankB) return rankA - rankB;
      return a.scheduledAt.localeCompare(b.scheduledAt);
    });

  const withTriage = urgentFirst.filter((row) => row.urgency).length;

  return {
    queue: urgentFirst,
    note:
      'Rows linked to triage results are ranked urgent-first; the rest follow chronologically.',
    triageLinkedCount: withTriage,
  };
}

async function pendingList() {
  const profiles = await doctorRepo.listPending();
  return profiles.map(toDoctorDto);
}

async function setVerification(adminActor, doctorId, decision) {
  const status = decision === 'approve' ? 'VERIFIED' : 'REJECTED';
  const existing = await doctorRepo.findById(doctorId);
  if (!existing) throw ApiError.notFound('DOCTOR_NOT_FOUND');

  const updated = await doctorRepo.setVerification(doctorId, {
    verificationStatus: status,
    verifiedAt: new Date(),
    verifiedById: adminActor.id,
  });

  await auditLogRepo.create({
    actorId: adminActor.id,
    action: `DOCTOR_${status}`,
    entityType: 'DoctorProfile',
    entityId: doctorId,
    metaJson: { doctorName: updated.user.name },
  });

  await notificationRepo.create({
    userId: updated.userId,
    title: `Verification ${status.toLowerCase()}`,
    body:
      status === 'VERIFIED'
        ? 'Your MediSphere doctor account is verified. Patients can now find and book you.'
        : 'Your doctor verification was not approved. Please contact the platform administrator.',
    relatedType: 'DOCTOR_PROFILE',
    relatedId: doctorId,
  });

  return toDoctorDto(updated);
}

module.exports = { search, getById, nearby, clinicalQueue, toDoctorDto, pendingList, setVerification };
