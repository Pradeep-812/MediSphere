const doctorPortal = require('../services/doctorPortal.service');
const asyncHandler = require('../utils/asyncHandler');

exports.getMyProfile = asyncHandler(async (req, res) => {
  res.json(await doctorPortal.getMyProfile(req.user));
});

exports.updateMyProfile = asyncHandler(async (req, res) => {
  res.json(await doctorPortal.updateMyProfile(req.user, req.body));
});

exports.listAvailability = asyncHandler(async (req, res) => {
  res.json(await doctorPortal.listAvailability(req.user));
});

exports.addAvailability = asyncHandler(async (req, res) => {
  const created = await doctorPortal.addAvailability(req.user, req.body);
  res.status(201).json({ availability: created });
});

exports.updateAvailability = asyncHandler(async (req, res) => {
  res.json({
    availability: await doctorPortal.updateAvailabilityWindow(req.user, req.params.id, req.body),
  });
});

exports.removeAvailability = asyncHandler(async (req, res) => {
  res.json(await doctorPortal.removeAvailability(req.user, req.params.id));
});

exports.listLeaves = asyncHandler(async (req, res) => {
  res.json(await doctorPortal.listLeaves(req.user));
});

exports.createLeave = asyncHandler(async (req, res) => {
  const leave = await doctorPortal.createLeave(req.user, req.body);
  res.status(201).json({ leave });
});

exports.removeLeave = asyncHandler(async (req, res) => {
  res.json(await doctorPortal.removeLeave(req.user, req.params.id));
});

exports.stats = asyncHandler(async (req, res) => {
  res.json(await doctorPortal.stats(req.user));
});
