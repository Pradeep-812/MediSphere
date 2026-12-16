/* ============================================================
 * MediSphere — api.js (core HTTP client)
 * Single gateway for ALL network access from the frontend.
 *
 * - Base URL resolution: window.MEDISPHERE_API_BASE override,
 *   else same-origin, else demo mode when opened via file://
 * - JWT bearer token attached automatically when present.
 * - In demo mode (no backend configured) request() resolves to
 *   null so callers fall back to clearly-labelled offline states.
 * ============================================================ */
(function (global) {
  'use strict';

  var TOKEN_KEY = 'medisphere_token';

  function resolveBase() {
    if (typeof global.MEDISPHERE_API_BASE !== 'undefined') return global.MEDISPHERE_API_BASE;
    return (location.protocol === 'file:') ? '' : location.origin;
  }

  var baseUrl = resolveBase();

  function base() { return baseUrl; }

  function isConfigured() { return !!baseUrl; }

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function setToken(token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch (e) { /* storage unavailable */ }
  }

  function clearToken() { setToken(''); }

  /**
   * request(path, options)
   * options: { method, body (object|string), formData, headers }
   * Resolves parsed JSON, null on 204, or null in demo mode.
   * Rejects with Error(status) on non-2xx responses.
   */
  function request(path, options) {
    options = options || {};
    if (!baseUrl) return Promise.resolve(null); // demo / offline mode
    var headers = Object.assign({}, options.headers || {});
    var body = options.body;
    if (body && typeof body !== 'string' && !options.formData) {
      body = JSON.stringify(body);
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    }
    var token = getToken();
    if (token && !headers['Authorization']) headers['Authorization'] = 'Bearer ' + token;
    return fetch(baseUrl + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.formData ? options.formData : body
    }).then(function (res) {
      if (res.status === 401) clearToken();
      if (!res.ok) {
        var err = new Error('API ' + res.status + ' on ' + path);
        err.status = res.status;
        throw err;
      }
      if (res.status === 204) return null;
      return res.json();
    });
  }

  /** Multipart upload helper: appends `file` plus extra fields. */
  function uploadFile(path, file, fields) {
    if (!baseUrl) return Promise.resolve(null);
    var fd = new FormData();
    fd.append('file', file);
    Object.keys(fields || {}).forEach(function (k) {
      if (fields[k] !== undefined && fields[k] !== null) fd.append(k, String(fields[k]));
    });
    return request(path, { method: 'POST', formData: fd });
  }

  global.MediSphereApi = {
    base: base,
    isConfigured: isConfigured,
    getToken: getToken,
    setToken: setToken,
    clearToken: clearToken,
    request: request,
    uploadFile: uploadFile,
    TOKEN_KEY: TOKEN_KEY
  };

  // Shared namespace every domain service attaches itself to.
  global.MediSphereServices = { api: global.MediSphereApi };
})(window);
