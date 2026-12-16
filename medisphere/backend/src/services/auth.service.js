const userRepo = require('../repositories/user.repository');
const patientRepo = require('../repositories/patient.repository');
const auditLogRepo = require('../repositories/auditLog.repository');
const { signForUser } = require('../utils/jwt');
const { hashPassword, verifyPassword } = require('../utils/password');
const ApiError = require('../utils/ApiError');
const { getDb } = require('../config/database');

const SELF_SERVE_ROLES = {
  patient: 'PATIENT',
  PATIENT: 'PATIENT',
  asha: 'ASHA_WORKER',
  ASHA: 'ASHA_WORKER',
  ASHA_WORKER: 'ASHA_WORKER',
  doctor: 'DOCTOR',
  DOCTOR: 'DOCTOR',
};

function toPublicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

function normalizeRole(roleInput) {
  const mapped = SELF_SERVE_ROLES[String(roleInput || 'PATIENT')];
  if (!mapped) {
    throw ApiError.badRequest(
      'ROLE_NOT_SELF_SERVE',
      'Public registration is limited to PATIENT, ASHA_WORKER and DOCTOR accounts'
    );
  }
  return mapped;
}

async function register({ name, email, username, password, role }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const normalizedUsername = username ? String(username).trim().toLowerCase() : null;
  const finalRole = normalizeRole(role);
  const displayName = (name && String(name).trim()) || normalizedUsername || normalizedEmail.split('@')[0];

  const existing = await getDb().user.findFirst({
    where: { OR: [{ email: normalizedEmail }, ...(normalizedUsername ? [{ username: normalizedUsername }] : [])] },
  });
  if (existing) throw ApiError.conflict('ACCOUNT_EXISTS', 'An account with this email or username already exists');

  const passwordHash = await hashPassword(password);

  const user = await getDb().user.create({
    data: {
      name: displayName,
      email: normalizedEmail,
      username: normalizedUsername,
      passwordHash,
      role: finalRole,
    },
  });

  if (finalRole === 'PATIENT') {
    await patientRepo.create({ userId: user.id });
  }
  if (finalRole === 'DOCTOR') {
    await getDb().doctorProfile.create({ data: { userId: user.id, verificationStatus: 'PENDING' } });
  }

  await auditLogRepo.create({
    actorId: user.id,
    action: 'AUTH_REGISTER',
    entityType: 'User',
    entityId: user.id,
    metaJson: { role: finalRole },
  });

  return { token: signForUser(user), user: toPublicUser(user) };
}

async function login({ identifier, password }) {
  const key = String(identifier).trim().toLowerCase();
  const db = getDb();

  const user = key.includes('@')
    ? await db.user.findUnique({ where: { email: key } })
    : (await db.user.findUnique({ where: { username: key } })) ||
      (await db.user.findUnique({ where: { email: key } }));

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw ApiError.unauthorized('AUTH_INVALID_CREDENTIALS', 'Invalid credentials');
  }
  if (!user.isActive) {
    throw ApiError.forbidden('ACCOUNT_DISABLED', 'This account has been deactivated');
  }

  await auditLogRepo.create({
    actorId: user.id,
    action: 'AUTH_LOGIN',
    entityType: 'User',
    entityId: user.id,
  });

  return { token: signForUser(user), user: toPublicUser(user) };
}

async function me(userId) {
  const user = await userRepo.findById(userId);
  if (!user) throw ApiError.notFound('USER_NOT_FOUND');

  const base = toPublicUser(user);
  base.phone = user.phone;

  if (user.role === 'PATIENT') {
    const profile = await patientRepo.findByUserId(userId);
    base.patientProfileId = profile ? profile.id : null;
  }
  if (user.role === 'DOCTOR') {
    const profile = await getDb().doctorProfile.findUnique({
      where: { userId },
      select: { id: true, verificationStatus: true, specialty: { select: { name: true } } },
    });
    base.doctorProfileId = profile ? profile.id : null;
    base.verificationStatus = profile ? profile.verificationStatus : null;
    base.specialtyName = profile && profile.specialty ? profile.specialty.name : null;
  }
  return { user: base };
}

async function requestPasswordReset(email) {
  const normalized = String(email).trim().toLowerCase();
  const user = await getDb().user.findUnique({ where: { email: normalized } });
  if (user) {
    await getDb().notification.create({
      data: {
        userId: user.id,
        channel: 'EMAIL',
        status: 'FAILED',
        title: 'Password reset requested',
        body: 'Email delivery is not configured yet (planned Phase 9). Please contact an administrator to reset your password.',
      },
    });
  }
  return {
    accepted: true,
    message:
      'If that address belongs to an account, a reset message will be delivered once email delivery is configured.',
  };
}

module.exports = { register, login, me, requestPasswordReset, toPublicUser };
