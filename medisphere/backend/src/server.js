const app = require('./app');
const config = require('./config');
const logger = require('./utils/logger');
const { connectDb, disconnectDb } = require('./config/database');
const remindersService = require('./services/reminders.service');

let server = null;
let stopReminders = null;

function tryListen(port) {
  return new Promise((resolve, reject) => {
    server = app.listen(port, () => {
      logger.info(`MediSphere API listening on http://localhost:${port} (${config.env})`);
      resolve(server);
    });
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        logger.warn(`Port ${port} in use, trying ${port + 1}...`);
        server = null;
        resolve(tryListen(port + 1));
      } else {
        reject(err);
      }
    });
  });
}

async function start() {
  try {
    await connectDb();
    logger.info('Database connected');
    stopReminders = remindersService.startRemindersWorker();
  } catch (err) {
    logger.warn(`Database unavailable - starting in DEGRADED mode: ${err.message}`);
  }

  await tryListen(config.port);
}

async function shutdown(signal) {
  logger.info(`${signal} received - shutting down`);
  if (stopReminders) stopReminders();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDb();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => logger.error('Unhandled rejection', reason));

start();

module.exports = { start };
