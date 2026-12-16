const { detectRedFlags } = require('./redFlags');

const SEVERITY_RANK = { mild: 1, moderate: 2, severe: 3 };

const ADVICE = {
  SELF_CARE:
    'Your symptoms look mild. Rest, stay hydrated and monitor at home. Use over-the-counter remedies only as directed, and consult a clinician if things worsen or persist beyond a few days.',
  ROUTINE_CLINIC:
    'Book an appointment with a doctor within the next few days for a proper assessment.',
  URGENT:
    'Based on what you described, you should be seen urgently. Go to the nearest urgent-care centre or emergency department today, or call your local medical helpline.',
};

const LEVEL_ADVICE_NOTE = {
  URGENT: 'Warning signs detected require prompt in-person evaluation by a clinician.',
};

function evaluateTriage(input) {
  const text = [input.symptoms, input.additionalNotes]
    .filter(Boolean)
    .join('. ');

  const flags = detectRedFlags(text);

  if (flags.length > 0) {
    const flagLabels = flags.map((flag) => flag.label).join('; ');
    return {
      engine: 'rules-v1',
      level: 'URGENT',
      riskCategory: 'URGENT',
      matchedRedFlags: flags.map((flag) => flag.id),
      rationale: `One or more emergency warning signs were detected: ${flagLabels}.`,
      advice: `${ADVICE.URGENT} ${LEVEL_ADVICE_NOTE.URGENT} Detected signs: ${flagLabels}. This tool applies deterministic safety rules; it does not diagnose.`,
      score: null,
    };
  }

  const severity = SEVERITY_RANK[String(input.severity || '').toLowerCase()] || 1;
  const durationDays = Math.max(0, Math.min(3650, Number(input.durationDays) || 0));
  const ageYears = Number(input.ageYears ?? input.age);
  const age = Number.isFinite(ageYears) ? ageYears : 30;

  let score = severity * 2;
  if (durationDays >= 14) score += 2;
  else if (durationDays >= 7) score += 1;
  if (age >= 70 || age <= 2) score += 1;

  let level = 'SELF_CARE';
  if (score >= 5) level = 'ROUTINE_CLINIC';
  if (severity === 3 && durationDays >= 3 && level === 'SELF_CARE') level = 'ROUTINE_CLINIC';
  if (score >= 7) level = 'URGENT';

  const riskCategory =
    level === 'SELF_CARE' ? 'LOW' : level === 'ROUTINE_CLINIC' ? 'MODERATE' : 'HIGH';

  return {
    engine: 'rules-v1',
    level,
    riskCategory,
    matchedRedFlags: [],
    rationale: `No emergency warning signs detected. Deterministic score ${score} from reported severity (${input.severity || 'unspecified'}), duration (${durationDays} day(s)) and age band.`,
    advice: ADVICE[level],
    score,
  };
}

module.exports = { evaluateTriage };
