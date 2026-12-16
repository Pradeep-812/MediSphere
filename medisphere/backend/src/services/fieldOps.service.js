const ApiError = require('../utils/ApiError');
const auditLogRepo = require('../repositories/auditLog.repository');
const { getDb } = require('../config/database');

function requireFieldRole(actor) {
  if (!actor || !['ASHA_WORKER', 'ADMIN'].includes(actor.role)) {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'Field operations are available to ASHA workers and admins only');
  }
}

function isFieldAdmin(actor) {
  return actor.role === 'ADMIN';
}

function toHouseholdDto(h) {
  const visits = h.visits || [];
  const last = visits[0] || null;
  return {
    id: h.id,
    headName: h.headName,
    phone: h.phone,
    village: h.village,
    rationCategory: h.rationCategory,
    gps: h.gpsLat != null && h.gpsLng != null ? { lat: h.gpsLat, lng: h.gpsLng } : null,
    registeredByName: h.registeredBy ? h.registeredBy.name : null,
    visitCount: typeof h._count === 'object' && h._count ? h._count.visits : visits.length,
    lastVisitAt: last ? last.checkInAt.toISOString() : null,
    openVisit: visits.find((v) => v.status === 'OPEN') || null,
    createdAt: h.createdAt.toISOString(),
  };
}

function toVisitDto(v) {
  return {
    id: v.id,
    householdId: v.householdId,
    householdName: v.household ? v.household.headName : null,
    type: v.type,
    status: v.status,
    notes: v.notes,
    vitals: {
      systolic: v.systolic,
      diastolic: v.diastolic,
      hemoglobin: v.hemoglobin,
      weightKg: v.weightKg,
      dangerSymptoms: v.dangerSymptoms,
    },
    gps: v.gpsLat != null && v.gpsLng != null ? { lat: v.gpsLat, lng: v.gpsLng } : null,
    checkInAt: v.checkInAt.toISOString(),
    checkedOutAt: v.checkedOutAt ? v.checkedOutAt.toISOString() : null,
    durationMin: v.durationMin,
  };
}

async function createHousehold(actor, data) {
  requireFieldRole(actor);
  const created = await getDb().household.create({
    data: {
      headName: String(data.headName).slice(0, 120),
      phone: data.phone ? String(data.phone).slice(0, 20) : null,
      village: data.village ? String(data.village).slice(0, 120) : null,
      address: data.address ? String(data.address).slice(0, 300) : null,
      rationCategory: data.rationCategory || 'NONE',
      gpsLat: typeof data.gpsLat === 'number' ? data.gpsLat : null,
      gpsLng: typeof data.gpsLng === 'number' ? data.gpsLng : null,
      registeredById: actor.id,
    },
    include: { registeredBy: { select: { name: true } } },
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'HOUSEHOLD_REGISTERED',
    entityType: 'Household',
    entityId: created.id,
    metaJson: { village: created.village, rationCategory: created.rationCategory },
  });

  return toHouseholdDto(created);
}

async function listHouseholds(actor) {
  requireFieldRole(actor);
  const where = isFieldAdmin(actor) ? {} : { registeredById: actor.id };
  const rows = await getDb().household.findMany({
    where,
    include: {
      registeredBy: { select: { name: true } },
      _count: { select: { visits: true } },
      visits: { orderBy: { checkInAt: 'desc' }, take: 1 },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return {
    households: rows.map(toHouseholdDto),
    scopeNote: isFieldAdmin(actor)
      ? 'Showing all households across workers.'
      : 'Showing households you registered.',
  };
}

async function requireOwnHousehold(actor, householdId) {
  if (!householdId) return null;
  const row = await getDb().household.findUnique({ where: { id: householdId } });
  if (!row) throw ApiError.notFound('HOUSEHOLD_NOT_FOUND');
  if (!isFieldAdmin(actor) && row.registeredById !== actor.id) {
    throw ApiError.forbidden('FORBIDDEN_RESOURCE', 'This household was registered by another worker');
  }
  return row;
}

async function checkIn(actor, data) {
  requireFieldRole(actor);
  await requireOwnHousehold(actor, data.householdId);

  const open = await getDb().fieldVisit.findFirst({
    where: { createdById: actor.id, status: 'OPEN' },
  });
  if (open) {
    throw ApiError.conflict(
      'VISIT_ALREADY_OPEN',
      `You already have an open visit (${open.id}) — check out before starting a new one`
    );
  }

  if (data.gpsLat == null || data.gpsLng == null) {
    throw ApiError.badRequest('GPS_REQUIRED', 'GPS coordinates are required for a field check-in');
  }

  const created = await getDb().fieldVisit.create({
    data: {
      householdId: data.householdId || undefined,
      type: data.type || 'GENERAL',
      gpsLat: data.gpsLat,
      gpsLng: data.gpsLng,
      notes: data.notes ? String(data.notes).slice(0, 1000) : null,
      createdById: actor.id,
    },
    include: { household: { select: { headName: true } } },
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'FIELD_CHECKIN',
    entityType: 'FieldVisit',
    entityId: created.id,
    metaJson: { householdId: data.householdId || null, type: created.type },
  });

  return toVisitDto(created);
}

async function checkOut(visitId, actor, data) {
  requireFieldRole(actor);
  const visit = await getDb().fieldVisit.findUnique({ where: { id: visitId } });
  if (!visit) throw ApiError.notFound('VISIT_NOT_FOUND');
  if (!isFieldAdmin(actor) && visit.createdById !== actor.id) {
    throw ApiError.forbidden('FORBIDDEN_RESOURCE', 'This visit belongs to another worker');
  }
  if (visit.status === 'CLOSED') throw ApiError.conflict('ALREADY_CLOSED', 'This visit is already closed');

  const now = new Date();
  const durationMin = Math.max(1, Math.round((now - visit.checkInAt) / 60000));
  const updated = await getDb().fieldVisit.update({
    where: { id: visitId },
    data: {
      status: 'CLOSED',
      checkedOutAt: now,
      durationMin,
      notes: data.notes ? String(data.notes).slice(0, 1000) : visit.notes,
      systolic: Number.isFinite(Number(data.systolic)) ? Number(data.systolic) : visit.systolic,
      diastolic: Number.isFinite(Number(data.diastolic)) ? Number(data.diastolic) : visit.diastolic,
      hemoglobin: Number.isFinite(Number(data.hemoglobin)) ? Number(data.hemoglobin) : visit.hemoglobin,
      weightKg: Number.isFinite(Number(data.weightKg)) ? Number(data.weightKg) : visit.weightKg,
      dangerSymptoms: data.dangerSymptoms
        ? String(data.dangerSymptoms).slice(0, 300)
        : visit.dangerSymptoms,
    },
    include: { household: { select: { headName: true } } },
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'FIELD_CHECKOUT',
    entityType: 'FieldVisit',
    entityId: updated.id,
    metaJson: { durationMin, dangerSymptoms: updated.dangerSymptoms },
  });

  return toVisitDto(updated);
}

async function listMyVisits(actor, filters = {}) {
  requireFieldRole(actor);
  const where = isFieldAdmin(actor) && filters.all === 'true' ? {} : { createdById: actor.id };
  const rows = await getDb().fieldVisit.findMany({
    where,
    include: { household: { select: { headName: true } } },
    orderBy: { checkInAt: 'desc' },
    take: Math.min(Number(filters.take) || 15, 50),
  });
  return { visits: rows.map(toVisitDto) };
}

module.exports = { createHousehold, listHouseholds, checkIn, checkOut, listMyVisits };
