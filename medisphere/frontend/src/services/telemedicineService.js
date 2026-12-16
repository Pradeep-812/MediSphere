/* ============================================================
 * MediSphere — telemedicineService.js
 * Appointment-bound consultation sessions (/api/telemedicine).
 * SECURITY: rooms are private to the assigned patient+doctor;
 * join tokens are issued per user by the backend. Public URLs
 * are never generated client-side.
 * Video/audio/chat transports are integrated in a later phase;
 * this module already owns the session lifecycle contract.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  function createSession(appointmentId) {
    return api.request('/api/telemedicine/sessions', {
      method: 'POST',
      body: { appointmentId: appointmentId }
    });
  }

  function getSession(sessionId) {
    return api.request('/api/telemedicine/sessions/' + encodeURIComponent(sessionId));
  }

  /* Phase 7: identity-checked, 30-minute join token. */
  function joinSession(sessionId) {
    return api.request('/api/telemedicine/sessions/' + encodeURIComponent(sessionId) + '/join', {
      method: 'POST',
      body: {}
    });
  }

  function endSession(sessionId) {
    return api.request('/api/telemedicine/sessions/' + encodeURIComponent(sessionId) + '/end', {
      method: 'POST'
    });
  }

  global.MediSphereServices.telemedicine = {
    createSession: createSession,
    getSession: getSession,
    joinSession: joinSession,
    endSession: endSession
  };
})(window);
