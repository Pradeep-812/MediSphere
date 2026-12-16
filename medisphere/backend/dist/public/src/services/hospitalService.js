/* ============================================================
 * MediSphere — hospitalService.js
 * Phase 6: hospital directory + specialty catalog.
 * GET endpoints are public; creation stays admin-only server-side.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  function listHospitals() {
    return api.request('/api/hospitals');
  }

  function listSpecialties() {
    return api.request('/api/specialties');
  }

  global.MediSphereServices.hospitals = {
    listHospitals: listHospitals,
    listSpecialties: listSpecialties
  };
})(window);
