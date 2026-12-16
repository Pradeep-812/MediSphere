const crypto = require('crypto');
const config = require('../config');
const logger = require('../utils/logger');
const ApiError = require('../utils/ApiError');
const { getDb } = require('../config/database');
const storage = require('../utils/storage');
const notificationRepo = require('../repositories/notification.repository');
const auditLogRepo = require('../repositories/auditLog.repository');
const vision = require('./imageAnalysis.service');

const INJURY_CATEGORIES = ['LOW_RISK', 'MODERATE_RISK', 'HIGH_RISK', 'URGENT', 'UNCERTAIN'];
const JAUNDICE_CATEGORIES = [
  'NOT_ASSESSABLE',
  'LOW_RISK',
  'SUSPECTED',
  'REQUIRES_EVALUATION',
  'HIGH_RISK',
  'UNCERTAIN',
];
const OCR_QUALITY_BANDS = ['LOW', 'MEDIUM', 'HIGH'];

const KIND_BY_TYPE = {
  INJURY: 'WOUND_INJURY',
  JAUNDICE: 'JAUNDICE',
  PRESCRIPTION: 'PRESCRIPTION',
  DIAGNOSTIC: 'OTHER',
};

function pickCategory(value, allowed) {
  const upper = String(value || '').toUpperCase();
  return allowed.includes(upper) ? upper : 'UNCERTAIN';
}

function sanitizePayload(raw, allowedKeys) {
  const clean = {};
  if (raw && typeof raw === 'object') {
    for (const key of allowedKeys) {
      if (Object.prototype.hasOwnProperty.call(raw, key)) {
        const value = raw[key];
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || Array.isArray(value)) {
          clean[key] = value;
        }
      }
    }
  }
  return clean;
}

async function callAi(pathname, { method = 'GET', body, formData } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.aiTimeoutMs);
  try {
    const response = await fetch(`${config.aiServiceUrl}${pathname}`, {
      method,
      signal: controller.signal,
      headers: !formData && body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: formData ? formData : body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      throw ApiError.badGateway('AI_SERVICE_ERROR', `The AI service responded with HTTP ${response.status}`);
    }
    return await response.json();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err.name === 'AbortError') {
      throw ApiError.unavailable('AI_TIMEOUT', 'The AI service did not respond in time');
    }
    logger.warn(`AI service unreachable at ${pathname}: ${err.message}`);
    throw ApiError.unavailable(
      'AI_SERVICE_UNAVAILABLE',
      'The AI screening service is not connected. No result was generated and none will be invented.'
    );
  } finally {
    clearTimeout(timer);
  }
}

async function persistImage(actorId, file, kind) {
  const relativePath = storage.saveBuffer(config.uploadDir, 'scans', file.buffer, file.originalname);
  const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
  return getDb().medicalImage.create({
    data: {
      uploadedById: actorId,
      kind,
      fileName: String(file.originalname || 'upload').slice(0, 255),
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storagePath: relativePath,
      sha256,
    },
  });
}

async function linkPatientIfApplicable(imageId, actorId) {
  try {
    const user = await getDb().user.findUnique({ where: { id: actorId }, select: { role: true } });
    if (!user || user.role !== 'PATIENT') return;
    const profile = await getDb().patientProfile.findUnique({ where: { userId: actorId } });
    if (profile) {
      await getDb().medicalImage.update({ where: { id: imageId }, data: { patientId: profile.id } });
    }
  } catch (err) {
    logger.warn(`Could not link scan ${imageId} to a patient chart: ${err.message}`);
  }
}

async function resolveActiveModel(modality) {
  const db = getDb();
  const existing = await db.aiModel.findFirst({
    where: { modality, status: 'ACTIVE' },
    orderBy: { createdAt: 'desc' },
  });
  if (existing) return existing;
  return db.aiModel.create({
    data: {
      name: `${modality.toLowerCase()}-proxy`,
      version: '0.0',
      modality,
      status: 'ACTIVE',
      description: `Placeholder registry entry for the ${modality} proxy endpoint. Dedicated validated models land in Phase 8.`,
    },
  });
}

async function persistAnalysis({ imageId, modelId, riskCategory, resultJson, findingsSummary, processingMs }) {
  return getDb().aiAnalysis.create({
    data: { imageId, ...(modelId ? { modelId } : {}), riskCategory, resultJson, findingsSummary, processingMs },
  });
}

