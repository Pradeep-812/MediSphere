/* ============================================================
 * MediSphere — maternalService.js
 * Pregnancy tracking + ANC/PNC visits against /api/maternal.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  function myPregnancy() {
    return api.request('/api/maternal/pregnancies/mine');
  }

  function listPregnancies(status) {
    return api.request('/api/maternal/pregnancies' + (status ? '?status=' + encodeURIComponent(status) : ''));
  }

  function recordVisit(pregnancyId, payload) {
    return api.request('/api/maternal/pregnancies/' + encodeURIComponent(pregnancyId) + '/visits', {
      method: 'POST',
      body: payload
    });
  }

  global.MediSphereServices.maternal = {
    myPregnancy: myPregnancy,
    listPregnancies: listPregnancies,
    recordVisit: recordVisit
  };
})(window);
