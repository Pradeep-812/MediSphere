// Direct test of the parser with realistic prescription OCR text
const path = require('path');
const mod = require(path.join(__dirname, '..', 'backend', 'node_modules', '..', 'src', 'services', 'imageAnalysis.service.js'));

// Simulate what a real Indian prescription OCR might produce
const testTexts = [
  // Case 1: Typical printed prescription
  `Dr. Sarah Wilson
Date: 26/08/2026
Tab Paracetamol 500 mg - 1 tab TDS x 5 days
Cap Omeprazole 20 mg - 1 cap before breakfast x 7 days
Tab Metformin 500 mg - 1 tab after dinner x 30 days
Syrup Cetirizine 5 mg - 5 ml at night x 3 days`,

  // Case 2: OCR garbled but still parseable
  `Tab Amoxicillin 250mg 1 BD after food
Cap Pantop 40 mg 1 OD before breakfast
Tab Amlodipine 5 mg 1 HS at night
Inj Diclofenac 75 mg SOS`,

  // Case 3: Lowercase OCR output (common with Tesseract)
  `tab paracetamol 500 mg 1 td
cap rabeprazole 20 mg 1 od
tab atorvastatin 10 mg 1 at night
syrup ambroxol 30 mg 5 ml bd`,

  // Case 4: Minimal info
  `Azithromycin 500mg
Panadol 650mg`
];

for (const text of testTexts) {
  // We can't call the function directly since it's not exported,
  // but we can test our regex patterns
  console.log('--- INPUT ---');
  console.log(text);
  console.log('');

  // Simulate the parser logic
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const medicines = [];
  const seen = new Set();

  const FREQUENCY_MAP = {
    'once daily': 'OD', 'daily': 'OD', 'once a day': 'OD',
    'twice daily': 'BD', 'bd': 'BD', 'b.i.d': 'BD',
    'thrice daily': 'TID', 'tid': 'TID',
    'at night': 'HS', 'hs': 'HS', 'bedtime': 'HS',
    'before breakfast': 'AC', 'before meals': 'AC',
    'after breakfast': 'PC', 'after food': 'PC', 'after meals': 'PC', 'after dinner': 'PC',
    'sos': 'PRN', 's.o.s': 'PRN',
    'weekly': 'WEEKLY',
  };

  const TIMING_KEYWORDS = {
    morning: 'after breakfast', 'after breakfast': 'after breakfast',
    afternoon: 'after lunch', 'after lunch': 'after lunch',
    night: 'at night', evening: 'at night', 'at night': 'at night',
    bedtime: 'at bedtime', 'before sleep': 'at bedtime',
    'before food': 'before meals', 'before meals': 'before meals',
    'after food': 'after meals', 'after meals': 'after meals',
  };

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (/^(dr\.|doctor|date|reg)/i.test(line)) continue;
    if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(line)) continue;
    if (line.length < 5) continue;

    let foundOnLine = false;

    // Pass 1
    const regex1 = /\b([A-Z][a-zA-Z]{2,25})\b\s*(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|units?|%)/gi;
    let medMatch;
    while ((medMatch = regex1.exec(line)) !== null) {
      const name = medMatch[1];
      const dose = medMatch[2] + ' ' + medMatch[3];
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      foundOnLine = true;
      let frequency = '';
      for (const [keyword, code] of Object.entries(FREQUENCY_MAP)) {
        if (lower.includes(keyword)) { frequency = code; break; }
      }
      let timing = '';
      for (const [keyword, timingText] of Object.entries(TIMING_KEYWORDS)) {
        if (lower.includes(keyword)) { timing = timingText; break; }
      }
      let duration = '';
      const durMatch = line.match(/x\s*(\d+)\s*(?:days?|days|d)\b/i) || line.match(/for\s+(\d+)\s*(?:days?|weeks?|months?)/i);
      if (durMatch) duration = durMatch[0];
      medicines.push({ name, dose, frequency: frequency || 'As directed', timing: timing || null, duration: duration || null });
    }

    // Pass 2: Tab/Cap/Inj prefix
    if (!foundOnLine) {
      const tabRegex = /\b(?:tab(?:let)?|cap(?:sule)?|inj(?:ection)?|syrup|susp(?:ension)?|drops?|gel|cream|ointment)\s+([a-zA-Z][a-zA-Z0-9]{1,25})\b/gi;
      let tabMatch;
      while ((tabMatch = tabRegex.exec(line)) !== null) {
        const name = tabMatch[1];
        const key = name.toLowerCase();
        if (seen.has(key) || key.length < 3) continue;
        seen.add(key);
        foundOnLine = true;
        const doseMatch = line.match(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b[^\\n]{0,20}?(\\d+(?:\\.\\d+)?)\\s*(mg|mcg|g|ml|iu|units?|%)', 'i'));
        const dose = doseMatch ? doseMatch[1] + ' ' + doseMatch[2] : null;
        let frequency = '';
        for (const [keyword, code] of Object.entries(FREQUENCY_MAP)) {
          if (lower.includes(keyword)) { frequency = code; break; }
        }
        let timing = '';
        for (const [keyword, timingText] of Object.entries(TIMING_KEYWORDS)) {
          if (lower.includes(keyword)) { timing = timingText; break; }
        }
        medicines.push({ name, dose, frequency: frequency || 'As directed', timing: timing || null });
      }
    }

    // Pass 3: loose
    if (!foundOnLine) {
      const looseRegex = /\b([a-zA-Z]{3,25})\b\s+(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|units?|%)/g;
      let looseMatch;
      while ((looseMatch = looseRegex.exec(line)) !== null) {
        const name = looseMatch[1];
        const dose = looseMatch[2] + ' ' + looseMatch[3];
        const key = name.toLowerCase();
        if (seen.has(key) || key.length < 3) continue;
        if (/^(the|and|for|with|this|that|from|have|has|had|not|but|are|was|were|can|may|should|would|could|take|after|before|daily|once|twice|times|every|each|day|tablet|dose|tab|cap|inj|use|disp|sig|qty|ref|no|rs|inr|rup)$/i.test(key)) continue;
        seen.add(key);
        let frequency = '';
        for (const [keyword, code] of Object.entries(FREQUENCY_MAP)) {
          if (lower.includes(keyword)) { frequency = code; break; }
        }
        medicines.push({ name, dose, frequency: frequency || 'As directed' });
      }
    }
  }

  console.log('Found', medicines.length, 'medicines:');
  medicines.forEach(m => console.log('  -', m.name, m.dose || '', '|', m.frequency, m.timing || '', m.duration || ''));
  console.log('\n===\n');
}
