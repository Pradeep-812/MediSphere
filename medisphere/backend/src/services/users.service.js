const { getDb } = require('../config/database');

async function getSelf(userId) {
  const user = await getDb().user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, role: true, phone: true, createdAt: true },
  });
  if (!user) throw new Error('User not found');
  return { user };
}

async function updateSelf(userId, data) {
  const patch = {};
  if (data.name !== undefined && String(data.name).trim()) patch.name = String(data.name).trim().slice(0, 120);
  if (data.phone !== undefined) patch.phone = data.phone === '' ? null : String(data.phone).trim().slice(0, 30);
  const updated = await getDb().user.update({
    where: { id: userId },
    data: patch,
    select: { id: true, name: true, email: true, role: true, phone: true },
  });
  return { user: updated };
}

module.exports = { getSelf, updateSelf };
