const appointmentsService = require('../services/appointments.service');
const availabilityService = require('../services/availability.service');
const asyncHandler = require('../utils/asyncHandler');

exports.getAvailability = asyncHandler(async (req, res) => {
  const { doctor, date, mode } = req.query;
  if (!doctor || !date) {
    return res.status(400).json({
      error: { code: 'MISSING_PARAMS', message: 'doctor and date query parameters are required' },
    });
  }
  res.json(await availabilityService.getAvailability({ doctorId: doctor, date, mode }));
});

exports.book = asyncHandler(async (req, res) => {
  const payload = await appointmentsService.book({
    actor: req.user,
    doctorId: req.body.doctor,
    date: req.body.date,
    time: req.body.time,
    mode: req.body.mode,
    reason: req.body.reason,
    triageResultId: req.body.triageResultId,
  });
  res.status(201).json(payload);
});

exports.listMine = asyncHandler(async (req, res) => {
  res.json(await appointmentsService.listMine(req.user, req.query));
});

exports.getOne = asyncHandler(async (req, res) => {
  res.json(await appointmentsService.getByIdForActor(req.params.id, req.user));
});

exports.cancel = asyncHandler(async (req, res) => {
  res.json(await appointmentsService.cancel(req.params.id, req.user, req.body.reason));
});

exports.setStatus = asyncHandler(async (req, res) => {
  res.json(await appointmentsService.setStatus(req.params.id, req.user, req.body.status));
});

exports.accept = asyncHandler(async (req, res) => {
  res.json(await appointmentsService.acceptAppointment(req.params.id, req.user));
});

exports.reject = asyncHandler(async (req, res) => {
  res.json(await appointmentsService.rejectAppointment(req.params.id, req.user, req.body.reason));
});

exports.reschedule = asyncHandler(async (req, res) => {
  res.json(
    await appointmentsService.reschedule(req.params.id, req.user, {
      date: req.body.date,
      time: req.body.time,
    })
  );
});
