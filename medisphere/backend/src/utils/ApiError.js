class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message || code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(code, message, details) {
    return new ApiError(400, code, message || 'Bad request', details);
  }

  static unauthorized(code, message) {
    return new ApiError(401, code, message || 'Authentication required');
  }

  static forbidden(code, message) {
    return new ApiError(403, code, message || 'Forbidden');
  }

  static notFound(code, message) {
    return new ApiError(404, code, message || 'Not found');
  }

  static conflict(code, message) {
    return new ApiError(409, code, message || 'Conflict');
  }

  static payloadTooLarge(message) {
    return new ApiError(413, 'FILE_TOO_LARGE', message || 'File too large');
  }

  static unprocessable(details) {
    return new ApiError(422, 'VALIDATION_FAILED', 'Validation failed', details);
  }

  static unavailable(code, message) {
    return new ApiError(503, code, message || 'Service unavailable');
  }

  static badGateway(code, message) {
    return new ApiError(502, code, message || 'Upstream service error');
  }

  static internal(message) {
    return new ApiError(500, 'INTERNAL_ERROR', message || 'Internal server error');
  }
}

module.exports = ApiError;
