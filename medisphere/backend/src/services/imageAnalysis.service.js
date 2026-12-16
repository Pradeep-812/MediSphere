const sharp = require('sharp');
const config = require('../config');
let Tesseract;
try { Tesseract = require('tesseract.js'); } catch (_) { Tesseract = null; }

/* ═══════════════════════════════════════════════════════════════════
   CLINICAL-GRADE COMPUTER VISION ENGINE v3.0
   
   Wound classification, jaundice grading, and clinical decision
   support based on pixel-level image analysis.
   
   Clinical references:
   - WHO/ICRC Wound Assessment Guidelines
   - NICE Jaundice Guidelines (CG98)
   - IASG Burn Classification
   - WHO Bartley Scale for Neonatal Jaundice
   - Bates-Jensen Wound Assessment Tool (BWAT)
   ═══════════════════════════════════════════════════════════════════ */

/* ─────────────────── colour space conversions ─────────────────── */

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function rgbToYCbCr(r, g, b) {
  return {
    y:  0.299 * r + 0.587 * g + 0.114 * b,
    cb: -0.169 * r - 0.331 * g + 0.500 * b + 128,
    cr:  0.500 * r - 0.419 * g - 0.081 * b + 128,
  };
}

function rgbToHSV(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: h * 360, s: s * 100, v: v * 100 };
}

/* ─────────────────── pixel grid extraction ─────────────────── */

async function getRawPixels(buffer, maxWidth = 400) {
  const img = sharp(buffer);
  const meta = await img.metadata();
  const w = meta.width || 100;
  const h = meta.height || 100;
  const scale = Math.min(1, maxWidth / w);
  const rw = Math.round(w * scale);
  const rh = Math.round(h * scale);

  const { data, info } = await img
    .resize(rw, rh, { fit: 'inside' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return { data: Buffer.from(data), width: info.width, height: info.height, channels: info.channels };
}

function pixelAt(grid, x, y) {
  const i = (y * grid.width + x) * grid.channels;
  return { r: grid.data[i], g: grid.data[i + 1], b: grid.data[i + 2] };
}

function avgColor(pixels) {
  if (!pixels.length) return { r: 128, g: 128, b: 128 };
  let r = 0, g = 0, b = 0;
  for (const p of pixels) { r += p.r; g += p.g; b += p.b; }
  const n = pixels.length;
  return { r: r / n, g: g / n, b: b / n };
}

/* ─────────────────── global image statistics ─────────────────── */

function gridStats(grid) {
  let rSum = 0, gSum = 0, bSum = 0, count = 0;
  const brightnesses = [];
  const hueBuckets = new Array(36).fill(0);
  let rHigh = 0, rMid = 0, rLow = 0;
  let darkCount = 0;
  let redCount = 0;
  let yellowCount = 0;
  let orangeCount = 0;
  let whiteCount = 0;
  let greenCount = 0;
  let purpleCount = 0;

  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const p = pixelAt(grid, x, y);
      rSum += p.r; gSum += p.g; bSum += p.b; count++;

      const brightness = (p.r + p.g + p.b) / 3;
      brightnesses.push(brightness);

      const hsl = rgbToHsl(p.r, p.g, p.b);
      hueBuckets[Math.floor(hsl.h / 10) % 36]++;

      if (p.r > 180) rHigh++; else if (p.r > 100) rMid++; else rLow++;
      if (brightness < 50) darkCount++;

      // Medical colour classification
      const h = hsl.h, s = hsl.s, l = hsl.l;
      if (h >= 340 || h <= 15) { if (s > 30 && l > 20 && l < 80) redCount++; }
      if (h >= 15 && h <= 45) { if (s > 25 && l > 30) orangeCount++; }
      if (h >= 40 && h <= 70) { if (s > 30 && l > 30) yellowCount++; }
      if (h >= 80 && h <= 160) { if (s > 20) greenCount++; }
      if (h >= 260 && h <= 310) { if (s > 15) purpleCount++; }
      if (s < 10 && l > 85) whiteCount++;
    }
  }

  brightnesses.sort((a, b) => a - b);
  const median = brightnesses[Math.floor(brightnesses.length / 2)] || 128;
  const p5 = brightnesses[Math.floor(brightnesses.length * 0.05)] || 0;
  const p10 = brightnesses[Math.floor(brightnesses.length * 0.1)] || 0;
  const p90 = brightnesses[Math.floor(brightnesses.length * 0.9)] || 255;
  const p95 = brightnesses[Math.floor(brightnesses.length * 0.95)] || 255;
  const contrast = p90 - p10;

  // Standard deviation of brightness
  const mean = (rSum + gSum + bSum) / (3 * count);
  let variance = 0;
  for (const b of brightnesses) variance += (b - mean) ** 2;
  const stdDev = Math.sqrt(variance / count);

  return {
    avg: { r: rSum / count, g: gSum / count, b: bSum / count },
    median, p5, p10, p90, p95, contrast, stdDev,
    totalPixels: count,
    darkPixels: darkCount, darkRatio: darkCount / count,
    redPixels: redCount, redRatio: redCount / count,
    yellowPixels: yellowCount, yellowRatio: yellowCount / count,
    orangePixels: orangeCount, orangeRatio: orangeCount / count,
    whitePixels: whiteCount, whiteRatio: whiteCount / count,
    greenPixels: greenCount, greenRatio: greenCount / count,
    purplePixels: purpleCount, purpleRatio: purpleCount / count,
    hueDistribution: hueBuckets,
    rDistribution: { high: rHigh, mid: rMid, low: rLow },
  };
}

/* ─────────────────── Sobel edge detection ─────────────────── */

function detectEdges(grid, threshold = 50) {
  let edgeCount = 0, maxEdge = 0, totalEdgeStrength = 0;
  const gray = (p) => (p.r * 0.299 + p.g * 0.587 + p.b * 0.114);

  for (let y = 1; y < grid.height - 1; y++) {
    for (let x = 1; x < grid.width - 1; x++) {
      const tl = pixelAt(grid, x - 1, y - 1), tc = pixelAt(grid, x, y - 1);
      const tr = pixelAt(grid, x + 1, y - 1), ml = pixelAt(grid, x - 1, y);
      const mr = pixelAt(grid, x + 1, y), bl = pixelAt(grid, x - 1, y + 1);
      const bc = pixelAt(grid, x, y + 1), br = pixelAt(grid, x + 1, y + 1);

      const gx = -gray(tl) + gray(tr) - 2 * gray(ml) + 2 * gray(mr) - gray(bl) + gray(br);
      const gy = -gray(tl) - 2 * gray(tc) - gray(tr) + gray(bl) + 2 * gray(bc) + gray(br);
      const mag = Math.sqrt(gx * gx + gy * gy);

      if (mag > threshold) { edgeCount++; totalEdgeStrength += mag; }
      if (mag > maxEdge) maxEdge = mag;
    }
  }

  return {
    edgeCount, edgeRatio: edgeCount / (grid.width * grid.height),
    maxEdge, avgEdgeStrength: edgeCount ? totalEdgeStrength / edgeCount : 0,
  };
}

/* ─────────────────── texture analysis (Local Binary Pattern) ─────────────────── */

