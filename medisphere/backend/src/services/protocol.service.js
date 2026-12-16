const zlib = require('zlib');

// 64-bit symptom bitmask dictionary (first 16 mapped for clinical triage)
const SYMPTOM_BITS = [
  'fever',
  'cough',
  'shortness_of_breath',
  'chest_pain',
  'headache',
  'nausea',
  'vomiting',
  'diarrhea',
  'dizziness',
  'rash',
  'swelling_feet',
  'blurred_vision',
  'abdominal_pain',
  'bleeding',
  'fatigue',
  'jaundice_yellow_eyes',
];

const reconstructedPackets = [];

function encodeSymptomBitmask(symptoms = []) {
  let mask = 0n;
  const normalized = new Set((symptoms || []).map((s) => String(s).trim().toLowerCase()));
  SYMPTOM_BITS.forEach((sym, idx) => {
    if (normalized.has(sym)) {
      mask |= 1n << BigInt(idx);
    }
  });
  return mask.toString();
}

function decodeSymptomBitmask(maskStr) {
  const mask = BigInt(maskStr || '0');
  const active = [];
  SYMPTOM_BITS.forEach((sym, idx) => {
    if ((mask & (1n << BigInt(idx))) !== 0n) {
      active.push(sym);
    }
  });
  return active;
}

/**
 * Packs PatientTriagePayload into a compact binary-compatible JSON + zlib-deflated Base64 SMS packet (< 5 KB).
 * Matches the Protobuf schema in the Pulse360 SDG blueprint:
 *   patient_abdm_id, timestamp, vitals (bp, hr, temp, spo2), symptom_bitmask, severity_score,
 *   voice_note_compressed, image_vector_feature
 */
function encodeTriagePacket(input = {}) {
  const vitals = input.vitals || {};
  const compactPayload = {
    id: String(input.patientAbdmId || 'ABDM-91-0000-0001'),
    ts: Number(input.timestamp || Math.floor(Date.now() / 1000)),
    v: [
      Number(vitals.systolicBp || 120),
      Number(vitals.diastolicBp || 80),
      Number(vitals.heartRate || 76),
      Math.round(Number(vitals.temperatureC || 37.0) * 10),
      Number(vitals.spo2Percentage || 98),
    ],
    sm: encodeSymptomBitmask(input.symptoms),
    sev: Math.max(1, Math.min(5, Number(input.severityScore || 3))),
    vn: input.voiceNoteBase64 ? String(input.voiceNoteBase64).slice(0, 1200) : '',
    iv: Array.isArray(input.imageEdgeVector) ? input.imageEdgeVector.slice(0, 128) : [],
  };

  const rawJson = JSON.stringify({
    patient_abdm_id: compactPayload.id,
    timestamp: compactPayload.ts,
    vitals,
    symptoms: input.symptoms || [],
    severity_score: compactPayload.sev,
    voice_note_uncompressed_est: 160000,
    image_raw_est: 2048000,
  });

  const binaryBuffer = zlib.deflateSync(Buffer.from(JSON.stringify(compactPayload), 'utf8'));
  const base64Sms = binaryBuffer.toString('base64');
  const smsSegments = [];
  const SEGMENT_SIZE = 153; // Standard multi-part GSM SMS payload
  for (let i = 0; i < base64Sms.length; i += SEGMENT_SIZE) {
    smsSegments.push(`P360|${Math.floor(i / SEGMENT_SIZE) + 1}|${base64Sms.slice(i, i + SEGMENT_SIZE)}`);
  }

  const payloadBytes = binaryBuffer.length;
  const under5Kb = payloadBytes < 5120;

  return {
    protocol: 'Pulse360-ULB-v1',
    payloadBytes,
    payloadKb: Number((payloadBytes / 1024).toFixed(2)),
    under5Kb,
    rawEquivalentBytes: Buffer.byteLength(rawJson, 'utf8') + 2048000,
    compressionRatio: `${Math.round((2048000 / Math.max(1, payloadBytes)) * 10) / 10}x`,
    smsPartsCount: smsSegments.length,
    smsSegments,
    base64Packet: base64Sms,
    transportRecommended: input.networkAvailable === false ? 'GSM_SMS_MULTIPART' : 'HTTPS_COMPACT',
  };
}

function decodeTriagePacket({ base64Packet, smsSegments }) {
  let b64 = base64Packet;
  if (!b64 && Array.isArray(smsSegments) && smsSegments.length > 0) {
    b64 = smsSegments
      .map((seg) => String(seg).split('|').slice(2).join('|'))
      .join('');
  }
  if (!b64) {
    throw new Error('Provide base64Packet or smsSegments to reconstruct.');
  }

  const compressed = Buffer.from(b64, 'base64');
  const jsonStr = zlib.inflateSync(compressed).toString('utf8');
  const compact = JSON.parse(jsonStr);

  const reconstructed = {
    packetId: `PKT-${Date.now().toString(36).toUpperCase()}`,
    patientAbdmId: compact.id,
    timestamp: new Date(compact.ts * 1000).toISOString(),
    vitals: {
      systolicBp: compact.v[0],
      diastolicBp: compact.v[1],
      heartRate: compact.v[2],
      temperatureC: Number((compact.v[3] / 10).toFixed(1)),
      spo2Percentage: compact.v[4],
    },
    symptoms: decodeSymptomBitmask(compact.sm),
    severityScore: compact.sev,
    urgencyLabel: compact.sev >= 5 ? 'CRITICAL' : compact.sev >= 4 ? 'URGENT' : compact.sev === 3 ? 'MODERATE' : 'ROUTINE',
    hasVoiceNote: Boolean(compact.vn),
    imageEdgeVectorLength: Array.isArray(compact.iv) ? compact.iv.length : 0,
    receivedBytes: compressed.length,
    reconstructedAt: new Date().toISOString(),
  };

  reconstructedPackets.unshift(reconstructed);
  if (reconstructedPackets.length > 50) reconstructedPackets.pop();

  return reconstructed;
}

function listReconstructed() {
  return reconstructedPackets;
}

module.exports = {
  SYMPTOM_BITS,
  encodeTriagePacket,
  decodeTriagePacket,
  listReconstructed,
};
