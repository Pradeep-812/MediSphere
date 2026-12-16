const protocolService = require('../services/protocol.service');

exports.encode = async (req, res) => {
  try {
    const result = protocolService.encodeTriagePacket(req.body || {});
    res.json({ ok: true, data: result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
};

exports.decode = async (req, res) => {
  try {
    const result = protocolService.decodeTriagePacket(req.body || {});
    res.json({ ok: true, data: result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
};

exports.packets = async (_req, res) => {
  res.json({ ok: true, data: protocolService.listReconstructed() });
};

exports.dictionary = async (_req, res) => {
  res.json({ ok: true, data: { symptoms: protocolService.SYMPTOM_BITS } });
};