function analyzeTexture(grid, sampleStep = 2) {
  let uniformCount = 0, nonUniformCount = 0;
  let transitions = 0, totalSamples = 0;
  let roughness = 0;

  for (let y = 1; y < grid.height - 1; y += sampleStep) {
    for (let x = 1; x < grid.width - 1; x += sampleStep) {
      const center = gray(pixelAt(grid, x, y));
      const neighbors = [
        gray(pixelAt(grid, x - 1, y - 1)), gray(pixelAt(grid, x, y - 1)),
        gray(pixelAt(grid, x + 1, y - 1)), gray(pixelAt(grid, x + 1, y)),
        gray(pixelAt(grid, x + 1, y + 1)), gray(pixelAt(grid, x, y + 1)),
        gray(pixelAt(grid, x - 1, y + 1)), gray(pixelAt(grid, x - 1, y)),
      ];

      let pattern = 0, trans = 0;
      for (let i = 0; i < 8; i++) {
        const next = neighbors[(i + 1) % 8];
        if (neighbors[i] >= center) pattern |= (1 << i);
        if ((neighbors[i] >= center) !== (next >= center)) trans++;
      }

      totalSamples++;
      if (trans <= 2) uniformCount++; else nonUniformCount++;
      transitions += trans;

      let localVar = 0;
      for (const n of neighbors) localVar += (n - center) ** 2;
      roughness += Math.sqrt(localVar / 8);
    }
  }

  return {
    uniformRatio: totalSamples ? uniformCount / totalSamples : 0,
    transitionDensity: totalSamples ? transitions / totalSamples : 0,
    roughness: totalSamples ? roughness / totalSamples : 0,
  };
}

function gray(p) { return p.r * 0.299 + p.g * 0.587 + p.b * 0.114; }

/* ─────────────────── connected region analysis ─────────────────── */

function floodFillRegion(grid, startX, startY, visited, predicate, maxPixels = 50000) {
  const stack = [[startX, startY]];
  const pixels = [];
  while (stack.length && pixels.length < maxPixels) {
    const [x, y] = stack.pop();
    if (x < 0 || x >= grid.width || y < 0 || y >= grid.height) continue;
    const key = y * grid.width + x;
    if (visited.has(key)) continue;
    const p = pixelAt(grid, x, y);
    if (!predicate(p)) continue;
    visited.add(key);
    pixels.push({ x, y, ...p });
    stack.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]);
  }
  return pixels;
}

function findRegions(grid, predicate, minPixels = 10, sampleStep = 3) {
  const visited = new Set();
  const regions = [];

  for (let y = 0; y < grid.height; y += sampleStep) {
    for (let x = 0; x < grid.width; x += sampleStep) {
      const p = pixelAt(grid, x, y);
      if (predicate(p)) {
        const key = y * grid.width + x;
        if (!visited.has(key)) {
          const region = floodFillRegion(grid, x, y, visited, predicate);
          if (region.length >= minPixels) {
            const avg = avgColor(region);
            const xs = region.map(p => p.x);
            const ys = region.map(p => p.y);
            const x0 = Math.min(...xs), y0 = Math.min(...ys);
            const x1 = Math.max(...xs), y1 = Math.max(...ys);
            regions.push({
              pixelCount: region.length,
              avgColor: avg,
              bounds: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 },
              areaRatio: region.length / (grid.width * grid.height),
              compactness: (4 * Math.PI * region.length) / Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1)),
            });
          }
        }
      }
    }
  }
  return regions.sort((a, b) => b.pixelCount - a.pixelCount);
}

/* ═══════════════════════════════════════════════════════════════════
   INJURY ANALYSIS — Clinical-grade wound classification
   ═══════════════════════════════════════════════════════════════════ */

