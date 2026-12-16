const config = require('../config');
const { checkDb } = require('../config/database');

async function check(req, res) {
  const dbConnected = await checkDb();
  res.json({
    status: 'ok',
    service: 'medisphere-api',
    env: config.env,
    time: new Date().toISOString(),
    uptimeSec: Math.round(process.uptime()),
    db: { connected: dbConnected },
    ai: {
      gatewayUrl: config.aiServiceUrl,
      explicitlyConfigured: Boolean(process.env.AI_SERVICE_URL),
    },
  });
}

module.exports = { check };
