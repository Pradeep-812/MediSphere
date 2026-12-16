const doctorsService = require('../services/doctors.service');
const analyticsService = require('../services/analytics.service');
const auditLogRepo = require('../repositories/auditLog.repository');
const { getDb } = require('../config/database');
const asyncHandler = require('../utils/asyncHandler');

exports.stats = asyncHandler(async (req, res) => {
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);
  const endOfToday = new Date(startOfToday);
  endOfToday.setUTCDate(endOfToday.getUTCDate() + 1);

  const [users, patients, doctorsTotal, doctorsPendingVerified, appointmentsToday] = await Promise.all([
    getDb().user.count(),
    getDb().patientProfile.count(),
    getDb().doctorProfile.count(),
    getDb().doctorProfile.count({ where: { verificationStatus: 'PENDING' } }),
    getDb().appointment.count({
      where: { scheduledAt: { gte: startOfToday, lt: endOfToday }, status: { in: ['CONFIRMED', 'COMPLETED'] } },
    }),
  ]);

  res.json({
    users,
    patients,
    doctors: doctorsTotal,
    doctorsPendingVerification: doctorsPendingVerified,
    appointmentsToday,
    generatedAt: new Date().toISOString(),
  });
});

exports.pendingDoctors = asyncHandler(async (req, res) => {
  res.json(await doctorsService.pendingList());
});

exports.verifyDoctor = asyncHandler(async (req, res) => {
  const decision = req.body.decision === 'reject' ? 'reject' : 'approve';
  res.json(await doctorsService.setVerification(req.user, req.params.id, decision));
});

exports.auditLogs = asyncHandler(async (req, res) => {
  const page = Number(req.query.page) || 1;
  const take = Math.min(Number(req.query.take) || 50, 200);
  const filters = {
    action: req.query.action,
    entityType: req.query.entityType,
    actorId: req.query.actorId,
  };
  const [logs, total] = await Promise.all([
    auditLogRepo.list({ skip: (page - 1) * take, take, filters }),
    auditLogRepo.count(filters),
  ]);
  res.json({ logs, total, page, take });
});

exports.overview = asyncHandler(async (req, res) => {
  res.json(await analyticsService.overview());
});

exports.appointmentSeries = asyncHandler(async (req, res) => {
  res.json(await analyticsService.appointmentSeries(req.query));
});

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

exports.exportAuditLogs = asyncHandler(async (req, res) => {
  const filters = {
    action: req.query.action,
    entityType: req.query.entityType,
    actorId: req.query.actorId,
  };
  const logs = await auditLogRepo.list({ skip: 0, take: 1000, filters });

  const header = ['id', 'createdAt', 'actorName', 'actorRole', 'action', 'entityType', 'entityId', 'meta'];
  const lines = [header.join(',')];
  for (const log of logs) {
    lines.push(
      [
        log.id,
        log.createdAt ? log.createdAt.toISOString() : '',
        log.actor ? log.actor.name : '',
        log.actor ? log.actor.role : '',
        log.action,
        log.entityType,
        log.entityId,
        log.metaJson ? JSON.stringify(log.metaJson) : '',
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="medisphere-audit-${stamp}.csv"`);
  res.send(lines.join('\r\n'));
});
