const { PrismaClient } = require('@prisma/client');

let client = null;

function getDb() {
  if (!client) {
    client = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  }
  return client;
}

async function connectDb() {
  const db = getDb();
  await db.$connect();
  return db;
}

async function disconnectDb() {
  if (client) {
    await client.$disconnect();
    client = null;
  }
}

async function checkDb() {
  try {
    await getDb().$queryRaw`SELECT 1`;
    return true;
  } catch (err) {
    return false;
  }
}

module.exports = { getDb, connectDb, disconnectDb, checkDb };
