const drugVerifyService = require('../services/drugVerify.service');

exports.verify = async (req, res) => {
  try {
    const result = drugVerifyService.verifyMedicine(req.body || {});
    res.json({ ok: true, data: result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
};

exports.registry = async (_req, res) => {
  res.json({ ok: true, data: drugVerifyService.listRegistry() });
};

exports.incidents = async (_req, res) => {
  res.json({ ok: true, data: drugVerifyService.listIncidents() });
};
