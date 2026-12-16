/* ============================================================
 * MediSphere — aiService.js
 * Talks to the Python/FastAPI AI service (via the backend gateway).
 *
 * SAFETY CONTRACT (must hold for every screen):
 * - Model confidence is NOT "percentage of injury/disease".
 * - A photograph never yields bilirubin or any lab measurement.
 * - Results are decision-support screening only; the disclaimer
 *   below must always accompany a rendered result.
 * - In demo mode services resolve to null -> UI shows an honest
 *   "AI service not connected" state instead of invented results.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  var DISCLAIMER = 'This AI screening does not replace professional medical evaluation. ' +
    'Clinical thresholds and triage rules require validation by qualified healthcare professionals.';

  var RISK_LEVELS = ['LOW_RISK', 'MODERATE_RISK', 'HIGH_RISK', 'UNCERTAIN'];
  var JAUNDICE_CATEGORIES = ['LOW_RISK', 'SUSPECTED', 'REQUIRES_EVALUATION', 'HIGH_RISK', 'UNCERTAIN'];
  var TRIAGE_LEVELS = ['LOW', 'MODERATE', 'HIGH', 'URGENT', 'UNCERTAIN'];

  var HUMAN_LABELS = {
    LOW_RISK: 'LOW',
    MODERATE_RISK: 'MODERATE',
    HIGH_RISK: 'HIGH',
    SUSPECTED: 'SUSPECTED',
    REQUIRES_EVALUATION: 'REQUIRES MEDICAL EVALUATION',
    URGENT: 'URGENT',
    UNCERTAIN: 'UNCERTAIN'
  };

  var DEFAULT_ACTIONS = {
    LOW_RISK: 'Self-care with monitoring. Consult a doctor if symptoms worsen or persist.',
    MODERATE_RISK: 'Consult a doctor.',
    HIGH_RISK: 'Consult a doctor promptly.',
    REQUIRES_EVALUATION: 'Consult a healthcare professional promptly.',
    SUSPECTED: 'Schedule a clinical evaluation.',
    URGENT: 'Seek emergency care now.',
    UNCERTAIN: 'Image quality or findings were inconclusive. Consult a healthcare professional.'
  };

  function analyzeInjuryImage(file, meta) {
    return api.uploadFile('/api/ai/injury/analyze', file, Object.assign({ modality: 'image' }, meta || {}));
  }

  function analyzeJaundiceImage(file, meta) {
    return api.uploadFile('/api/ai/jaundice/analyze', file, Object.assign({ modality: 'image' }, meta || {}));
  }

  /** Prescription OCR through the real AI gateway (medicinesFound / warnings / ocrQuality). */
  function analyzePrescriptionImage(file, meta) {
    return api.uploadFile('/api/ai/prescription/analyze', file, Object.assign({ modality: 'image' }, meta || {}));
  }

  /** Generic diagnostic image intake (legacy inline flow). */
  function uploadImage(file, type) {
    return api.uploadFile('/api/diagnostics/uploads', file, { type: type || 'diagnostic' });
  }

  /** Deterministic safety engine on the backend decides the final level. */
  function triageSymptoms(payload) {
    return api.request('/api/ai/triage', { method: 'POST', body: payload });
  }

  /** Health Assistant (RAG-grounded). Backend refuses unsafe/free-form answers. */
  function askAssistant(question, context) {
    return api.request('/api/ai/assistant/ask', {
      method: 'POST',
      body: Object.assign({ question: question }, context || {})
    });
  }

  function getAnalysisResult(analysisId) {
    return api.request('/api/ai/results/' + encodeURIComponent(analysisId));
  }

  function listMyAnalyses() {
    return api.request('/api/ai/results');
  }

  /** Clinician view: diagnostic uploads awaiting (or past) review. */
  function listReviewQueue(filters) {
    filters = filters || {};
    var params = [];
    if (filters.status && filters.status !== 'ALL') params.push('status=' + encodeURIComponent(filters.status));
    if (filters.type && filters.type !== 'ALL') params.push('type=' + encodeURIComponent(filters.type));
    if (filters.take) params.push('take=' + encodeURIComponent(filters.take));
    var qs = params.length ? '?' + params.join('&') : '';
    return api.request('/api/ai/review-queue' + qs);
  }

  function reviewImage(imageId, payload) {
    return api.request('/api/ai/images/' + encodeURIComponent(imageId) + '/review', {
      method: 'POST',
      body: payload
    });
  }

  /** Map any compliant backend payload onto the shared UI shape. */
  function normalizeResult(raw) {
    raw = raw || {};
    var prediction = raw.prediction || raw.screening || {};
    var category = prediction.category || prediction.screeningCategory ||
      raw.category || raw.riskLevel || prediction.riskLevel || 'UNCERTAIN';
    var upper = String(category).toUpperCase();
    var type = (String(raw.analysisType || raw.type || prediction.analysisType || '').toUpperCase().indexOf('JAUND') > -1 ||
      upper.indexOf('JAUND') > -1) ? 'JAUNDICE' : 'INJURY';
    var conf = (typeof raw.confidence === 'number') ? raw.confidence :
      ((typeof prediction.confidence === 'number') ? prediction.confidence : null);
    var pct = (conf === null) ? null : Math.round(conf <= 1 ? conf * 100 : conf);
    var rec = raw.recommendedAction ||
      (raw.recommendation && raw.recommendation.action) || raw.recommendation ||
      DEFAULT_ACTIONS[upper] || DEFAULT_ACTIONS.UNCERTAIN;
    var modelVersion = raw.modelVersion || raw.model_version ||
      (raw.model ? [raw.model.name, raw.model.version].filter(Boolean).join(' v') : null);

    return {
      type: type,
      riskLevel: upper,
      riskLabel: HUMAN_LABELS[upper] || upper.replace(/_/g, ' '),
      confidence: pct,
      confidenceLabel: pct === null ? 'Not reported' : pct + '%',
      recommendation: typeof rec === 'string' ? rec : DEFAULT_ACTIONS[upper] || DEFAULT_ACTIONS.UNCERTAIN,
      modelVersion: modelVersion,
      raw: raw
    };
  }

  global.MediSphereServices.ai = {
    DISCLAIMER: DISCLAIMER,
    RISK_LEVELS: RISK_LEVELS,
    JAUNDICE_CATEGORIES: JAUNDICE_CATEGORIES,
    TRIAGE_LEVELS: TRIAGE_LEVELS,
    analyzeInjuryImage: analyzeInjuryImage,
    analyzeJaundiceImage: analyzeJaundiceImage,
    analyzePrescriptionImage: analyzePrescriptionImage,
    uploadImage: uploadImage,
    triageSymptoms: triageSymptoms,
    askAssistant: askAssistant,
    getAnalysisResult: getAnalysisResult,
    listMyAnalyses: listMyAnalyses,
    listReviewQueue: listReviewQueue,
    reviewImage: reviewImage,
    normalizeResult: normalizeResult
  };
})(window);
