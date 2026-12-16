/* ============================================================
 * MediSphere — appointmentService.js
 * Booking lifecycle against /api/appointments + /api/availability.
 * States: PENDING CONFIRMED COMPLETED CANCELLED RESCHEDULED NO_SHOW
 * Slot truth lives on the server (transactional, double-book safe).
 * Demo mode resolves null -> UI keeps its honest offline copy.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  var STATES = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'RESCHEDULED', 'NO_SHOW'];

  function getAvailability(doctorId, date) {
    return api.request('/api/appointments/availability?doctor=' +
      encodeURIComponent(doctorId) + '&date=' + encodeURIComponent(date));
  }

  function bookAppointment(payload) {
    return api.request('/api/appointments', { method: 'POST', body: payload });
  }

  function cancelAppointment(appointmentId, reason) {
    return api.request('/api/appointments/' + encodeURIComponent(appointmentId) + '/cancel', {
      method: 'POST', body: { reason: reason || '' }
    });
  }

  function rescheduleAppointment(appointmentId, payload) {
    return api.request('/api/appointments/' + encodeURIComponent(appointmentId) + '/reschedule', {
      method: 'POST', body: payload
    });
  }

  function listAppointments(filters) {
    var parts = [];
    Object.keys(filters || {}).forEach(function (k) {
      if (filters[k] !== undefined && filters[k] !== '') parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(filters[k]));
    });
    return api.request('/api/appointments' + (parts.length ? '?' + parts.join('&') : ''));
  }

  function getAppointment(appointmentId) {
    return api.request('/api/appointments/' + encodeURIComponent(appointmentId));
  }

  /* Phase 5: doctor accept / decline workflow */
  function acceptAppointment(appointmentId) {
    return api.request('/api/appointments/' + encodeURIComponent(appointmentId) + '/accept', {
      method: 'POST', body: {}
    });
  }

  function rejectAppointment(appointmentId, reason) {
    return api.request('/api/appointments/' + encodeURIComponent(appointmentId) + '/reject', {
      method: 'POST', body: { reason: reason || '' }
    });
  }

  global.MediSphereServices.appointments = {
    STATES: STATES,
    getAvailability: getAvailability,
    bookAppointment: bookAppointment,
    cancelAppointment: cancelAppointment,
    rescheduleAppointment: rescheduleAppointment,
    listAppointments: listAppointments,
    getAppointment: getAppointment,
    acceptAppointment: acceptAppointment,
    rejectAppointment: rejectAppointment
  };
})(window);
