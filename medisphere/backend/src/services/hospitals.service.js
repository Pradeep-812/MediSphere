const auditLogRepo = require('../repositories/auditLog.repository');
const ApiError = require('../utils/ApiError');
const { getDb } = require('../config/database');

function toHospitalDto(hospital) {
  return {
    id: hospital.id,
    name: hospital.name,
    address: hospital.address,
    city: hospital.city,
    state: hospital.state,
    phone: hospital.phone,
    email: hospital.email,
    doctorCount: hospital._count ? hospital._count.doctorLocations : undefined,
  };
}

async function listHospitals() {
  const hospitals = await getDb().hospital.findMany({
    include: { _count: { select: { doctorLocations: true } } },
    orderBy: { name: 'asc' },
  });
  return { hospitals: hospitals.map(toHospitalDto) };
}

async function createHospital(adminActor, data) {
  const existing = await getDb().hospital.findFirst({ where: { name: data.name } });
  if (existing) throw ApiError.conflict('HOSPITAL_EXISTS', 'A hospital with this name already exists');
  const created = await getDb().hospital.create({ data });
  await auditLogRepo.create({
    actorId: adminActor.id,
    action: 'HOSPITAL_CREATED',
    entityType: 'Hospital',
    entityId: created.id,
    metaJson: { name: created.name },
  });
  return created;
}

async function listSpecialties() {
  const specialties = await getDb().specialty.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { doctors: true } } },
  });
  return {
    specialties: specialties.map((specialty) => ({
      id: specialty.id,
      name: specialty.name,
      description: specialty.description,
      doctorCount: specialty._count.doctors,
    })),
  };
}

async function createSpecialty(adminActor, data) {
  const existing = await getDb().specialty.findUnique({ where: { name: data.name } });
  if (existing) throw ApiError.conflict('SPECIALTY_EXISTS', 'This specialty already exists');
  const created = await getDb().specialty.create({ data });
  await auditLogRepo.create({
    actorId: adminActor.id,
    action: 'SPECIALTY_CREATED',
    entityType: 'Specialty',
    entityId: created.id,
    metaJson: { name: created.name },
  });
  return created;
}

module.exports = { listHospitals, createHospital, listSpecialties, createSpecialty };
