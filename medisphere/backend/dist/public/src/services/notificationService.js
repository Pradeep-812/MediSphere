/* ============================================================
 * MediSphere — notificationService.js
 * Phase 8: notification center + reminder requests.
 * ============================================================ */
(function (global) {
  'use strict';

  var api = global.MediSphereApi;

  function list(filters) {
    filters = filters || {};
    var parts = [];
    if (filters.unreadOnly) parts.push('unreadOnly=true');
    if (filters.take) parts.push('take=' + encodeURIComponent(filters.take));
    if (filters.page) parts.push('page=' + encodeURIComponent(filters.page));
    return api.request('/api/notifications/mine' + (parts.length ? '?' + parts.join('&') : ''));
  }

  function markRead(notificationId) {
    return api.request('/api/notifications/' + encodeURIComponent(notificationId) + '/read', {
      method: 'PATCH', body: {}
    });
  }

  function markAllRead() {
    return api.request('/api/notifications/read-all', { method: 'POST', body: {} });
  }

  function clearRead() {
    return api.request('/api/notifications/read', { method: 'DELETE' });
  }

  function requestReminder(payload) {
    return api.request('/api/notifications/reminders', { method: 'POST', body: payload });
  }

  global.MediSphereServices.notifications = {
    list: list,
    markRead: markRead,
    markAllRead: markAllRead,
    clearRead: clearRead,
    requestReminder: requestReminder
  };
})(window);
