const http = require('http');
const fs = require('fs');
function doReq(method, path, headers, body) {
  return new Promise((resolve, reject) => {
    const opts = { hostname: 'localhost', port: 4000, path, method, headers: headers || {} };
    const req = http.request(opts, res => { let d=''; res.on('data',c=>d+=c); res.on('end',()=>{ try{resolve({status:res.statusCode,body:JSON.parse(d)})}catch{resolve({status:res.statusCode,body:d})} }); });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
function buildMp(fileName, mime, fileBuf, fields) {
  const B = 'Bnd' + Date.now();
  const enc = [];
  for (const [k,v] of Object.entries(fields||{})) enc.push(Buffer.from('--'+B+'\r\nContent-Disposition: form-data; name="'+k+'"\r\n\r\n'+v+'\r\n'));
  const head = Buffer.from('--'+B+'\r\nContent-Disposition: form-data; name="file"; filename="'+fileName+'"\r\nContent-Type: '+mime+'\r\n\r\n');
  const tail = Buffer.from('\r\n--'+B+'--\r\n');
  return { ct: 'multipart/form-data; boundary='+B, buf: Buffer.concat([head, fileBuf, ...enc, tail]) };
}
async function main() {
  const lb = JSON.stringify({identifier:'john',password:'password123'});
  const lr = await doReq('POST','/api/auth/login',{'Content-Type':'application/json','Content-Length':Buffer.byteLength(lb)},lb);
  const H = {Authorization:'Bearer '+lr.body.token};
  const scanDir = 'C:/Users/lucky/Downloads/Medinew/medisphere/backend/storage/uploads/scans/2026/08';
  const f = fs.readdirSync(scanDir).find(x=>/\.jpe?g$/i.test(x)&&fs.statSync(scanDir+'/'+x).size>10000);
  const img = fs.readFileSync(scanDir+'/'+f);
  const {ct,buf} = buildMp(f,'image/jpeg',img,{source:'rxreader',modality:'image'});
  const r = await doReq('POST','/api/ai/prescription/analyze',{...H,'Content-Type':ct,'Content-Length':buf.length},buf);
  console.log('=== PRESCRIPTION RESULT ===');
  console.log(JSON.stringify(r.body,null,2));
  console.log('\nmedicinesFound count:', (r.body.medicinesFound||[]).length);
  console.log('ocrQuality:', r.body.ocrQuality);
  console.log('ocrText length:', (r.body.ocrText||'').length);
}
main().catch(e=>{console.error(e);process.exit(1)});
