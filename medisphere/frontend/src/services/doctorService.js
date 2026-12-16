/* ============================================================
 * MediSphere — doctorService.js
 * Doctor discovery against /api/doctors, /api/specialties.
 * Filters: specialty, qualification, location, distance,
 * consultation mode, availability date/time.
 * The frontend NEVER invents doctors or slots — no data here,
 * only API calls (null in demo mode).
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  function buildQuery(filters) {
    var parts = [];
    Object.keys(filters || {}).forEach(function (key) {
      var value = filters[key];
      if (value === undefined || value === null || value === '' ) return;
      parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(value));
    });
    return parts.length ? '?' + parts.join('&') : '';
  }

  function searchDoctors(filters) {
    return api.request('/api/doctors' + buildQuery(filters));
  }

  function getDoctor(doctorId) {
    return api.request('/api/doctors/' + encodeURIComponent(doctorId));
  }

  function listSpecialties() {
    return api.request('/api/specialties');
  }

  /** Location-aware search used after triage recommends a doctor. */
  function nearbyDoctors(location, filters) {
    return api.request('/api/doctors/nearby' + buildQuery(Object.assign({}, filters || {}, location || {})));
  }

  /** Doctor-portal queue (urgent first). */
  function clinicalQueue() {
    return api.request('/api/doctor/queue?sort=urgency');
  }

  /* ---- Phase 4: doctor practice management ---- */

  function myProfile() {
    return api.request('/api/doctor/me');
  }

  function updateMyProfile(patch) {
    return api.request('/api/doctor/me', { method: 'PATCH', body: patch });
  }

  function myStats() {
    return api.request('/api/doctor/stats');
  }

  function listMyAvailability() {
    return api.request('/api/doctor/availability');
  }

  function addAvailability(row) {
    return api.request('/api/doctor/availability', { method: 'POST', body: row });
  }

  function updateAvailability(id, row) {
    return api.request('/api/doctor/availability/' + encodeURIComponent(id), { method: 'PATCH', body: row });
  }

  function removeAvailability(id) {
    return api.request('/api/doctor/availability/' + encodeURIComponent(id), { method: 'DELETE' });
  }

  function listMyLeaves() {
    return api.request('/api/doctor/leaves');
  }

  function addLeave(row) {
    return api.request('/api/doctor/leaves', { method: 'POST', body: row });
  }

  function removeLeave(id) {
    return api.request('/api/doctor/leaves/' + encodeURIComponent(id), { method: 'DELETE' });
  }

  function setAppointmentStatus(appointmentId, status) {
    return api.request('/api/appointments/' + encodeURIComponent(appointmentId) + '/status', {
      method: 'POST',
      body: { status: status }
    });
  }

  function patientSummary(patientId) {
    return api.request('/api/patients/' + encodeURIComponent(patientId));
  }

  global.MediSphereServices.doctors = {
    searchDoctors: searchDoctors,
    getDoctor: getDoctor,
    listSpecialties: listSpecialties,
    nearbyDoctors: nearbyDoctors,
    clinicalQueue: clinicalQueue,
    myProfile: myProfile,
    updateMyProfile: updateMyProfile,
    myStats: myStats,
    listMyAvailability: listMyAvailability,
    addAvailability: addAvailability,
    updateAvailability: updateAvailability,
    removeAvailability: removeAvailability,
    listMyLeaves: listMyLeaves,
    addLeave: addLeave,
    removeLeave: removeLeave,
    setAppointmentStatus: setAppointmentStatus,
    patientSummary: patientSummary
  };
})(window);
