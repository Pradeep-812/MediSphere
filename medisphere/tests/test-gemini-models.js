const fs = require('fs');
const envPath = 'C:/Users/lucky/Downloads/Medinew/medisphere/backend/.env';
const env = {};
fs.readFileSync(envPath,'utf8').split('\n').forEach(l => { const t=l.trim(); if(!t||t.startsWith('#'))return; const i=t.indexOf('='); if(i>0) env[t.slice(0,i)]=t.slice(i+1); });
const key = env.GEMINI_API_KEY;
const tinyBuf = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');

const models = ['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.7-flash'];

async function test(m) {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent?key=' + key, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({contents:[{parts:[{text:'Say OK'},{inlineData:{mimeType:'image/png',data:tinyBuf.toString('base64')}}]}], generationConfig:{temperature:0.1,maxOutputTokens:10}}),
      signal: AbortSignal.timeout(15000)
    });
    const d = await r.json();
    if (r.ok) console.log(m, '-> OK:', d.candidates?.[0]?.content?.parts?.[0]?.text?.trim());
    else console.log(m, '->', r.status, d.error?.message?.slice(0,80));
  } catch(e) { console.log(m, '-> ERROR:', e.message?.slice(0,80)); }
}

(async () => { for (const m of models) await test(m); })();
