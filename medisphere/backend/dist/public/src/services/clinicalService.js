/* ============================================================
 * MediSphere — clinicalService.js
 * Phase 11: clinical summaries + rule-based decision support.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  function patientSummary(patientId) {
    return api.request('/api/clinical/summary/' + encodeURIComponent(patientId));
  }

  function cdssCheck(payload) {
    return api.request('/api/clinical/cdss/check', { method: 'POST', body: payload });
  }

  global.MediSphereServices.clinical = {
    patientSummary: patientSummary,
    cdssCheck: cdssCheck
  };
})(window);