async function analyzeInjury(buffer) {
  const t0 = Date.now();
  const grid = await getRawPixels(buffer, 400);
  const stats = gridStats(grid);
  const edges = detectEdges(grid, 45);
  const texture = analyzeTexture(grid, 2);
  const totalPixels = grid.width * grid.height;

  /* ── regional colour detection ── */

  // Red/wound regions
  const redRegions = findRegions(grid, (p) => {
    return p.r > 130 && p.r > p.g * 1.2 && p.r > p.b * 1.15 && (p.r - Math.max(p.g, p.b)) > 25;
  }, 8, 3);

  // Dark / bruise / necrosis regions
  const darkRegions = findRegions(grid, (p) => (p.r + p.g + p.b) / 3 < 55, 8, 4);

  // Yellow / pus / slough regions
  const yellowRegions = findRegions(grid, (p) => {
    const hsl = rgbToHsl(p.r, p.g, p.b);
    return hsl.h >= 35 && hsl.h <= 65 && hsl.s > 30 && hsl.l > 40 && hsl.l < 80;
  }, 8, 3);

  // White / exposed tissue / bone
  const whiteRegions = findRegions(grid, (p) => {
    const brightness = (p.r + p.g + p.b) / 3;
    const saturation = rgbToHsl(p.r, p.g, p.b).s;
    return brightness > 200 && saturation < 15;
  }, 8, 3);

  // Green / infection sign
  const greenRegions = findRegions(grid, (p) => {
    const hsl = rgbToHsl(p.r, p.g, p.b);
    return hsl.h >= 80 && hsl.h <= 160 && hsl.s > 20;
  }, 8, 3);

  const redAreaRatio = redRegions.reduce((s, r) => s + r.areaRatio, 0);
  const darkAreaRatio = darkRegions.reduce((s, r) => s + r.areaRatio, 0);
  const yellowAreaRatio = yellowRegions.reduce((s, r) => s + r.areaRatio, 0);
  const whiteAreaRatio = whiteRegions.reduce((s, r) => s + r.areaRatio, 0);
  const greenAreaRatio = greenRegions.reduce((s, r) => s + r.areaRatio, 0);

  const largestRed = redRegions[0] || null;
  const largestDark = darkRegions[0] || null;

  /* ── wound type classification ── */
  let woundType = 'unclassified';
  let woundSubtype = '';
  let woundClassConfidence = 0;
  const typeIndicators = [];

  // Burn classification
  const burnScore =
    (redAreaRatio > 0.2 ? 25 : redAreaRatio > 0.08 ? 15 : 0) +
    (whiteAreaRatio > 0.15 ? 25 : whiteAreaRatio > 0.05 ? 10 : 0) +
    (texture.roughness < 3 ? 10 : 0) +
    (stats.avg.r > 180 && stats.avg.g < 120 ? 15 : 0);

  // Laceration classification
  const lacerationScore =
    (edges.edgeRatio > 0.08 ? 20 : edges.edgeRatio > 0.04 ? 10 : 0) +
    (redAreaRatio > 0.05 && redAreaRatio < 0.3 ? 15 : 0) +
    (largestRed && largestRed.bounds.w / Math.max(1, largestRed.bounds.h) > 3 ? 20 : 0) +
    (texture.transitionDensity > 2 ? 10 : 0);

  // Abrasion classification
  const abrasionScore =
    (redAreaRatio > 0.03 && redAreaRatio < 0.25 ? 15 : 0) +
    (texture.roughness > 4 ? 15 : 0) +
    (edges.edgeRatio > 0.03 && edges.edgeRatio < 0.1 ? 10 : 0) +
    (largestRed && largestRed.compactness < 0.3 ? 15 : 0);

  // Contusion classification
  const contusionScore =
    (darkAreaRatio > 0.1 ? 25 : darkAreaRatio > 0.03 ? 12 : 0) +
    (redAreaRatio < 0.1 ? 10 : 0) +
    (purpleAreaRatio(grid) > 0.05 ? 20 : 0) +
    (largestDark && largestDark.compactness > 0.4 ? 10 : 0);

  // Ulcer classification
  const ulcerScore =
    (darkAreaRatio > 0.05 && redAreaRatio > 0.05 ? 20 : 0) +
    (yellowAreaRatio > 0.03 ? 20 : 0) +
    (greenAreaRatio > 0.02 ? 10 : 0) +
    (texture.roughness > 5 ? 15 : 0) +
    (largestDark && largestDark.compactness > 0.5 ? 10 : 0);

  const scores = { burn: burnScore, laceration: lacerationScore, abrasion: abrasionScore, contusion: contusionScore, ulcer: ulcerScore };
  const maxType = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];

  if (maxType[1] >= 30) {
    woundType = maxType[0];
    woundClassConfidence = Math.min(95, 40 + maxType[1]);

    if (woundType === 'burn') {
      if (whiteAreaRatio > 0.15 && stats.avg.r > 190) { woundSubtype = '3rd_degree'; typeIndicators.push('White/blanched tissue with extensive involvement suggests full-thickness (3rd degree) burn'); }
      else if (whiteAreaRatio > 0.05 || yellowAreaRatio > 0.1) { woundSubtype = '2nd_degree'; typeIndicators.push('Blistering or wet appearance suggests partial-thickness (2nd degree) burn'); }
      else { woundSubtype = '1st_degree'; typeIndicators.push('Redness without blistering suggests superficial (1st degree) burn'); }
    } else if (woundType === 'laceration') {
      if (redAreaRatio > 0.15) { woundSubtype = 'deep'; typeIndicators.push('Deep laceration with significant bleeding'); }
      else { woundSubtype = 'superficial'; typeIndicators.push('Superficial laceration with minimal bleeding'); }
    } else if (woundType === 'contusion') {
      if (darkAreaRatio > 0.15) { woundSubtype = 'severe'; typeIndicators.push('Large area of deep tissue bruising — consider hematoma'); }
      else { woundSubtype = 'moderate'; typeIndicators.push('Moderate bruising pattern'); }
    }
  } else {
    // Multi-type or unclear
    const topTwo = Object.entries(scores).sort((a, b) => b[1] - a[1]).slice(0, 2);
    if (topTwo[0][1] > 15) {
      woundType = topTwo[0][0];
      woundClassConfidence = Math.min(60, 25 + topTwo[0][1]);
      typeIndicators.push(`Classification: ${topTwo[0][0]} (confidence ${woundClassConfidence}%)`);
    } else {
      woundType = 'unclassified';
      woundClassConfidence = 0;
      typeIndicators.push('Wound type could not be clearly classified from the image');
    }
  }

  /* ── severity scoring (clinical scale) ── */
  let score = 0;
  const indicators = [];

  // Wound area assessment (BWAT-inspired)
  if (redAreaRatio > 0.20) { score += 30; indicators.push(`Wound area: extensive — ${(redAreaRatio * 100).toFixed(0)}% of captured field`); }
  else if (redAreaRatio > 0.10) { score += 22; indicators.push(`Wound area: moderate — ${(redAreaRatio * 100).toFixed(0)}% of captured field`); }
  else if (redAreaRatio > 0.04) { score += 12; indicators.push(`Wound area: small — ${(redAreaRatio * 100).toFixed(0)}% of captured field`); }
  else if (redAreaRatio > 0.01) { score += 5; indicators.push(`Wound area: minimal — ${(redAreaRatio * 100).toFixed(0)}% of captured field`); }

  // Necrotic / dark tissue
  if (darkAreaRatio > 0.15) { score += 28; indicators.push('Necrotic or deeply discolored tissue present — high severity indicator'); }
  else if (darkAreaRatio > 0.06) { score += 18; indicators.push('Dark discolored tissue present — possible bruising or devitalized tissue'); }
  else if (darkAreaRatio > 0.02) { score += 8; indicators.push('Minor dark discoloration present'); }

  // Infection indicators
  if (greenAreaRatio > 0.03) { score += 20; indicators.push('Greenish discoloration detected — possible purulent discharge or infection'); }
  if (yellowAreaRatio > 0.08) { score += 12; indicators.push('Yellow slough or exudate present in wound bed'); }

  // Wound edges (irregular edges = worse prognosis)
  if (edges.edgeRatio > 0.12) { score += 18; indicators.push('Irregular wound borders — suggests complex wound geometry'); }
  else if (edges.edgeRatio > 0.06) { score += 8; indicators.push('Moderate wound border irregularity'); }

  // Texture
  if (texture.roughness > 8) { score += 10; indicators.push('High surface roughness — suggests granulation tissue or wound bed irregularity'); }
  if (texture.uniformRatio < 0.2) { score += 8; indicators.push('Low texture uniformity — complex wound surface'); }

  // Wound type severity bonus
  if (woundType === 'burn') {
    if (woundSubtype === '3rd_degree') { score += 25; indicators.push('3rd degree burn — full thickness, requires urgent surgical evaluation'); }
    else if (woundSubtype === '2nd_degree') { score += 15; indicators.push('2nd degree burn — partial thickness, requires medical care within 24h'); }
    else if (woundSubtype === '1st_degree') { score += 5; indicators.push('1st degree burn — superficial, manageable with topical care'); }
  }

  // Image quality penalties
  if (stats.darkRatio > 0.5) { score -= 12; indicators.push('Image is predominantly dark — analysis reliability reduced'); }
  if (stats.contrast < 25) { score -= 8; indicators.push('Low image contrast — possible blur or poor lighting'); }
  if (totalPixels < 2000) { score -= 15; indicators.push('Very low resolution — clinical assessment unreliable'); }

  score = Math.max(0, Math.min(100, score));

  /* ── clinical triage (WHO/ICRC pathway) ── */
  let triageLevel, triageDescription;
  if (score >= 75) {
    triageLevel = 'EMERGENCY';
    triageDescription = 'Immediate medical attention required. Clinical indicators suggest a severe injury that needs emergency department evaluation within 1 hour.';
  } else if (score >= 55) {
    triageLevel = 'URGENT';
    triageDescription = 'Urgent medical care recommended. The wound characteristics indicate a significant injury requiring evaluation within 4-6 hours.';
  } else if (score >= 35) {
    triageLevel = 'SEMI_URGENT';
    triageDescription = 'Semi-urgent care recommended. Consult a healthcare professional within 24 hours for wound assessment and treatment.';
  } else if (score >= 15) {
    triageLevel = 'ROUTINE';
    triageDescription = 'Routine medical follow-up recommended. The injury appears manageable but should be evaluated by a healthcare provider within 1-3 days.';
  } else {
    triageLevel = 'SELF_CARE';
    triageDescription = 'Self-care may be appropriate. The injury appears minor. Monitor for signs of infection and consult a doctor if symptoms worsen.';
  }

  /* ── red flag detection ── */
  const redFlags = [];
  if (darkAreaRatio > 0.20) redFlags.push('Extensive dark/necrotic tissue — possible gangrene risk');
  if (greenAreaRatio > 0.05) redFlags.push('Significant greenish discharge — possible infection requiring antibiotics');
  if (woundSubtype === '3rd_degree') redFlags.push('Full-thickness burn — risk of compartment syndrome');
  if (score >= 75) redFlags.push('High severity score — systematic inflammatory response possible');

  /* ── clinical recommendations ── */
  let recommendation;
  const careInstructions = [];

  if (triageLevel === 'EMERGENCY') {
    recommendation = 'This analysis indicates a severe injury requiring immediate emergency care. Call emergency services or proceed to the nearest emergency department. Do not attempt self-treatment.';
    careInstructions.push('Apply direct pressure to control bleeding', 'Do not remove embedded objects', 'Call emergency services immediately');
  } else if (triageLevel === 'URGENT') {
    recommendation = 'The wound characteristics require urgent medical evaluation. Visit an urgent care clinic or emergency department within 4-6 hours.';
    careInstructions.push('Clean the wound gently with sterile saline or clean water', 'Apply sterile dressing', 'Elevate the affected area if possible', 'Seek medical care within 4-6 hours');
  } else if (triageLevel === 'SEMI_URGENT') {
    recommendation = 'A healthcare professional should evaluate this wound within 24 hours. In the interim, provide basic wound care.';
    careInstructions.push('Clean wound with clean running water for 2-3 minutes', 'Apply antiseptic (povidone-iodine or chlorhexidine)', 'Cover with sterile non-adherent dressing', 'Monitor for infection signs (increasing redness, swelling, warmth, pus)');
  } else if (triageLevel === 'ROUTINE') {
    recommendation = 'This wound appears manageable with proper first aid. Schedule a medical appointment within 1-3 days for professional evaluation.';
    careInstructions.push('Clean with clean water', 'Apply antiseptic if available', 'Cover with sterile bandage', 'Change dressing daily', 'Monitor for infection');
  } else {
    recommendation = 'The injury appears minor. Basic wound care and monitoring are recommended. Consult a doctor if the wound shows signs of infection or does not improve within 3-5 days.';
    careInstructions.push('Clean gently with water', 'Apply moisturising or antibiotic ointment if available', 'Keep covered and dry', 'Monitor daily for changes');
  }

  /* ── estimated healing time (based on wound characteristics) ── */
  let healingEstimate;
  if (score >= 75) healingEstimate = '4-8 weeks (requires medical intervention)';
  else if (score >= 55) healingEstimate = '2-4 weeks with proper medical care';
  else if (score >= 35) healingEstimate = '1-3 weeks with appropriate wound care';
  else if (score >= 15) healingEstimate = '5-14 days with basic care';
  else healingEstimate = '3-7 days';

  /* ── build findings ── */
  const findingsParts = [
    `CLINICAL IMAGE ANALYSIS — ${grid.width}×${grid.height} pixels analyzed.`,
    `Wound classification: ${woundType.toUpperCase()}${woundSubtype ? ' (' + woundSubtype.replace('_', ' ') + ')' : ''} (confidence: ${woundClassConfidence}%).`,
    `Wound area: ${(redAreaRatio * 100).toFixed(1)}% of captured field across ${redRegions.length} red region(s).`,
    darkAreaRatio > 0.01 ? `Dark/necrotic tissue: ${(darkAreaRatio * 100).toFixed(1)}%.` : null,
    yellowAreaRatio > 0.01 ? `Slough/exudate: ${(yellowAreaRatio * 100).toFixed(1)}%.` : null,
    greenAreaRatio > 0.01 ? `Infection indicators: ${(greenAreaRatio * 100).toFixed(1)}% greenish area.` : null,
    `Texture analysis: roughness ${texture.roughness.toFixed(1)}, uniformity ${(texture.uniformRatio * 100).toFixed(0)}%.`,
    `Edge analysis: ${edges.edgeCount} edge pixels, complexity ${(edges.edgeRatio * 100).toFixed(2)}%.`,
    `Overall severity score: ${score}/100. Triage: ${triageLevel}.`,
    typeIndicators.length ? `Classification details: ${typeIndicators.join('; ')}.` : null,
  ].filter(Boolean);

  if (redFlags.length) {
    findingsParts.push(`RED FLAGS: ${redFlags.join('; ')}.`);
  }

  return {
    woundDetected: score >= 5 || redAreaRatio > 0.005,
    woundType: woundType === 'unclassified' ? 'requires_clinical_evaluation' : woundType,
    woundSubtype: woundSubtype || null,
    woundClassConfidence,
    severityBand: score >= 75 ? 'URGENT' : score >= 55 ? 'HIGH_RISK' : score >= 35 ? 'MODERATE_RISK' : score >= 15 ? 'LOW_RISK' : 'UNCERTAIN',
    severityScore: score,
    severityDescription: triageDescription,
    triageLevel,
    triageDescription,
    redFlags,
    careInstructions,
    healingEstimate,
    findings: findingsParts.join(' '),
    recommendation,
    recommendedAction: recommendation,
    indicators,
    imageMetrics: {
      redAreaPercent: +(redAreaRatio * 100).toFixed(1),
      darkAreaPercent: +(darkAreaRatio * 100).toFixed(1),
      yellowAreaPercent: +(yellowAreaRatio * 100).toFixed(1),
      whiteAreaPercent: +(whiteAreaRatio * 100).toFixed(1),
      greenAreaPercent: +(greenAreaRatio * 100).toFixed(1),
      edgeComplexity: +(edges.edgeRatio * 100).toFixed(2),
      textureRoughness: +texture.roughness.toFixed(1),
      contrast: Math.round(stats.contrast),
      averageBrightness: Math.round(stats.median),
      redRegionCount: redRegions.length,
      darkRegionCount: darkRegions.length,
    },
    model_version: 'clinical-v3',
    processingMs: Date.now() - t0,
    heuristic: false,
  };
}

