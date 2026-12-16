/* ============================================================
 * MediSphere — fieldOpsService.js
 * Phase 13: ASHA family registry + GPS visit check-in/out.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  function createHousehold(payload) {
    return api.request('/api/field/households', { method: 'POST', body: payload });
  }

  function listHouseholds() {
    return api.request('/api/field/households');
  }

  function checkIn(payload) {
    return api.request('/api/field/checkins', { method: 'POST', body: payload });
  }

  function checkOut(visitId, payload) {
    return api.request('/api/field/visits/' + encodeURIComponent(visitId) + '/checkout', {
      method: 'POST', body: payload || {}
    });
  }

  function listVisits(filters) {
    filters = filters || {};
    var qs = [];
    if (filters.take) qs.push('take=' + encodeURIComponent(filters.take));
    if (filters.all) qs.push('all=true');
    return api.request('/api/field/visits' + (qs.length ? '?' + qs.join('&') : ''));
  }

  global.MediSphereServices.field = {
    createHousehold: createHousehold,
    listHouseholds: listHouseholds,
    checkIn: checkIn,
    checkOut: checkOut,
    listVisits: listVisits
  };
})(window);
