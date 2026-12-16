const http = require('http');
const fs = require('fs');

function doRequest(method, urlPath, headers, body) {
  return new Promise((resolve, reject) => {
    const opts = { hostname: 'localhost', port: 4000, path: urlPath, method, headers: headers || {} };
    const req = http.request(opts, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(d) }); }
        catch { resolve({ status: res.statusCode, body: d }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function buildMultipart(fileName, mime, fileBuf, fields) {
  const B = 'BoundaryX' + Date.now();
  const enc = [];
  for (const [k, v] of Object.entries(fields || {})) {
    enc.push(Buffer.from('--' + B + '\r\nContent-Disposition: form-data; name="' + k + '"\r\n\r\n' + v + '\r\n'));
  }
  const head = Buffer.from('--' + B + '\r\nContent-Disposition: form-data; name="file"; filename="' + fileName + '"\r\nContent-Type: ' + mime + '\r\n\r\n');
  const tail = Buffer.from('\r\n--' + B + '--\r\n');
  return { ct: 'multipart/form-data; boundary=' + B, buf: Buffer.concat([head, fileBuf, ...enc, tail]) };
}

async function main() {
  const lb = JSON.stringify({ identifier: 'john', password: 'password123' });
  const lr = await doRequest('POST', '/api/auth/login', { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(lb) }, lb);
  console.log('Login:', lr.status === 200 ? 'OK' : 'FAIL');
  const H = { Authorization: 'Bearer ' + lr.body.token };

  const scanDir = 'C:/Users/lucky/Downloads/Medinew/medisphere/backend/storage/uploads/scans/2026/08';
  const testFile = fs.readdirSync(scanDir).find(f => /\.(jpg|jpeg|png)$/i.test(f) && fs.statSync(scanDir + '/' + f).size > 10000);
  const img = fs.readFileSync(scanDir + '/' + testFile);
  const mime = testFile.match(/\.png/i) ? 'image/png' : 'image/jpeg';
  console.log('Test image:', testFile, '(' + img.length + ' bytes)\n');

  let pass = 0, fail = 0;
  function ok(n, c, d) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FAIL ' + n + (d ? ' — ' + d : '')); } }

  // 1. Photos upload
  const { ct: ct1, buf: b1 } = buildMultipart(testFile, mime, img, { analysisType: 'INJURY', note: 'timeline' });
  const r1 = await doRequest('POST', '/api/ai/photos', { ...H, 'Content-Type': ct1, 'Content-Length': b1.length }, b1);
  ok('POST /api/ai/photos → 200', r1.status === 200, r1.status + ' ' + JSON.stringify(r1.body).substring(0, 120));

  // 2. Injury analyze
  const { ct: ct2, buf: b2 } = buildMultipart(testFile, mime, img, { source: 'diagnostic', modality: 'image' });
  const r2 = await doRequest('POST', '/api/ai/injury/analyze', { ...H, 'Content-Type': ct2, 'Content-Length': b2.length }, b2);
  ok('POST /api/ai/injury/analyze → 200', r2.status === 200, r2.status + ' ' + JSON.stringify(r2.body).substring(0, 120));
  ok('injury has imageId', !!r2.body.imageId);

  // 3. Jaundice analyze
  const { ct: ct3, buf: b3 } = buildMultipart(testFile, mime, img, { source: 'diagnostic', modality: 'image' });
  const r3 = await doRequest('POST', '/api/ai/jaundice/analyze', { ...H, 'Content-Type': ct3, 'Content-Length': b3.length }, b3);
  ok('POST /api/ai/jaundice/analyze → 200', r3.status === 200, r3.status + ' ' + JSON.stringify(r3.body).substring(0, 120));

  // 4. Prescription OCR
  const { ct: ct4, buf: b4 } = buildMultipart(testFile, mime, img, { source: 'rxreader', modality: 'image' });
  const r4 = await doRequest('POST', '/api/ai/prescription/analyze', { ...H, 'Content-Type': ct4, 'Content-Length': b4.length }, b4);
  ok('POST /api/ai/prescription/analyze → 200', r4.status === 200, r4.status + ' ' + JSON.stringify(r4.body).substring(0, 200));
  ok('prescription has ocrQuality', !!(r4.body && r4.body.ocrQuality));

  // 5. Timeline
  const r5 = await doRequest('GET', '/api/ai/photos', H);
  ok('GET /api/ai/photos → array', Array.isArray(r5.body) && r5.body.length > 0, 'count=' + (r5.body.length || 0));

  // 6. Image file
  if (r2.body && r2.body.imageId) {
    const r6 = await doRequest('GET', '/api/ai/images/' + r2.body.imageId + '/file', H);
    ok('GET /api/ai/images/:id/file → 200', r6.status === 200);
  }

  // 7. SPA served
  const r7 = await doRequest('GET', '/', null);
  ok('SPA served at /', r7.status === 200);

  console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e.stack); process.exit(1); });
