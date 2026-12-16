/* ============================================================
 * MediSphere — medicationService.js
 * Personal pill tracker against /api/medications.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  function mine() {
    return api.request('/api/medications/mine');
  }

  function add(payload) {
    return api.request('/api/medications', { method: 'POST', body: payload });
  }

  function toggleToday(medicationId, taken) {
    return api.request('/api/medications/' + encodeURIComponent(medicationId) + '/toggle', {
      method: 'POST',
      body: { taken: !!taken }
    });
  }

  global.MediSphereServices.medications = {
    mine: mine,
    add: add,
    toggleToday: toggleToday
  };
})(window);
