/* ============================================================
 * MediSphere — adminService.js
 * Phase 9: admin analytics + audit-log tooling (ADMIN roles only
 * server-side; this module just owns the request contract).
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  function overview() {
    return api.request('/api/admin/analytics/overview');
  }

  function appointmentSeries(days) {
    return api.request('/api/admin/analytics/appointments?days=' + encodeURIComponent(days || 14));
  }

  function stats() {
    return api.request('/api/admin/stats');
  }

  function auditLogs(filters) {
    filters = filters || {};
    var parts = [];
    if (filters.action) parts.push('action=' + encodeURIComponent(filters.action));
    if (filters.entityType) parts.push('entityType=' + encodeURIComponent(filters.entityType));
    if (filters.actorId) parts.push('actorId=' + encodeURIComponent(filters.actorId));
    if (filters.page) parts.push('page=' + encodeURIComponent(filters.page));
    if (filters.take) parts.push('take=' + encodeURIComponent(filters.take));
    return api.request('/api/admin/audit-logs' + (parts.length ? '?' + parts.join('&') : ''));
  }

  function pendingDoctors() {
    return api.request('/api/admin/doctors/pending');
  }

  function verifyDoctor(doctorId, decision) {
    return api.request('/api/admin/doctors/' + encodeURIComponent(doctorId) + '/verification', {
      method: 'PATCH',
      body: { decision: decision === 'reject' ? 'reject' : 'approve' }
    });
  }

  global.MediSphereServices.admin = {
    overview: overview,
    appointmentSeries: appointmentSeries,
    stats: stats,
    auditLogs: auditLogs,
    pendingDoctors: pendingDoctors,
    verifyDoctor: verifyDoctor
  };
})(window);
