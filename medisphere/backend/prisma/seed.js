const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const PASSWORD = 'password123';

async function upsertUser(data) {
  return prisma.user.upsert({
    where: { email: data.email },
    update: {},
    create: { ...data, passwordHash: bcrypt.hashSync(PASSWORD, 10) },
  });
}

async function ensureSpecialty(name, description) {
  return prisma.specialty.upsert({ where: { name }, update: {}, create: { name, description } });
}

async function ensureHospital(name, extra) {
  const existing = await prisma.hospital.findFirst({ where: { name } });
  if (existing) return existing;
  return prisma.hospital.create({ data: { name, ...extra } });
}

async function ensureAvailability(doctorId, rows) {
  for (const row of rows) {
    const exists = await prisma.doctorAvailability.findFirst({
      where: {
        doctorId,
        dayOfWeek: row.dayOfWeek,
        startTime: row.startTime,
        endTime: row.endTime,
        mode: row.mode,
      },
    });
    if (!exists) await prisma.doctorAvailability.create({ data: { doctorId, ...row } });
  }
}

function weekdayRange(days, startTime, endTime, mode) {
  return days.map((dayOfWeek) => ({ dayOfWeek, startTime, endTime, slotMinutes: 30, mode }));
}

async function main() {
  console.log('Seeding MediSphere database...');

  await ensureSpecialty('General Medicine', 'Primary care and general physician services');
  await ensureSpecialty('Cardiology', 'Heart and cardiovascular care');
  await ensureSpecialty('Dermatology', 'Skin, hair and nail care');
  await ensureSpecialty('Pediatrics', 'Child healthcare');
  await ensureSpecialty('Orthopaedics', 'Bones, joints and musculoskeletal care');

  const cityHospital = await ensureHospital('City Hospital Chennai', {
    address: '12 Anna Salai',
    city: 'Chennai',
    state: 'Tamil Nadu',
    phone: '+91-44-4000-1000',
    email: 'hello@cityhospital.example',
    latitude: 13.0827,
    longitude: 80.2707,
  });

  const sunrise = await ensureHospital('Sunrise Multispecialty Coimbatore', {
    address: '5 Avinashi Road',
    city: 'Coimbatore',
    state: 'Tamil Nadu',
    phone: '+91-422-4000-2000',
    email: 'care@sunrise.example',
    latitude: 11.0168,
    longitude: 76.9558,
  });

  const admin = await upsertUser({
    email: 'admin@medisphere.health',
    username: 'admin',
    name: 'System Administrator',
    role: 'ADMIN',
  });

  const priya = await upsertUser({
    email: 'priya@medisphere.health',
    username: 'priya',
    name: 'Priya Raghavan',
    role: 'HOSPITAL_ADMIN',
  });

  const john = await upsertUser({
    email: 'john.doe@example.com',
    username: 'john',
    name: 'John Doe',
    role: 'PATIENT',
  });

  const anita = await upsertUser({
    email: 'anita.kumar@example.com',
    username: 'anita',
    name: 'Anita Kumar',
    role: 'ASHA_WORKER',
  });

  const sarah = await upsertUser({
    email: 'sarah.wilson@medisphere.health',
    username: 'sarah',
    name: 'Dr. Sarah Wilson',
    role: 'DOCTOR',
  });

  const rahul = await upsertUser({
    email: 'rahul.verma@medisphere.health',
    username: 'rahul',
    name: 'Dr. Rahul Verma',
    role: 'DOCTOR',
  });

  const cardiology = await ensureSpecialty('Cardiology');
  const dermatology = await ensureSpecialty('Dermatology');

  const sarahProfile = await prisma.doctorProfile.upsert({
    where: { userId: sarah.id },
    update: {},
    create: {
      userId: sarah.id,
      specialtyId: cardiology.id,
      bio: 'Interventional cardiologist focused on preventive heart care.',
      experienceYears: 12,
      consultationFee: 600,
      languages: ['English', 'Tamil'],
      verificationStatus: 'VERIFIED',
    },
  });

  const rahulProfile = await prisma.doctorProfile.upsert({
    where: { userId: rahul.id },
    update: {},
    create: {
      userId: rahul.id,
      specialtyId: dermatology.id,
      bio: 'Consultant dermatologist with a focus on teledermatology.',
      experienceYears: 9,
      consultationFee: 450,
      languages: ['English', 'Hindi'],
      verificationStatus: 'VERIFIED',
    },
  });

  const pendingDoctorUser = await upsertUser({
    email: 'meera.nair@medisphere.health',
    username: 'meera',
    name: 'Dr. Meera Nair',
    role: 'DOCTOR',
  });

  const pediatrics = await ensureSpecialty('Pediatrics');
  await prisma.doctorProfile.upsert({
    where: { userId: pendingDoctorUser.id },
    update: {},
    create: {
      userId: pendingDoctorUser.id,
      specialtyId: pediatrics.id,
      bio: 'Awaiting credential verification.',
      experienceYears: 6,
      consultationFee: 400,
      languages: ['English', 'Malayalam'],
      verificationStatus: 'PENDING',
    },
  });

  const qualifications = [
    [sarahProfile.id, 'MBBS', 'AIIMS New Delhi', 2008],
    [sarahProfile.id, 'MD Cardiology', 'CMC Vellore', 2012],
    [rahulProfile.id, 'MBBS', 'JIPMER Puducherry', 2010],
    [rahulProfile.id, 'MD Dermatology', 'KEM Mumbai', 2014],
  ];
  for (const [doctorId, degree, institution, year] of qualifications) {
    const exists = await prisma.doctorQualification.findFirst({ where: { doctorId, degree, institution } });
    if (!exists) await prisma.doctorQualification.create({ data: { doctorId, degree, institution, year } });
  }

  const locations = [
    [sarahProfile.id, cityHospital.id, 'OPD Block A', true],
    [rahulProfile.id, sunrise.id, 'Skin Clinic 2F', true],
  ];
  for (const [doctorId, hospitalId, roomNumber, isPrimary] of locations) {
    const exists = await prisma.doctorLocation.findFirst({ where: { doctorId, hospitalId } });
    if (!exists) await prisma.doctorLocation.create({ data: { doctorId, hospitalId, roomNumber, isPrimary } });
  }

  await ensureAvailability(sarahProfile.id, [
    ...weekdayRange([1, 2, 3, 4, 5], '09:00', '17:00', 'IN_PERSON'),
    ...weekdayRange([1, 3, 5], '18:00', '20:00', 'VIDEO'),
  ]);

  await ensureAvailability(rahulProfile.id, [
    ...weekdayRange([1, 2, 3, 4, 5, 6], '10:00', '14:00', 'IN_PERSON'),
    ...weekdayRange([2, 4], '19:00', '21:00', 'VIDEO'),
  ]);

  const patientProfileExists = await prisma.patientProfile.findUnique({ where: { userId: john.id } });
  if (!patientProfileExists) {
    await prisma.patientProfile.create({
      data: {
        userId: john.id,
        dateOfBirth: new Date('1990-05-14'),
        gender: 'Male',
        bloodGroup: 'O+',
        address: '42 Besant Nagar, Chennai',
        emergencyContactName: 'Mary Doe',
        emergencyContactPhone: '+91-98400-00000',
      },
    });
  }

  console.log('Seed complete. Demo accounts (password: password123):');
  console.log('  PATIENT         john   / john.doe@example.com');
  console.log('  ASHA_WORKER     anita  / anita.kumar@example.com');
  console.log('  DOCTOR          sarah  / sarah.wilson@medisphere.health');
  console.log('  DOCTOR(pending) meera  / meera.nair@medisphere.health');
  console.log('  HOSPITAL_ADMIN  priya  / priya@medisphere.health');
  console.log(`  ADMIN           admin  / admin@medisphere.health`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
