const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function saveBuffer(baseDir, subFolder, buffer, originalName) {
  const ext = path
    .extname(originalName || '')
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '')
    .slice(0, 10);
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dir = path.join(baseDir, subFolder || '', yyyy, mm);
  fs.mkdirSync(dir, { recursive: true });
  const name = `${crypto.randomUUID()}${ext}`;
  const absolute = path.join(dir, name);
  fs.writeFileSync(absolute, buffer);
  return path.relative(baseDir, absolute).split(path.sep).join('/');
}

function resolvePath(baseDir, relativePath) {
  const base = path.resolve(baseDir);
  const target = path.resolve(base, relativePath);
  if (!target.startsWith(base + path.sep) && target !== base) {
    throw new Error('Invalid storage path');
  }
  return target;
}

function removeFile(baseDir, relativePath) {
  try {
    fs.unlinkSync(resolvePath(baseDir, relativePath));
    return true;
  } catch (err) {
    return false;
  }
}

module.exports = { saveBuffer, resolvePath, removeFile };
