/* ============================================================
 * MediSphere — authService.js
 * Authentication + session management against /api/auth/*.
 * Roles: PATIENT | DOCTOR | ADMIN | HOSPITAL_ADMIN | ASHA_WORKER
 * Returns null in demo mode; callers show the offline state.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  var ROLES = ['PATIENT', 'DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN', 'ASHA_WORKER'];

  var PORTAL_FOR_ROLE = {
    PATIENT: 'patient',
    ASHA_WORKER: 'asha',
    DOCTOR: 'doctor',
    ADMIN: 'admin',
    HOSPITAL_ADMIN: 'admin',
    patient: 'patient',
    asha: 'asha',
    doctor: 'doctor',
    admin: 'admin'
  };

  /** Backend roles (PATIENT…) -> portal keys (patient…). */
  function withPortalRole(data) {
    if (data && data.user && data.user.role) {
      data.user = Object.assign({}, data.user, {
        role: PORTAL_FOR_ROLE[data.user.role] || String(data.user.role).toLowerCase()
      });
    }
    return data;
  }

  /** Login-portal name -> backend role. */
  function roleForPortal(portal) {
    switch (portal) {
      case 'patient': return 'PATIENT';
      case 'asha': return 'ASHA_WORKER';
      case 'doctor': return 'DOCTOR';
      case 'admin': return 'HOSPITAL_ADMIN';
      default: return 'PATIENT';
    }
  }

  function login(identifier, password, portal) {
    return api.request('/api/auth/login', {
      method: 'POST',
      body: { identifier: identifier, password: password, portal: portal, role: roleForPortal(portal) }
    }).then(function (data) {
      if (data && data.token) api.setToken(data.token);
      return withPortalRole(data);
    });
  }

  function register(payload) {
    return api.request('/api/auth/register', { method: 'POST', body: payload })
      .then(function (data) {
        if (data && data.token) api.setToken(data.token);
        return withPortalRole(data);
      });
  }

  /** Always resolves; clears local session even if server unreachable. */
  function logout() {
    return api.request('/api/auth/logout', { method: 'POST' })
      .catch(function () { return null; })
      .then(function () { api.clearToken(); return true; });
  }

  function me() { return api.request('/api/auth/me'); }

  function requestPasswordReset(email) {
    return api.request('/api/auth/password-reset', { method: 'POST', body: { email: email } });
  }

  global.MediSphereServices.auth = {
    ROLES: ROLES,
    roleForPortal: roleForPortal,
    login: login,
    register: register,
    logout: logout,
    me: me,
    requestPasswordReset: requestPasswordReset
  };
})(window);