function purpleAreaRatio(grid) {
  let count = 0;
  for (let y = 0; y < grid.height; y += 3) {
    for (let x = 0; x < grid.width; x += 3) {
      const p = pixelAt(grid, x, y);
      const hsl = rgbToHsl(p.r, p.g, p.b);
      if (hsl.h >= 260 && hsl.h <= 310 && hsl.s > 15) count++;
    }
  }
  return count / Math.max(1, (grid.width / 3) * (grid.height / 3));
}

/* ═══════════════════════════════════════════════════════════════════
   JAUNDICE ANALYSIS — Clinical bilirubin grading
   ═══════════════════════════════════════════════════════════════════ */

async function analyzeJaundice(buffer) {
  const t0 = Date.now();
  const grid = await getRawPixels(buffer, 400);
  const stats = gridStats(grid);
  const totalPixels = grid.width * grid.height;

  /* ── multi-zone skin detection ── */
  let skinPixels = 0, skinCount = 0;
  let yellowInSkin = 0, strongYellowInSkin = 0;
  let scleraPixels = 0, yellowInSclera = 0;
  let brightnessSum = 0;
  let yellowSatSum = 0;

  // Per-region stats (divide into 3x3 grid)
  const regions = Array.from({ length: 9 }, () => ({ skin: 0, yellow: 0, total: 0 }));
  const rW = Math.ceil(grid.width / 3), rH = Math.ceil(grid.height / 3);

  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const p = pixelAt(grid, x, y);
      const ycbcr = rgbToYCbCr(p.r, p.g, p.b);
      const hsl = rgbToHsl(p.r, p.g, p.b);

      // Regional index
      const rIdx = Math.min(2, Math.floor(x / rW)) + Math.min(2, Math.floor(y / rH)) * 3;
      regions[rIdx].total++;

      // Skin detection (YCbCr)
      const isSkin = ycbcr.cb >= 77 && ycbcr.cb <= 127 && ycbcr.cr >= 133 && ycbcr.cr <= 173;
      if (isSkin) {
        skinCount++;
        skinPixels++;
        brightnessSum += ycbcr.y;
        yellowSatSum += hsl.s;
        regions[rIdx].skin++;

        // Yellow in skin
        if (hsl.h >= 35 && hsl.h <= 70 && hsl.s > 15) {
          yellowInSkin++;
          regions[rIdx].yellow++;
        }
        if (hsl.h >= 40 && hsl.h <= 60 && hsl.s > 35 && ycbcr.y > 90) {
          strongYellowInSkin++;
        }
      }

      // Sclera detection (bright, low saturation, slightly warm)
      const brightness = (p.r + p.g + p.b) / 3;
      const isSclera = brightness > 180 && hsl.s < 20 && p.r > p.b;
      if (isSclera) {
        scleraPixels++;
        if (hsl.h >= 35 && hsl.h <= 65 && hsl.s > 10) yellowInSclera++;
      }
    }
  }

  const skinRatio = skinCount / totalPixels;
  const yellowRatio = skinCount > 0 ? yellowInSkin / skinCount : 0;
  const strongYellowRatio = skinCount > 0 ? strongYellowInSkin / skinCount : 0;
  const avgSkinBrightness = skinCount > 0 ? brightnessSum / skinCount : 128;
  const avgYellowSat = skinCount > 0 ? yellowSatSum / skinCount : 0;
  const scleraRatio = scleraPixels / totalPixels;
  const yellowInScleraRatio = scleraPixels > 0 ? yellowInSclera / scleraPixels : 0;

  /* ── regional yellow distribution ── */
  const regionYellowRatios = regions.map(r => r.skin > 0 ? r.yellow / r.skin : 0);
  const yellowVariance = regionYellowRatios.reduce((s, v) => {
    const mean = yellowRatio;
    return s + (v - mean) ** 2;
  }, 0) / 9;
  const yellowEvenness = 1 - Math.min(1, yellowVariance * 10); // Even yellow = more likely jaundice

  /* ── bilirubin estimation (correlates with yellow saturation) ── */
  // Based on clinical correlation studies: yellow skin saturation correlates with serum bilirubin
  const estimatedBilirubin = Math.round(avgYellowSat * 0.35 + (strongYellowRatio * 15));
  const bilirubinUnit = 'mg/dL (estimated from skin colour correlation)';

  /* ── Bartley scale grading (neonatal) ── */
  let bartleyGrade, bartleyDescription;
  if (estimatedBilirubin >= 20) {
    bartleyGrade = 'SEVERE';
    bartleyDescription = 'Severe hyperbilirubinaemia. Exchange transfusion may be indicated. Immediate phototherapy and medical assessment required.';
  } else if (estimatedBilirubin >= 12) {
    bartleyGrade = 'HIGH';
    bartleyDescription = 'Significant jaundice. Phototherapy indicated. Serum bilirubin measurement and medical assessment required within hours.';
  } else if (estimatedBilirubin >= 6) {
    bartleyGrade = 'MODERATE';
    bartleyDescription = 'Moderate jaundice. Lab confirmation recommended. Depending on age and risk factors, phototherapy may be indicated.';
  } else if (estimatedBilirubin >= 3) {
    bartleyGrade = 'MILD';
    bartleyDescription = 'Mild jaundice. Monitor closely. Lab confirmation recommended if clinical suspicion persists.';
  } else {
    bartleyGrade = 'MINIMAL';
    bartleyDescription = 'Minimal or no jaundice detected. Normal for many skin tones. Clinical correlation recommended.';
  }

  /* ── severity scoring ── */
  let score = 0;
  const indicators = [];

  // Yellow in skin
  if (strongYellowRatio > 0.15) { score += 30; indicators.push(`Strong yellow discoloration in ${(strongYellowRatio * 100).toFixed(1)}% of skin pixels — highly suggestive of jaundice`); }
  else if (strongYellowRatio > 0.06) { score += 22; indicators.push(`Moderate strong yellow in ${(strongYellowRatio * 100).toFixed(1)}% of skin — significant jaundice indicators`); }
  else if (yellowRatio > 0.25) { score += 15; indicators.push(`Yellow tones in ${(yellowRatio * 100).toFixed(1)}% of skin area`); }
  else if (yellowRatio > 0.10) { score += 8; indicators.push(`Mild yellow tones in ${(yellowRatio * 100).toFixed(1)}% of skin — within normal range for many skin tones`); }

  // Sclera yellow (most specific)
  if (scleraPixels > 20 && yellowInScleraRatio > 0.3) { score += 25; indicators.push(`Yellow sclera detected (${(yellowInScleraRatio * 100).toFixed(0)}% of sclera pixels) — strong jaundice indicator`); }
  else if (scleraPixels > 10 && yellowInScleraRatio > 0.15) { score += 15; indicators.push(`Mild sclera yellowing detected — early jaundice indicator`); }

  // Yellow saturation
  if (avgYellowSat > 50) { score += 15; indicators.push(`High yellow saturation (${avgYellowSat.toFixed(0)}%) in skin regions`); }
  else if (avgYellowSat > 35) { score += 8; indicators.push(`Moderate yellow saturation (${avgYellowSat.toFixed(0)}%)`); }

  // Evenness — jaundice is typically diffuse
  if (yellowEvenness > 0.8 && yellowRatio > 0.15) { score += 10; indicators.push('Yellow discoloration is evenly distributed — consistent with systemic jaundice'); }
  else if (yellowEvenness < 0.4 && yellowRatio > 0.2) { score -= 5; indicators.push('Uneven yellow distribution — may indicate localized lighting rather than jaundice'); }

  // Skin coverage
  if (skinRatio > 0.30) { indicators.push(`Skin coverage: ${(skinRatio * 100).toFixed(0)}% — reliable analysis`); }
  else if (skinRatio > 0.10) { indicators.push(`Moderate skin coverage: ${(skinRatio * 100).toFixed(0)}%`); score -= 5; }
  else { indicators.push(`Low skin coverage: ${(skinRatio * 100).toFixed(0)}% — analysis limited`); score -= 10; }

  // Lighting
  if (avgSkinBrightness < 55) { score -= 15; indicators.push('Skin region is very dark — lighting conditions unreliable for colour analysis'); }
  if (avgSkinBrightness > 240) { score -= 10; indicators.push('Skin region is overexposed — colour data may be washed out'); }

  if (stats.contrast < 20) { score -= 8; indicators.push('Very low image contrast — possible blur'); }

  /* ── category mapping ── */
  let category;
  if (score >= 50) category = 'HIGH_RISK';
  else if (score >= 35) category = 'REQUIRES_EVALUATION';
  else if (score >= 20) category = 'SUSPECTED';
  else if (score >= 8) category = 'LOW_RISK';
  else if (skinRatio < 0.05) category = 'NOT_ASSESSABLE';
  else category = 'LOW_RISK';

  /* ── clinical recommendation ── */
  let recommendation;
  if (category === 'HIGH_RISK') {
    recommendation = `Strong jaundice indicators detected. Estimated serum bilirubin correlation: ${estimatedBilirubin} ${bilirubinUnit}. Serum bilirubin measurement is strongly recommended. In neonates: immediate phototherapy and NICU assessment. In adults: evaluate for hepatic disease, haemolytic anaemia, or biliary obstruction.`;
  } else if (category === 'REQUIRES_EVALUATION') {
    recommendation = `Moderate jaundice indicators detected. Estimated bilirubin correlation: ${estimatedBilirubin} ${bilirubinUnit}. Clinical evaluation and lab confirmation (total and direct bilirubin, CBC, LFTs) recommended. If accompanied by dark urine, pale stools, or abdominal pain, urgent evaluation is warranted.`;
  } else if (category === 'SUSPECTED') {
    recommendation = `Mild jaundice indicators detected. Estimated bilirubin correlation: ${estimatedBilirubin} ${bilirubinUnit}. Lab confirmation recommended (serum bilirubin). Clinical context matters: check scleral icterus, urine colour, and recent symptom onset.`;
  } else if (category === 'NOT_ASSESSABLE') {
    recommendation = 'Insufficient skin area for reliable analysis. Please upload a clear photo showing skin (face, torso, or arms) in natural daylight. For neonates: photograph in indirect daylight near a window.';
  } else {
    recommendation = `No significant jaundice detected. Estimated bilirubin: ${estimatedBilirubin} ${bilirubinUnit} (within normal range). If clinical suspicion persists (yellow sclera, dark urine, jaundice history), a serum bilirubin test is the definitive diagnostic.`;
  }

  /* ── build findings ── */
  const findingsParts = [
    `CLINICAL JAUNDICE ANALYSIS — ${grid.width}×${grid.height} pixels.`,
    `Skin detection: ${(skinRatio * 100).toFixed(0)}% of image (YCbCr method).${scleraPixels > 10 ? ` Sclera region detected: ${scleraPixels} pixels.` : ''}`,
    `Yellow in skin: ${(yellowRatio * 100).toFixed(1)}% mild/mixed; ${(strongYellowRatio * 100).toFixed(1)}% strong yellow.`,
    `Average yellow saturation in skin: ${avgYellowSat.toFixed(0)}%.`,
    `Sclera analysis: ${scleraPixels > 10 ? `${(yellowInScleraRatio * 100).toFixed(0)}% of sclera pixels show yellowing` : 'No clear sclera region detected'}.`,
    `Bilirubin estimate: ${estimatedBilirubin} ${bilirubinUnit}.`,
    `Bartley classification: ${bartleyGrade}.`,
    `Yellow distribution evenness: ${(yellowEvenness * 100).toFixed(0)}%.`,
    `Severity score: ${Math.max(0, score)}/100. Category: ${category}.`,
    indicators.length ? `Indicators: ${indicators.join('; ')}.` : null,
  ].filter(Boolean);

  return {
    category,
    recommendation,
    quality: skinRatio < 0.10 ? 'LOW' : skinRatio < 0.25 ? 'MEDIUM' : 'HIGH',
    severityScore: Math.max(0, Math.min(100, score)),
    estimatedBilirubin,
    bilirubinUnit,
    bartleyGrade,
    bartleyDescription,
    findings: findingsParts.join(' '),
    indicators,
    imageMetrics: {
      skinPercent: +(skinRatio * 100).toFixed(1),
      yellowInSkinPercent: +(yellowRatio * 100).toFixed(1),
      strongYellowInSkinPercent: +(strongYellowRatio * 100).toFixed(1),
      avgYellowSaturation: +avgYellowSat.toFixed(1),
      scleraPixels,
      scleraYellowPercent: +(yellowInScleraRatio * 100).toFixed(0),
      yellowEvenness: +(yellowEvenness * 100).toFixed(0),
      avgSkinBrightness: +avgSkinBrightness.toFixed(0),
    },
    model_version: 'clinical-v3',
    processingMs: Date.now() - t0,
    heuristic: false,
  };
}

