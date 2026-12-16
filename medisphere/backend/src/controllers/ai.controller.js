const aiService = require('../services/ai.service');
const orchestrator = require('../agents/orchestrator');
const asyncHandler = require('../utils/asyncHandler');

exports.analyzeInjury = asyncHandler(async (req, res) => {
  res.json(
    await aiService.analyzeImage({
      actorId: req.user.id,
      file: req.file,
      analysisType: 'INJURY',
      metaFields: { notes: req.body.notes },
    })
  );
});

exports.analyzeJaundice = asyncHandler(async (req, res) => {
  res.json(
    await aiService.analyzeImage({
      actorId: req.user.id,
      file: req.file,
      analysisType: 'JAUNDICE',
      metaFields: { notes: req.body.notes },
    })
  );
});

exports.analyzePrescription = asyncHandler(async (req, res) => {
  res.json(
    await aiService.analyzeImage({
      actorId: req.user.id,
      file: req.file,
      analysisType: 'PRESCRIPTION',
      metaFields: {},
    })
  );
});

exports.uploadDiagnostic = asyncHandler(async (req, res) => {
  res.status(202).json(
    await aiService.storeDiagnosticUpload({
      actorId: req.user.id,
      file: req.file,
      typeLabel: req.body.type,
    })
  );
});

exports.askAssistant = asyncHandler(async (req, res) => {
  res.json(await orchestrator.handleAssistantQuestion({ question: req.body.question }));
});

exports.getResult = asyncHandler(async (req, res) => {
  res.json(await aiService.getResultForActor(req.params.id, req.user));
});

exports.listResults = asyncHandler(async (req, res) => {
  res.json({ results: await aiService.listMyResults(req.user.id) });
});

exports.listQueue = asyncHandler(async (req, res) => {
  res.json(await aiService.listReviewQueue(req.user, req.query));
});

exports.imageDetail = asyncHandler(async (req, res) => {
  res.json(await aiService.getImageForReview(req.params.id, req.user));
});

exports.reviewImage = asyncHandler(async (req, res) => {
  res.json(
    await aiService.submitReview(req.params.id, req.user, {
      decision: req.body.decision,
      notes: req.body.notes,
      escalate: Boolean(req.body.escalate),
    })
  );
});

exports.scanFile = asyncHandler(async (req, res) => {
  const fileInfo = await aiService.openScanFile(req.params.id, req.user);
  res.setHeader('Content-Type', fileInfo.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${fileInfo.fileName.replace(/["\\\r\n]/g, '_')}"`);
  res.sendFile(fileInfo.absolutePath);
});

exports.listMyPhotos = asyncHandler(async (req, res) => {
  res.json(await aiService.listMyPhotos(req.user.id));
});

exports.uploadPhoto = asyncHandler(async (req, res) => {
  res.json(
    await aiService.uploadPhoto({
      actorId: req.user.id,
      file: req.file,
      note: req.body.note,
      analysisType: req.body.analysisType || 'INJURY',
    })
  );
});
