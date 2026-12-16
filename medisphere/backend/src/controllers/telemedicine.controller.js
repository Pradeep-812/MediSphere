const telemedicineService = require('../services/telemedicine.service');
const asyncHandler = require('../utils/asyncHandler');

function publicSession(session) {
  return {
    id: session.id,
    appointmentId: session.appointmentId,
    provider: session.provider,
    status: session.status,
    startedAt: session.startedAt ? session.startedAt.toISOString() : null,
    endedAt: session.endedAt ? session.endedAt.toISOString() : null,
    createdAt: session.createdAt.toISOString(),
  };
}

exports.createSession = asyncHandler(async (req, res) => {
  const session = await telemedicineService.createSession(req.user, req.body.appointmentId);
  res.status(201).json({ session: publicSession(session) });
});

exports.getSession = asyncHandler(async (req, res) => {
  const { session, appointment } = await telemedicineService.getSession(req.params.id, req.user);
  res.json({ session: publicSession(session), appointmentId: appointment.id });
});

exports.joinSession = asyncHandler(async (req, res) => {
  res.json(await telemedicineService.joinSession(req.params.id, req.user));
});

exports.endSession = asyncHandler(async (req, res) => {
  const session = await telemedicineService.endSession(req.params.id, req.user);
  res.json({ session: publicSession(session) });
});