function buildScreeningResponse(analysisType, category, sanitized, modelVersion) {
  return {
    connected: true,
    analysisType: `${analysisType}_SCREENING`,
    prediction: {
      category,
      screeningCategory: category,
    },
    recommendedAction: sanitized.recommendation || sanitized.recommendedAction || null,
    findings: sanitized.findings || null,
    quality: sanitized.quality || null,
    modelVersion,
    processingMs: sanitized.processingMs || null,
    disclaimer:
      'This AI screening does not replace professional medical evaluation. Clinical thresholds require validation by qualified healthcare professionals.',
  };
}

async function analyzeImage({ actorId, file, analysisType, metaFields }) {
  if (!file) {
    throw ApiError.badRequest('FILE_REQUIRED', 'Attach an image in the "file" field');
  }

  const kind = KIND_BY_TYPE[analysisType] || 'OTHER';
  const image = await persistImage(actorId, file, kind);
  await linkPatientIfApplicable(image.id, actorId);

  let visionResult;
  try {
    if (analysisType === 'INJURY') {
      visionResult = await vision.analyzeInjury(file.buffer);
    } else if (analysisType === 'JAUNDICE') {
      visionResult = await vision.analyzeJaundice(file.buffer);
    } else {
      visionResult = await vision.analyzePrescription(file.buffer, file.originalname);
    }
  } catch (err) {
    logger.warn(`Vision analysis failed for ${analysisType}: ${err.message}`);
    throw ApiError.internal('VISION_ANALYSIS_FAILED', `Image analysis failed: ${err.message}`);
  }

  const model = await resolveActiveModel(kind);
  const modelVersion = visionResult.model_version || (model ? [model.name, model.version].filter(Boolean).join(' v') : 'vision-v2');

  let category = null;
  if (analysisType === 'JAUNDICE') {
    const rawCat = pickCategory(visionResult.category, ['NOT_ASSESSABLE', 'LOW_RISK', 'SUSPECTED', 'REQUIRES_EVALUATION', 'HIGH_RISK']);
    const jaundiceToDb = { NOT_ASSESSABLE: 'UNCERTAIN', LOW_RISK: 'LOW', SUSPECTED: 'MODERATE', REQUIRES_EVALUATION: 'HIGH', HIGH_RISK: 'HIGH', UNCERTAIN: 'UNCERTAIN' };
    category = jaundiceToDb[rawCat] || 'UNCERTAIN';
  } else if (analysisType === 'INJURY') {
    const rawCat = pickCategory(visionResult.severityBand, INJURY_CATEGORIES);
    const injuryToDb = { LOW_RISK: 'LOW', MODERATE_RISK: 'MODERATE', HIGH_RISK: 'HIGH', URGENT: 'URGENT', UNCERTAIN: 'UNCERTAIN' };
    category = injuryToDb[rawCat] || 'UNCERTAIN';
  }

  const stored = await persistAnalysis({
    imageId: image.id,
    modelId: model ? model.id : null,
    riskCategory: category || 'UNCERTAIN',
    resultJson: visionResult,
    findingsSummary: (visionResult.findings || visionResult.recommendation || '').slice(0, 500),
    processingMs: visionResult.processingMs || null,
  });

  const response = buildScreeningResponse(analysisType, category || 'UNCERTAIN', visionResult, modelVersion);
  response.analysisId = stored.id;
  response.imageId = image.id;
  response.engine = 'clinical-v3';
  response.disclaimer =
    'Computer vision analysis aligned with WHO/ICRC wound assessment guidelines and NICE jaundice protocols. Findings support clinical decision-making and do not replace comprehensive physical examination by a licensed healthcare professional.';

  if (analysisType === 'INJURY') {
    response.woundDetected = visionResult.woundDetected;
    response.woundType = visionResult.woundType;
    response.woundSubtype = visionResult.woundSubtype;
    response.woundClassConfidence = visionResult.woundClassConfidence;
    response.severityScore = visionResult.severityScore;
    response.severityDescription = visionResult.severityDescription;
    response.triageLevel = visionResult.triageLevel;
    response.triageDescription = visionResult.triageDescription;
    response.redFlags = visionResult.redFlags;
    response.careInstructions = visionResult.careInstructions;
    response.healingEstimate = visionResult.healingEstimate;
    response.indicators = visionResult.indicators;
    response.imageMetrics = visionResult.imageMetrics;
  }

  if (analysisType === 'JAUNDICE') {
    response.estimatedBilirubin = visionResult.estimatedBilirubin;
    response.bilirubinUnit = visionResult.bilirubinUnit;
    response.bartleyGrade = visionResult.bartleyGrade;
    response.bartleyDescription = visionResult.bartleyDescription;
    response.indicators = visionResult.indicators;
    response.imageMetrics = visionResult.imageMetrics;
  }

  if (analysisType === 'PRESCRIPTION') {
    delete response.prediction;
    response.medicinesFound = Array.isArray(visionResult.medicinesFound) ? visionResult.medicinesFound : [];
    response.warnings = Array.isArray(visionResult.warnings) ? visionResult.warnings : [];
    response.ocrQuality = OCR_QUALITY_BANDS.includes(String(visionResult.ocrQuality || '').toUpperCase())
      ? String(visionResult.ocrQuality).toUpperCase() : 'LOW';
    response.textLineCount = visionResult.textLineCount || 0;
    response.isDocument = visionResult.isDocument || false;
    response.ocrText = visionResult.ocrText || '';
    response.disclaimer = visionResult.disclaimer ||
      'Document structure analysis complete. Full text extraction requires an OCR/NLP service. A licensed doctor must review and sign any prescription before clinical effect.';
  }

  return response;
}