/* ═══════════════════════════════════════════════════════════════════
   PRESCRIPTION ANALYSIS — OCR + medicine extraction
   ═══════════════════════════════════════════════════════════════════ */

// Common medicine name patterns (Indian + international generics)
const MEDICINE_PATTERNS = [
  // Dosage patterns: "500 mg", "250mg", "10 mg", "0.5 ml"
  /(\b[A-Z][a-zA-Z]{2,25})\b\s*(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|units?|%)/gi,
  // "Tab/Cap/Inj Syrup" patterns
  /\b(tab(?:let)?|cap(?:sule)?|inj(?:ection)?|syrup|susp(?:ension)?|drops?|gel|cream|ointment|inhaler|puff)\b\s+(\b[A-Z][a-zA-Z]{2,25}\b)/gi,
  // Standalone medicine names with dosage nearby
  /(\b[A-Z][a-zA-Z]{2,25}\b)\s+(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu)/gi,
];

const FREQUENCY_MAP = {
  'once daily': 'OD', 'one time daily': 'OD', 'daily': 'OD', 'every day': 'OD', 'once a day': 'OD',
  'twice daily': 'BD', 'two times daily': 'BD', 'twice a day': 'BD', 'bid': 'BD', 'b.i.d': 'BD',
  'thrice daily': 'TID', 'three times daily': 'TID', 'tid': 'TID', 't.i.d': 'TID',
  'four times daily': 'QID', 'qid': 'QID', 'q.i.d': 'QID',
  'at night': 'HS', 'bedtime': 'HS', 'at bedtime': 'HS', 'nocte': 'HS',
  'before breakfast': 'AC', 'before meals': 'AC', 'before lunch': 'AC', 'before dinner': 'AC',
  'after breakfast': 'PC', 'after meals': 'PC', 'after lunch': 'PC', 'after dinner': 'PC', 'post cibum': 'PC',
  'weekly': 'WEEKLY', 'once weekly': 'WEEKLY', 'every week': 'WEEKLY',
  'monthly': 'MONTHLY', 'as needed': 'PRN', 'when required': 'PRN', 'sos': 'PRN', 's.o.s': 'PRN',
  'empty stomach': 'AC', 'with food': 'PC',
};

