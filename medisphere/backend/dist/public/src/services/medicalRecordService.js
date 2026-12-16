/* ============================================================
 * MediSphere — medicalRecordService.js
 * Patient history, uploaded reports, prescriptions, lab results,
 * clinical notes against /api/medical-records (+ /api/reports).
 * Every record carries patient_id / record_type / source /
 * created_by / created_at as enforced by the future backend.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  var RECORD_TYPES = [
    'CLINICAL_NOTE', 'PRESCRIPTION', 'LAB_REPORT', 'IMAGING',
    'DISCHARGE_SUMMARY', 'AI_ANALYSIS', 'VACCINATION', 'OTHER'
  ];

  function listRecords(patientId, filters) {
    var query = filters ? ('?' + Object.keys(filters)
      .filter(function (k) { return filters[k]; })
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(filters[k]); })
      .join('&')) : '';
    return api.request('/api/medical-records' + (patientId ? '/' + encodeURIComponent(patientId) : '') + query);
  }

  function getRecord(recordId) {
    return api.request('/api/medical-records/entry/' + encodeURIComponent(recordId));
  }

  /** Secure upload of reports/images; server validates type + size. */
  function uploadReport(file, recordType) {
    return api.uploadFile('/api/medical-records/uploads', file, { recordType: recordType || 'OTHER' });
  }

  function createClinicalNote(payload) {
    return api.request('/api/medical-records/notes', { method: 'POST', body: payload });
  }

  /** Doctor-issued prescription stored as a PRESCRIPTION record. */
  function createPrescription(payload) {
    return api.request('/api/medical-records/prescriptions', { method: 'POST', body: payload });
  }

  function listPrescriptions(patientId) {
    return api.request('/api/medical-records/prescriptions' + (patientId ? '/' + encodeURIComponent(patientId) : ''));
  }

  function listLabResults(patientId) {
    return api.request('/api/reports/labs' + (patientId ? '/' + encodeURIComponent(patientId) : ''));
  }

  /** Kept for the legacy inline report-download button. */
  function labReport(patientId) {
    return api.request('/api/reports/labs/' + encodeURIComponent(patientId));
  }

  global.MediSphereServices.records = {
    RECORD_TYPES: RECORD_TYPES,
    listRecords: listRecords,
    getRecord: getRecord,
    uploadReport: uploadReport,
    createClinicalNote: createClinicalNote,
    createPrescription: createPrescription,
    listPrescriptions: listPrescriptions,
    listLabResults: listLabResults,
    labReport: labReport
  };
})(window);
