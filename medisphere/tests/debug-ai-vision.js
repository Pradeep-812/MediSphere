const http = require('http');
const fs = require('fs');
const path = require('path');
const FormData = require('form-data');

const BASE = 'http://localhost:4000';

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'john@example.com', password: 'password123' }),
  });
  const data = await res.json();
  return data.token;
}

async function testAI(token, imagePath) {
  const ext = path.extname(imagePath).slice(1) || 'jpg';
  const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
  const fileBuffer = fs.readFileSync(imagePath);

  const boundary = '----TestBoundary' + Date.now();
  const parts = [];
  parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="prescription.${ext}"\r\nContent-Type: ${mime}\r\n\r\n`);
  parts.push(fileBuffer);
  parts.push(`\r\n--${boundary}--\r\n`);

  const body = Buffer.concat([
    Buffer.from(parts[0]),
    fileBuffer,
    Buffer.from(parts[2]),
  ]);

  const res = await fetch(`${BASE}/api/ai/prescription/analyze`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body,
  });

  const data = await res.json();
  console.log('=== AI VISION RESULT ===');
  console.log(JSON.stringify(data, null, 2));
  console.log(`\nmedicinesFound count: ${data.medicinesFound?.length || 0}`);
  console.log(`model_version: ${data.modelVersion || data.model_version}`);
  console.log(`ocrQuality: ${data.ocrQuality}`);
}

(async () => {
  const imagePath = process.argv[2] || path.join(__dirname, '..', 'backend', 'storage', 'uploads', '04991c33-c0a8-467f-9f69-79b739b75915.jpg');
  console.log(`Image: ${imagePath}`);
  console.log(`Exists: ${fs.existsSync(imagePath)}`);

  /* Check config loading */
  require('dotenv').config({ path: path.join(__dirname, '..', 'backend', '.env') });
  const hasKey = !!process.env.OPENAI_API_KEY;
  console.log(`OPENAI_API_KEY loaded: ${hasKey} (length: ${(process.env.OPENAI_API_KEY || '').length})`);

  const token = await login();
  console.log(`Login: OK`);
  await testAI(token, imagePath);
})();