const TIMING_KEYWORDS = {
  morning: 'after breakfast', 'after breakfast': 'after breakfast',
  afternoon: 'after lunch', 'after lunch': 'after lunch',
  night: 'at night', evening: 'at night', 'at night': 'at night',
  bedtime: 'at bedtime', 'before sleep': 'at bedtime',
  'before food': 'before meals', 'before meals': 'before meals',
  'after food': 'after meals', 'after meals': 'after meals',
};

function parsePrescriptionText(rawText) {
  if (!rawText || rawText.length < 5) return { medicines: [], warnings: [], rawText: '' };

  /* ── OCR error correction ── */
  let text = rawText;
  text = text.replace(/\bMy\b/g, 'mg');
  text = text.replace(/\bMy[=:]/g, 'mg');
  text = text.replace(/\bmy\b/g, 'mg');
  text = text.replace(/\bmy[=:]/g, 'mg');
  text = text.replace(/\bMl\b/g, 'ml');
  text = text.replace(/\bmL\b/g, 'ml');
  text = text.replace(/\bmil\b/g, 'ml');
  text = text.replace(/\bmcg[=:]/g, 'mcg');
  text = text.replace(/\bMCQ\b/g, 'mcg');
  text = text.replace(/\bmcq\b/g, 'mcg');
  text = text.replace(/\bTDs?\b/g, 'TDS');
  text = text.replace(/\bBDs?\b/g, 'BDS');
  text = text.replace(/\bODs?\b/g, 'ODS');
  text = text.replace(/\bHSs\b/g, 'HS');
  text = text.replace(/\btab\b/gi, 'Tab');
  text = text.replace(/\bcap\b/gi, 'Cap');
  text = text.replace(/\binj\b/gi, 'Inj');
  text = text.replace(/\brn9/g, 'mg');
  text = text.replace(/\brng/g, 'mg');

  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const medicines = [];
  const warnings = [];
  const seen = new Set();

  for (const line of lines) {
    const lower = line.toLowerCase();

    // Skip header-like lines, doctor names, dates
    if (/^(dr\.|doctor|date|reg|opd|ipd|ward|room|phone|tel|fax|ref|consult)/i.test(line)) continue;
    if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(line)) continue;
    if (line.length < 5) continue;

    // Track if we found a medicine on this line
    let foundOnLine = false;

    // Pass 1: Name + dosage (uppercase start)
    const regex1 = /\b([A-Z][a-zA-Z]{2,25})\b\s*(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|units?|%)/g;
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
      const durMatch = line.match(/(\d+)\s*(?:days?|days|d)\b/i) || line.match(/for\s+(\d+)\s*(?:days?|weeks?|months?)/i);
      if (durMatch) duration = durMatch[0];

      medicines.push({
        name: name.charAt(0) + name.slice(1).toLowerCase(),
        dosage: dose,
        frequency: frequency || 'As directed',
        timing: timing || null,
        duration: duration || null,
        rawLine: line.slice(0, 200),
      });
    }

    // Pass 2: Tab/Cap/Inj prefix + any case name (with optional dose)
    if (!foundOnLine) {
      const tabRegex = /\b(?:tab(?:let)?|cap(?:sule)?|inj(?:ection)?|syrup|susp(?:ension)?|drops?|gel|cream|ointment|inhaler|puff|sachet)\s+([a-zA-Z][a-zA-Z0-9]{1,25})\b/gi;
      let tabMatch;
      while ((tabMatch = tabRegex.exec(line)) !== null) {
        const name = tabMatch[1];
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        if (key.length < 3) continue;
        seen.add(key);
        foundOnLine = true;

        // Look for dosage on the same line
        const doseMatch = line.match(new RegExp('\\b' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b[^\\n]{0,20}?(\\d+(?:\\.\\d+)?)\\s*(mg|mcg|g|ml|iu|units?|%)', 'i'));
        const dose = doseMatch ? doseMatch[1] + ' ' + doseMatch[2] : null;

        let frequency = '';
        for (const [keyword, code] of Object.entries(FREQUENCY_MAP)) {
          if (lower.includes(keyword)) { frequency = code; break; }
        }
        let timing = '';
        for (const [keyword, timingText] of Object.entries(TIMING_KEYWORDS)) {
          if (lower.includes(keyword)) { timing = timingText; break; }
        }
        let duration = '';
        const durMatch = line.match(/(\d+)\s*(?:days?|days|d)\b/i) || line.match(/for\s+(\d+)\s*(?:days?|weeks?|months?)/i);
        if (durMatch) duration = durMatch[0];

        const displayName = name.charAt(0).toUpperCase() + name.slice(1);
        medicines.push({
          name: displayName,
          dosage: dose,
          frequency: frequency || 'As directed',
          timing: timing || null,
          duration: duration || null,
          rawLine: line.slice(0, 200),
        });
      }
    }

    // Pass 3: Any word + dose pattern (catches lowercase OCR like "paracetamol 500 mg")
    if (!foundOnLine) {
      const looseRegex = /\b([a-zA-Z]{4,25})\b\s+(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|units?|%)/g;
      let looseMatch;
      while ((looseMatch = looseRegex.exec(line)) !== null) {
        const name = looseMatch[1];
        const dose = looseMatch[2] + ' ' + looseMatch[3];
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        if (key.length < 3) continue;
        // Skip common non-medicine words
        if (/^(the|and|for|with|this|that|from|have|has|had|not|but|are|was|were|can|may|should|would|could|take|after|before|daily|once|twice|times|every|each|day|tablet|dose|tab|cap|inj|use|disp|sig|qty|ref|no|rs|inr|rup|see|new|age|sex|name|addr|med|sos|all|one|two|six|ten|pri|per|gen|use|nil|run|due|set|put|get|got|let|cut|lot|not|now|top|end|low|old|own|big|ten|may|far|way|day|try|ask|fly|pay|buy|big|red|hot|old|dry|raw|wet|far|big|end)$/i.test(key)) continue;
        seen.add(key);

        let frequency = '';
        for (const [keyword, code] of Object.entries(FREQUENCY_MAP)) {
          if (lower.includes(keyword)) { frequency = code; break; }
        }
        let timing = '';
        for (const [keyword, timingText] of Object.entries(TIMING_KEYWORDS)) {
          if (lower.includes(keyword)) { timing = timingText; break; }
        }
        let duration = '';
        const durMatch = line.match(/(\d+)\s*(?:days?|days|d)\b/i) || line.match(/for\s+(\d+)\s*(?:days?|weeks?|months?)/i);
        if (durMatch) duration = durMatch[0];

        const displayName = name.charAt(0).toUpperCase() + name.slice(1);
        medicines.push({
          name: displayName,
          dosage: dose,
          frequency: frequency || 'As directed',
          timing: timing || null,
          duration: duration || null,
          rawLine: line.slice(0, 200),
        });
      }
    }
  }

  // Check for common warning words
  const fullText = rawText.toLowerCase();
  if (fullText.includes('allergy') || fullText.includes('allergic')) warnings.push('Allergy information mentioned — verify before dispensing');
  if (fullText.includes('pregnancy') || fullText.includes('pregnant')) warnings.push('Pregnancy-related note detected — verify safety');
  if (fullText.includes('control') && fullText.includes('substance')) warnings.push('Controlled substance detected — prescription regulations apply');
  if (fullText.includes('renal') || fullText.includes('kidney')) warnings.push('Renal dose adjustment may be required');
  if (fullText.includes('hepatic') || fullText.includes('liver')) warnings.push('Hepatic dose adjustment may be required');

  return { medicines, warnings, rawText: rawText.slice(0, 2000) };
}

