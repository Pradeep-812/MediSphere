const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '..', 'backend', '.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return;
  const idx = trimmed.indexOf('=');
  if (idx > 0) env[trimmed.slice(0, idx)] = trimmed.slice(idx + 1);
});

const imagePath = process.argv[2];
if (!imagePath || !fs.existsSync(imagePath)) {
  console.log('Usage: node tests/test-openai-vision.js <path-to-prescription-image>');
  process.exit(1);
}

const apiKey = env.GEMINI_API_KEY;
const model = env.GEMINI_MODEL || 'gemini-2.0-flash';

console.log(`API Key: ${apiKey?.slice(0, 8)}... (${apiKey?.length} chars)`);
console.log(`Model: ${model}`);
console.log(`Image: ${imagePath}`);

(async () => {
  const buffer = fs.readFileSync(imagePath);
  const base64 = buffer.toString('base64');
  const ext = path.extname(imagePath).slice(1) || 'png';
  const mimeType = `image/${ext}`;

  console.log(`Image size: ${buffer.length} bytes, base64 length: ${base64.length}`);

  const prompt = `You are a clinical OCR assistant specialized in reading medical prescriptions.
You receive an image of a prescription and must extract ALL medications listed.

Rules:
- Extract every single medicine you can see, even if partially visible or scribbled.
- For each medicine provide: name, dosage, frequency, timing, duration.
- Use standard medical abbreviations (OD=once daily, BD=twice daily, TDS=three times, QID=four times, HS=at bedtime, SOS=as needed, AC=before food, PC=after food).
- If dosage is not clearly visible, mark as null.
- If frequency is not written, mark as null.
- For drug names: use proper capitalization.
- Ignore non-medication text (hospital names, doctor names, addresses, dates).
- If the image is blurry, still extract whatever you can see.
- NEVER invent medicines that aren't visible.

Return a JSON object with this exact structure:
{
  "medicines": [
    {
      "name": "Drug Name",
      "dosage": "500 mg",
      "frequency": "TDS",
      "timing": "After food",
      "duration": "5 days"
    }
  ],
  "warnings": ["any clinical warnings"],
  "prescriptionNotes": "any additional notes"
}

Return ONLY valid JSON, no markdown fences, no extra text.`;

  const t0 = Date.now();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: base64 } },
        ],
      }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 2000,
        responseMimeType: 'application/json',
      },
    }),
  });

  console.log(`\nHTTP ${response.status} in ${Date.now() - t0}ms`);

  const data = await response.json();

  if (!response.ok) {
    console.log('\n=== API ERROR ===');
    console.log(JSON.stringify(data, null, 2));
    process.exit(1);
  }

  const content = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  console.log('\n=== RAW AI RESPONSE ===');
  console.log(content);

  let cleaned = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  try {
    const parsed = JSON.parse(cleaned);
    console.log('\n=== PARSED MEDICINES ===');
    console.log(JSON.stringify(parsed.medicines, null, 2));
    console.log(`\nTotal medicines found: ${parsed.medicines?.length || 0}`);
  } catch (e) {
    console.log('\n=== JSON PARSE FAILED ===');
    console.log(e.message);
    console.log('Cleaned text:', cleaned.slice(0, 500));
  }
})();