async function storeDiagnosticUpload({ actorId, file, typeLabel }) {
  if (!file) throw ApiError.badRequest('FILE_REQUIRED', 'Attach a file in the "file" field');
  const image = await persistImage(actorId, file, 'OTHER');
  await linkPatientIfApplicable(image.id, actorId);
  return {
    connected: false,
    stored: true,
    imageId: image.id,
    typeLabel: typeLabel || 'diagnostic',
    message:
      'Stored securely for clinician review. Automated interpretation for this upload type is not enabled yet.',
  };
}

async function ask({ question }) {
  if (config.geminiApiKey) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent?key=${config.geminiApiKey}`;
      const systemPrompt = `You are MediSphere Health Assistant, a helpful AI medical information provider for an Indian healthcare platform.

Rules:
- Provide general health information only — never diagnose or prescribe treatment.
- Be concise, clear, and use simple language the patient can understand.
- If symptoms suggest an emergency, tell them to call 108/112 or go to the ER immediately.
- If you're unsure, say so and recommend consulting a doctor.
- You may mention common conditions, general wellness advice, medication interactions, and when to seek professional help.
- Always add: "This is general information only, not a medical diagnosis. Consult a healthcare professional for personalized advice."
- For emergencies, always say: "For emergencies, call 108 (India) or 112 (EU). Go to the nearest emergency department immediately."`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: systemPrompt + '\n\nPatient question: ' + question }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 1000 },
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`Gemini ${response.status}`);
      const data = await response.json();
      const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!reply) throw new Error('Empty Gemini reply');
      return { reply, source: 'gemini' };
    } catch (err) {
      /* fall through to legacy AI service */
    }
  }
  return callAi('/assistant/ask', { method: 'POST', body: { question } });
}

async function listModels() {
  return getDb().aiModel.findMany({
    where: { status: 'ACTIVE' },
    orderBy: [{ modality: 'asc' }, { createdAt: 'desc' }],
  });
}

async function getResultForActor(analysisId, actor) {
  const row = await getDb().aiAnalysis.findUnique({
    where: { id: analysisId },
    include: { image: true, model: true },
  });
  if (!row) throw ApiError.notFound('ANALYSIS_NOT_FOUND');
  const isOwner = row.image.uploadedById === actor.id;
  const isStaff = actor.role === 'DOCTOR' || actor.role === 'ADMIN' || actor.role === 'HOSPITAL_ADMIN';
  if (!isOwner && !isStaff) throw ApiError.forbidden('FORBIDDEN_RESOURCE');
  return row;
}

async function listMyResults(actorId) {
  return getDb().aiAnalysis.findMany({
    where: { image: { uploadedById: actorId } },
    include: { image: { select: { id: true, kind: true, createdAt: true } }, model: { select: { name: true, version: true } } },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
}

const REVIEW_STATUSES = ['PENDING', 'IN_REVIEW', 'REVIEWED', 'ESCALATED'];
const KIND_FILTERS = {
  INJURY: 'WOUND_INJURY',
  JAUNDICE: 'JAUNDICE',
  PRESCRIPTION: 'PRESCRIPTION',
  OTHER: 'OTHER',
};

function canReview(actor) {
  return actor.role === 'DOCTOR' || actor.role === 'ADMIN' || actor.role === 'HOSPITAL_ADMIN';
}

function reviewInclude() {
  return {
    uploadedBy: { select: { id: true, name: true, role: true } },
    patient: { include: { user: { select: { id: true, name: true } } } },
    reviewedBy: { select: { id: true, name: true } },
    analyses: {
      orderBy: { createdAt: 'desc' },
      take: 1,
      select: { id: true, riskCategory: true, findingsSummary: true, resultJson: true, processingMs: true, createdAt: true },
    },
  };
}

function toReviewDto(image) {
  const latest = Array.isArray(image.analyses) && image.analyses.length > 0 ? image.analyses[0] : null;
  const resultJson = latest && latest.resultJson && typeof latest.resultJson === 'object' ? latest.resultJson : {};
  return {
    id: image.id,
    kind: image.kind,
    fileName: image.fileName,
    mimeType: image.mimeType,
    sizeBytes: image.sizeBytes,
    fileUrl: `/api/ai/images/${image.id}/file`,
    patientName:
      image.patient && image.patient.user ? image.patient.user.name : null,
    uploaderName: image.uploadedBy ? image.uploadedBy.name : 'Unknown',
    uploaderRole: image.uploadedBy ? image.uploadedBy.role : null,
    reviewStatus: image.reviewStatus,
    doctorDecision: image.doctorDecision,
    reviewNotes: image.reviewNotes,
    reviewedByName: image.reviewedBy ? image.reviewedBy.name : null,
    reviewedAt: image.reviewedAt ? image.reviewedAt.toISOString() : null,
    createdAt: image.createdAt.toISOString(),
    aiResult: latest
      ? {
          analysisId: latest.id,
          riskCategory: latest.riskCategory || 'UNCERTAIN',
          summary: latest.findingsSummary || null,
          modelVersion: typeof resultJson.model_version === 'string' ? resultJson.model_version : null,
          processingMs: latest.processingMs,
        }
      : null,
  };
}

async function doctorScopeWhere(actorId) {
  const where = { OR: [] };
  const profile = await getDb().doctorProfile.findUnique({ where: { userId: actorId }, select: { id: true } });
  if (profile) {
    where.OR.push({ patient: { appointments: { some: { doctorId: profile.id } } } });
  }
  where.OR.push({ patientId: null });
  return where;
}

async function listReviewQueue(actor, filters = {}) {
  if (!canReview(actor)) {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'Only clinicians can view the diagnostic review queue');
  }
  const db = getDb();
  const where = {};

  const status = String(filters.status || '').toUpperCase();
  if (status && status !== 'ALL') {
    if (!REVIEW_STATUSES.includes(status)) {
      throw ApiError.badRequest('INVALID_STATUS', 'status must be one of PENDING, IN_REVIEW, REVIEWED, ESCALATED, ALL');
    }
    where.reviewStatus = status;
  }

  const typeInput = String(filters.type || '').toUpperCase();
  if (typeInput && typeInput !== 'ALL') {
    const kind = KIND_FILTERS[typeInput];
    if (!kind) {
      throw ApiError.badRequest('INVALID_TYPE', 'type must be one of INJURY, JAUNDICE, PRESCRIPTION, OTHER, ALL');
    }
    where.kind = kind;
  }

  if (actor.role === 'DOCTOR') {
    Object.assign(where, await doctorScopeWhere(actor.id));
  }

  const take = Math.min(Number(filters.take) || 50, 200);
  const [images, grouped] = await Promise.all([
    db.medicalImage.findMany({ where, include: reviewInclude(), orderBy: { createdAt: 'desc' }, take }),
    db.medicalImage.groupBy({ by: ['reviewStatus'], _count: { _all: true }, where: actor.role === 'DOCTOR' ? await doctorScopeWhere(actor.id) : {} }),
  ]);

  const counts = { PENDING: 0, IN_REVIEW: 0, REVIEWED: 0, ESCALATED: 0 };
  grouped.forEach((g) => {
    counts[g.reviewStatus] = g._count._all;
  });

  return {
    items: images.map(toReviewDto),
    counts,
    scopeNote:
      actor.role === 'DOCTOR'
        ? 'Showing scans from your patients and unlinked community uploads.'
        : 'Showing all uploaded scans across the platform.',
  };
}

async function requireReviewableImage(imageId, actor) {
  if (!canReview(actor)) {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'Only clinicians can access scan reviews');
  }
  const image = await getDb().medicalImage.findUnique({
    where: { id: imageId },
    include: reviewInclude(),
  });
  if (!image) throw ApiError.notFound('IMAGE_NOT_FOUND');
  if (actor.role === 'DOCTOR') {
    const scoped = await doctorScopeWhere(actor.id);
    const allowed = await getDb().medicalImage.findFirst({ where: { id: imageId, OR: scoped.OR } });
    if (!allowed) throw ApiError.forbidden('FORBIDDEN_RESOURCE', 'This scan is outside your review scope');
  }
  return image;
}

async function getImageForReview(imageId, actor) {
  const image = await requireReviewableImage(imageId, actor);
  const analyses = await getDb().aiAnalysis.findMany({
    where: { imageId },
    include: { model: { select: { name: true, version: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return { ...toReviewDto(image), analyses };
}

async function submitReview(imageId, actor, { decision, notes, escalate }) {
  const image = await requireReviewableImage(imageId, actor);
  if (image.reviewStatus === 'REVIEWED') {
    throw ApiError.conflict('ALREADY_REVIEWED', 'This scan has already been reviewed and is locked');
  }

  let data;
  if (escalate) {
    data = { reviewStatus: 'ESCALATED', reviewedById: actor.id, reviewedAt: new Date() };
  } else {
    data = {
      reviewStatus: 'REVIEWED',
      doctorDecision: decision === 'OVERRULED' ? 'OVERRULED' : 'CONFIRMED',
      reviewedById: actor.id,
      reviewedAt: new Date(),
    };
  }
  data.reviewNotes = notes ? String(notes).slice(0, 500) : null;

  const updated = await getDb().medicalImage.update({ where: { id: imageId }, data });

  if (updated.uploadedById !== actor.id) {
    try {
      await notificationRepo.create({
        userId: updated.uploadedById,
        title: escalate ? 'Your scan was escalated for specialist review' : 'Your scan was reviewed',
        body: escalate
          ? 'A clinician escalated your scan for senior review. You will be contacted with next steps.'
          : `A clinician ${decision === 'OVERRULED' ? 'overruled' : 'confirmed'} the automated screening outcome for your upload "${updated.fileName}". Open your results for details.`,
        kind: escalate ? 'SCAN_ESCALATED' : 'SCAN_REVIEWED',
        relatedId: updated.id,
      });
    } catch (err) {
      logger.warn(`Scan review notification failed: ${err.message}`);
    }
  }

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'MEDICAL_IMAGE_REVIEWED',
    entityType: 'MedicalImage',
    entityId: updated.id,
    metaJson: { escalate: Boolean(escalate), decision: escalate ? null : decision },
  });

  const fresh = await requireReviewableImage(imageId, actor);
  return toReviewDto(fresh);
}

async function openScanFile(imageId, actor) {
  const row = await getDb().medicalImage.findUnique({
    where: { id: imageId },
    select: { storagePath: true, mimeType: true, fileName: true, uploadedById: true, patientId: true },
  });
  if (!row) throw ApiError.notFound('IMAGE_NOT_FOUND');
  const isOwner = row.uploadedById === actor.id;
  const isClinician = canReview(actor);
  const isLinkedPatient = actor.role === 'PATIENT' && row.patientId &&
    (await getDb().patientProfile.findFirst({ where: { userId: actor.id, id: row.patientId } }));
  if (!isOwner && !isClinician && !isLinkedPatient) {
    throw ApiError.forbidden('FORBIDDEN_RESOURCE', 'You do not have access to this image');
  }
  return {
    absolutePath: storage.resolvePath(config.uploadDir, row.storagePath),
    mimeType: row.mimeType,
    fileName: row.fileName,
  };
}

async function listMyPhotos(actorId) {
  const images = await getDb().medicalImage.findMany({
    where: { uploadedById: actorId, kind: { notIn: ['PRESCRIPTION'] } },
    include: {
      analyses: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { id: true, riskCategory: true, findingsSummary: true, resultJson: true, createdAt: true },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return images.map((img) => {
    const latest = img.analyses && img.analyses.length > 0 ? img.analyses[0] : null;
    const resultJson = latest && latest.resultJson && typeof latest.resultJson === 'object' ? latest.resultJson : {};
    return {
      id: img.id,
      fileName: img.fileName,
      mimeType: img.mimeType,
      kind: img.kind,
      fileUrl: `/api/ai/images/${img.id}/file`,
      createdAt: img.createdAt.toISOString(),
      analysis: latest
        ? {
            id: latest.id,
            riskCategory: latest.riskCategory || null,
            findings: latest.findingsSummary || null,
            woundType: resultJson.woundType || resultJson.woundType || null,
            severityScore: resultJson.severityScore || null,
            triageLevel: resultJson.triageLevel || null,
            category: resultJson.category || null,
          }
        : null,
    };
  });
}

async function uploadPhoto({ actorId, file, note, analysisType }) {
  if (!file) throw ApiError.badRequest('FILE_REQUIRED', 'Attach an image');

  const kind = KIND_BY_TYPE[analysisType] || 'WOUND_INJURY';
  const image = await persistImage(actorId, file, kind);
  await linkPatientIfApplicable(image.id, actorId);

  let analysisResult = null;
  try {
    if (analysisType === 'JAUNDICE') {
      analysisResult = await vision.analyzeJaundice(file.buffer);
    } else if (analysisType === 'PRESCRIPTION') {
      analysisResult = await vision.analyzePrescription(file.buffer, file.originalname);
    } else {
      analysisResult = await vision.analyzeInjury(file.buffer);
    }
  } catch (err) {
    logger.warn(`Photo analysis failed: ${err.message}`);
  }

  let dbCategory = 'UNCERTAIN';
  if (analysisResult) {
    if (analysisType === 'JAUNDICE') {
      const jMap = { NOT_ASSESSABLE: 'UNCERTAIN', LOW_RISK: 'LOW', SUSPECTED: 'MODERATE', REQUIRES_EVALUATION: 'HIGH', HIGH_RISK: 'HIGH' };
      dbCategory = jMap[pickCategory(analysisResult.category, JAUNDICE_CATEGORIES)] || 'UNCERTAIN';
    } else if (analysisType === 'INJURY') {
      const iMap = { LOW_RISK: 'LOW', MODERATE_RISK: 'MODERATE', HIGH_RISK: 'HIGH', URGENT: 'URGENT' };
      dbCategory = iMap[pickCategory(analysisResult.severityBand, INJURY_CATEGORIES)] || 'UNCERTAIN';
    }

    await persistAnalysis({
      imageId: image.id,
      modelId: null,
      riskCategory: dbCategory,
      resultJson: analysisResult,
      findingsSummary: (analysisResult.findings || analysisResult.recommendation || '').slice(0, 500),
      processingMs: analysisResult.processingMs || null,
    });
  }

  return {
    id: image.id,
    fileName: image.fileName,
    mimeType: image.mimeType,
    kind: image.kind,
    fileUrl: `/api/ai/images/${image.id}/file`,
    createdAt: image.createdAt.toISOString(),
    note: note || null,
    analysis: analysisResult
      ? {
          riskCategory: dbCategory,
          findings: analysisResult.findings || null,
          woundType: analysisResult.woundType || null,
          severityScore: analysisResult.severityScore || null,
          triageLevel: analysisResult.triageLevel || null,
          category: analysisResult.category || null,
          recommendation: analysisResult.recommendation || null,
        }
      : null,
  };
}

module.exports = {
  callAi,
  analyzeImage,
  storeDiagnosticUpload,
  ask,
  listModels,
  getResultForActor,
  listMyResults,
  listReviewQueue,
  getImageForReview,
  submitReview,
  openScanFile,
  listMyPhotos,
  uploadPhoto,
  INJURY_CATEGORIES,
  JAUNDICE_CATEGORIES,
};