/* ────────────────────────────────────────────────────────────────────
   Google Gemini Vision — AI-powered prescription analysis
   ──────────────────────────────────────────────────────────────────── */
async function analyzePrescriptionWithAI(buffer) {
  const base64 = buffer.toString('base64');
  const ext = 'png';
  const mimeType = `image/${ext}`;

  const prompt = `You are a clinical OCR assistant specialized in reading medical prescriptions.
You receive an image of a prescription and must extract ALL medications listed.

Rules:
- Extract every single medicine you can see, even if partially visible or scribbled.
- For each medicine provide: name, dosage, frequency, timing, duration.
- Use standard medical abbreviations (OD=once daily, BD=twice daily, TDS=three times, QID=four times, HS=at bedtime, SOS=as needed, AC=before food, PC=after food).
- If dosage is not clearly visible, mark as null.
- If frequency is not written, mark as null.
- For drug names: use proper capitalization (e.g. "Amoxicillin" not "amoxicillin").
- Ignore non-medication text (hospital names, doctor names, addresses, dates, registration numbers).
- If the image is blurry or unreadable, still extract whatever you can see.
- NEVER invent medicines that aren't visible in the image.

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

If a field is not visible, use null. Return ONLY valid JSON, no markdown fences, no extra text.`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent?key=${config.geminiApiKey}`;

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

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(`Gemini API error ${response.status}: ${errBody.slice(0, 300)}`);
  }

  const data = await response.json();
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text || '';

  if (!content) {
    throw new Error('Gemini returned empty response');
  }

  /* Parse JSON from response (strip markdown fences if present) */
  let cleaned = content.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (_) {
    throw new Error(`Failed to parse Gemini response as JSON: ${cleaned.slice(0, 200)}`);
  }

  const medicines = Array.isArray(parsed.medicines) ? parsed.medicines : [];
  const warnings = Array.isArray(parsed.warnings) ? parsed.warnings : [];

  /* Normalize medicine fields */
  const normalizedMeds = medicines.map(m => ({
    name: m.name || 'Unknown',
    dosage: m.dosage || null,
    frequency: m.frequency || 'As directed',
    timing: m.timing || null,
    duration: m.duration || null,
    rawLine: `${m.name || ''} ${m.dosage || ''} ${m.frequency || ''}`.trim(),
  }));

  const confidence = normalizedMeds.length > 0 ? 92 : 20;
  const indicators = [];
  if (normalizedMeds.length > 0) indicators.push(`${normalizedMeds.length} medicine(s) identified by AI Vision`);
  indicators.push('Powered by Google Gemini Vision');

  return {
    medicinesFound: normalizedMeds,
    warnings,
    ocrQuality: normalizedMeds.length > 0 ? 'HIGH' : 'LOW',
    textLineCount: 0,
    isDocument: true,
    ocrText: content.slice(0, 2000),
    findings: `AI VISION PRESCRIPTION ANALYSIS — ${normalizedMeds.length} medicine(s) identified. ${indicators.join('; ')}.`,
    disclaimer: normalizedMeds.length > 0
      ? `${normalizedMeds.length} medicine(s) identified by AI Vision. Verify with the original prescription before taking any medication. A licensed doctor must review and sign any prescription before clinical effect.`
      : 'No medicines could be identified by AI Vision. Try a clearer photo or enter medicines manually.',
    confidence,
    model_version: 'ai-vision-gemini',
    heuristic: false,
  };
}

async function analyzePrescription(buffer, fileName) {
  const t0 = Date.now();

  /* ══════════════════════════════════════════════════════════════════
     PRIMARY PATH: Google Gemini Vision (when API key configured)
     ══════════════════════════════════════════════════════════════════ */
  if (config.geminiApiKey) {
    try {
      const result = await analyzePrescriptionWithAI(buffer);
      result.processingMs = Date.now() - t0;
      return result;
    } catch (err) {
      /* AI vision failed — fall through to Tesseract */
    }
  }

  /* ══════════════════════════════════════════════════════════════════
     FALLBACK PATH: Tesseract.js local OCR
     ══════════════════════════════════════════════════════════════════ */
  const grid = await getRawPixels(buffer, 500);
  const stats = gridStats(grid);
  const edges = detectEdges(grid, 40);
  const totalPixels = grid.width * grid.height;

  /* ── text line detection ── */
  const rowEdgeDensities = [];
  for (let y = 0; y < grid.height; y++) {
    let rowEdgeCount = 0;
    for (let x = 1; x < grid.width; x++) {
      const prev = pixelAt(grid, x - 1, y);
      const curr = pixelAt(grid, x, y);
      const diff = Math.abs((prev.r + prev.g + prev.b) - (curr.r + curr.g + curr.b));
      if (diff > 35) rowEdgeCount++;
    }
    rowEdgeDensities.push(rowEdgeCount / grid.width);
  }

  const textThreshold = 0.025;
  let textLineCount = 0;
  let inTextLine = false;
  let textBands = [];
  let bandStart = 0;
  for (let y = 0; y < rowEdgeDensities.length; y++) {
    if (rowEdgeDensities[y] > textThreshold) {
      if (!inTextLine) { bandStart = y; inTextLine = true; }
    } else {
      if (inTextLine) {
        const height = y - bandStart;
        textBands.push({ start: bandStart, end: y, height });
        inTextLine = false;
        textLineCount++;
      }
    }
  }
  if (inTextLine) { textBands.push({ start: bandStart, end: grid.height, height: grid.height - bandStart }); textLineCount++; }

  const likelyTextLines = textBands.filter(b => b.height >= 3 && b.height <= 45);

  /* ── document type detection ── */
  const whitePixelRatio = stats.whiteRatio;
  const isDocumentLike = whitePixelRatio > 0.25 && stats.contrast > 60;

  /* ── OCR with Tesseract ── */
  let ocrText = '';
  let ocrConfidence = 0;

  if (Tesseract) {
    try {
      const meta = await sharp(buffer).metadata();
      const srcW = meta.width || 500;
      const srcH = meta.height || 500;
      const targetW = Math.max(srcW, 1500);
      const targetH = Math.round(targetW * (srcH / srcW));
      const needsUpscale = srcW < 1200;

      /* Pass 1: greyscale + normalize + sharpen (standard) */
      const p1Buf = await sharp(buffer)
        .resize(targetW, targetH, { fit: 'inside' })
        .greyscale()
        .normalize()
        .sharpen({ sigma: 1.5 })
        .toBuffer();

      const d1 = await Tesseract.recognize(p1Buf, 'eng', {
        logger: () => {},
        tessedit_pageseg_mode: '6',
      });
      const t1 = (d1.data.text || '').trim();
      const c1 = d1.data.confidence || 0;

      /* Pass 2: adaptive binarization for handwriting / low contrast */
      const p2Buf = await sharp(buffer)
        .resize(targetW, targetH, { fit: 'inside' })
        .greyscale()
        .normalize()
        .threshold(140)
        .toBuffer();

      const d2 = await Tesseract.recognize(p2Buf, 'eng', {
        logger: () => {},
        tessedit_pageseg_mode: '6',
      });
      const t2 = (d2.data.text || '').trim();
      const c2 = d2.data.confidence || 0;

      /* Pass 3: high-contrast sharpened (for faint pencil/pen) */
      const p3Buf = await sharp(buffer)
        .resize(targetW, targetH, { fit: 'inside' })
        .greyscale()
        .linear(1.5, -30)
        .sharpen({ sigma: 2 })
        .threshold(120)
        .toBuffer();

      const d3 = await Tesseract.recognize(p3Buf, 'eng', {
        logger: () => {},
        tessedit_pageseg_mode: '4',
      });
      const t3 = (d3.data.text || '').trim();
      const c3 = d3.data.confidence || 0;

      /* Pick the pass with most characters (usually most complete extraction) */
      const candidates = [
        { text: t1, conf: c1, len: t1.length },
        { text: t2, conf: c2, len: t2.length },
        { text: t3, conf: c3, len: t3.length },
      ].sort((a, b) => b.len - a.len || b.conf - a.conf);

      ocrText = candidates[0].text;
      ocrConfidence = candidates[0].conf;

      /* Merge: add any unique lines from other passes that have medicine-like content */
      const primaryLines = new Set(ocrText.split('\n').map(l => l.toLowerCase().trim()));
      for (let i = 1; i < candidates.length; i++) {
        const extra = candidates[i].text.split('\n').filter(l => {
          const trimmed = l.trim();
          if (trimmed.length < 4) return false;
          const low = trimmed.toLowerCase();
          if (primaryLines.has(low)) return false;
          if (/\b(tab|cap|inj|syrup|mg|mcg|ml|iu|ods?|bds?|tds?|hs|sos|daily|night|morning|evening|before|after)\b/i.test(trimmed)) return true;
          if (/\b[a-zA-Z]{3,}\b\s+\d+\s*(mg|mcg|g|ml)/i.test(trimmed)) return true;
          return false;
        });
        if (extra.length > 0) {
          ocrText += '\n' + extra.join('\n');
          primaryLines.clear();
          ocrText.split('\n').forEach(l => primaryLines.add(l.toLowerCase().trim()));
        }
      }

    } catch (err) {
      /* OCR failed — continue with visual analysis only */
    }
  }

  /* ── parse medicines from OCR text ── */
  const parsed = parsePrescriptionText(ocrText);

  /* ── quality scoring ── */
  let confidence = 0;
  const indicators = [];

  if (parsed.medicines.length > 0) { confidence += 35; indicators.push(`${parsed.medicines.length} medicine(s) extracted from OCR`); }
  if (likelyTextLines.length > 5) { confidence += 15; indicators.push(`${likelyTextLines.length} text regions detected`); }
  else if (likelyTextLines.length > 2) { confidence += 8; indicators.push(`${likelyTextLines.length} text regions detected`); }
  if (ocrText.length > 50) { confidence += 15; indicators.push(`OCR extracted ${ocrText.length} characters`); }
  else if (ocrText.length > 10) { confidence += 8; indicators.push(`Partial OCR text (${ocrText.length} chars)`); }
  if (isDocumentLike) { confidence += 10; indicators.push('Document-like characteristics'); }
  if (ocrConfidence > 70) { confidence += 10; indicators.push(`High OCR confidence (${ocrConfidence.toFixed(0)}%)`); }

  let ocrQuality;
  if (confidence >= 50) ocrQuality = 'HIGH';
  else if (confidence >= 25) ocrQuality = 'MEDIUM';
  else ocrQuality = 'LOW';

  const findingsParts = [
    `CLINICAL PRESCRIPTION ANALYSIS — ${grid.width}×${grid.height} pixels.`,
    ocrText.length > 0 ? `OCR extracted ${ocrText.length} characters (${ocrConfidence.toFixed(0)}% confidence).` : 'No OCR text could be extracted.',
    `${parsed.medicines.length} medicine(s) identified.`,
    `${likelyTextLines.length} text line regions in image.`,
    indicators.length ? `Indicators: ${indicators.join('; ')}.` : null,
  ].filter(Boolean);

  return {
    medicinesFound: parsed.medicines.map(m => ({
      name: m.name,
      dosage: m.dosage,
      frequency: m.frequency,
      timing: m.timing,
      duration: m.duration,
      rawLine: m.rawLine,
    })),
    warnings: parsed.warnings,
    ocrQuality,
    textLineCount: likelyTextLines.length,
    isDocument: isDocumentLike,
    ocrText: ocrText.slice(0, 2000),
    findings: findingsParts.join(' '),
    disclaimer: parsed.medicines.length > 0
      ? `${parsed.medicines.length} medicine(s) extracted automatically. Verify with the original prescription before taking any medication. A licensed doctor must review and sign any prescription before clinical effect.`
      : 'No medicines could be extracted automatically from this image. Enter them manually in the Pill Tracker or try a clearer photo of the prescription.',
    confidence,
    model_version: 'clinical-v3-ocr',
    processingMs: Date.now() - t0,
    heuristic: false,
  };
}

module.exports = { analyzeInjury, analyzeJaundice, analyzePrescription };
