const { getDb } = require('../config/database');

/* Admin analytics. Every number here comes straight from database counts —
 * nothing is estimated, cached, or padded. Empty systems return real zeros. */

async function overview() {
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);
  const endOfToday = new Date(startOfToday);
  endOfToday.setUTCDate(endOfToday.getUTCDate() + 1);
  const endOfHorizon = new Date(endOfToday);
  endOfHorizon.setUTCDate(endOfHorizon.getUTCDate() + 7);

  const [
    usersByRole,
    doctorsByVerification,
    appointmentsByStatus,
    patientsTotal,
    appointmentsToday,
    appointmentsNext7Days,
    hospitalsTotal,
    recordsTotal,
    triageResultsTotal,
    sessionsActive,
  ] = await Promise.all([
    getDb().user.groupBy({ by: ['role'], _count: { _all: true } }),
    getDb().doctorProfile.groupBy({ by: ['verificationStatus'], _count: { _all: true } }),
    getDb().appointment.groupBy({ by: ['status'], _count: { _all: true } }),
    getDb().patientProfile.count(),
    getDb().appointment.count({
      where: { scheduledAt: { gte: startOfToday, lt: endOfToday }, status: { in: ['CONFIRMED', 'COMPLETED'] } },
    }),
    getDb().appointment.count({
      where: { scheduledAt: { gte: startOfToday, lt: endOfHorizon }, status: { in: ['PENDING', 'CONFIRMED'] } },
    }),
    getDb().hospital.count(),
    getDb().medicalRecord.count(),
    getDb().triageResult.count(),
    getDb().telemedicineSession.count({ where: { status: { in: ['SCHEDULED', 'LIVE'] } } }),
  ]);

  const toMap = (rows) =>
    Object.fromEntries(rows.map((row) => [row[Object.keys(row)[0]], row._count._all]));

  return {
    usersByRole: Object.fromEntries(usersByRole.map((row) => [row.role, row._count._all])),
    doctorsByVerification: Object.fromEntries(
      doctorsByVerification.map((row) => [row.verificationStatus, row._count._all])
    ),
    appointmentsByStatus: Object.fromEntries(
      appointmentsByStatus.map((row) => [row.status, row._count._all])
    ),
    patientsTotal,
    appointmentsToday,
    appointmentsNext7Days,
    hospitalsTotal,
    recordsTotal,
    triageResultsTotal,
    telemedicineSessionsActive: sessionsActive,
    generatedAt: new Date().toISOString(),
  };
}

async function appointmentSeries(query = {}) {
  const days = Math.min(Math.max(Number(query.days) || 14, 1), 90);
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + days);

  const appointments = await getDb().appointment.findMany({
    where: { scheduledAt: { gte: start, lt: end } },
    select: { scheduledAt: true, status: true },
  });

  const buckets = [];
  for (let i = 0; i < days; i += 1) {
    const day = new Date(start);
    day.setUTCDate(day.getUTCDate() + i);
    buckets.push({
      date: day.toISOString().slice(0, 10),
      PENDING: 0,
      CONFIRMED: 0,
      COMPLETED: 0,
      CANCELLED: 0,
      NO_SHOW: 0,
      total: 0,
    });
  }

  for (const appointment of appointments) {
    const key = appointment.scheduledAt.toISOString().slice(0, 10);
    const bucket = buckets.find((b) => b.date === key);
    if (!bucket) continue;
    if (bucket[appointment.status] !== undefined) bucket[appointment.status] += 1;
    bucket.total += 1;
  }

  return { days, series: buckets };
}

module.exports = { overview, appointmentSeries };
