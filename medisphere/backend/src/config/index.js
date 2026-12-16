const path = require('path');
require('dotenv').config();

const intOr = (value, fallback) => {
  const parsed = parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const config = {
  env: process.env.NODE_ENV || 'development',
  port: intOr(process.env.PORT, 4000),

  jwtSecret: process.env.JWT_SECRET || 'medisphere-dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',

  corsOrigin: (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),

  aiServiceUrl: (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, ''),
  aiTimeoutMs: intOr(process.env.AI_TIMEOUT_MS, 15000),

  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o',

  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',

  uploadDir: path.resolve(__dirname, '..', '..', process.env.UPLOAD_DIR || 'storage/uploads'),
  maxUploadMb: intOr(process.env.MAX_UPLOAD_MB, 10),

  // Optional SPA hosting from the API process (production build copies the
  // frontend into backend/dist/public). Set STATIC_DIR to override.
  staticDir: process.env.STATIC_DIR
    ? path.resolve(process.env.STATIC_DIR)
    : path.resolve(__dirname, '..', '..', 'dist', 'public'),

  databaseUrl: process.env.DATABASE_URL || '',
};

if (config.env === 'production') {
  const missing = [];
  if (!process.env.JWT_SECRET) missing.push('JWT_SECRET');
  if (!process.env.DATABASE_URL) missing.push('DATABASE_URL');
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables in production: ${missing.join(', ')}`);
  }
}

module.exports = config;
