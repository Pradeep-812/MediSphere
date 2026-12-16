const RED_FLAG_PATTERNS = [
  {
    id: 'chest_pain_pressure',
    label: 'Chest pain or pressure',
    patterns: [
      /chest\s+(pain|pressure|tightness|heaviness)/i,
      /pain\s+(radiating|spreading)\s+to\s+(the\s+)?(left\s+)?(arm|jaw|neck|shoulder)/i,
      /crushing\s+(chest\s+)?pain/i,
    ],
  },
  {
    id: 'breathing_difficulty',
    label: 'Difficulty breathing',
    patterns: [
      /(can'?t|cannot|unable to|difficulty|trouble|struggling to)\s+breath/i,
      /short(ness)?\s+of\s+breath/i,
      /\bgasping\b|\bchoking\b/i,
      /turning\s+(blue|bluish)/i,
    ],
  },
  {
    id: 'unconscious_faint',
    label: 'Unconsciousness or fainting',
    patterns: [
      /unconscious|passed\s+out|fainted(black(ed)?\s+out)?|not\s+responding|collapsed|unresponsive/i,
    ],
  },
  {
    id: 'severe_bleeding',
    label: 'Severe bleeding',
    patterns: [
      /(severe|heavy|uncontrolled)\s+bleeding/i,
      /bleed(ing)?\s+(heavily|a\s+lot|non[- ]?stop|won'?t\s+stop)/i,
      /blood\s+squirting|vomit(ing)?\s+blood|blood\s+in\s+(stool|urine|vomit)/i,
    ],
  },
  {
    id: 'stroke_signs',
    label: 'Possible stroke signs',
    patterns: [
      /face\s+(droop|drooping|dropped|numb)/i,
      /slurred\s+(speech|words)/i,
      /(sudden|one[- ]sided)\s+(weakness|numbness)/i,
      /(arm|leg|hand)\s+(weakness|numbness).{0,20}(one side|sudden)/i,
      /can'?t\s+speak|lost\s+speech|confusion.{0,30}sudden/i,
    ],
  },
  {
    id: 'seizure',
    label: 'Seizure activity',
    patterns: [/\bseizure(s)?\b|\bconvulsion(s)?\b|\bfitting\b|\bfit\b.*shake/i],
  },
  {
    id: 'suicidal_ideation',
    label: 'Self-harm risk',
    patterns: [
      /kill\s+myself|end\s+my\s+life|suicid(e|al)|self[- ]?harm|hurt(ing)?\s+myself|want\s+to\s+die/i,
    ],
  },
  {
    id: 'severe_allergic_reaction',
    label: 'Severe allergic reaction',
    patterns: [
      /anaphyla(xis|ctic)/i,
      /throat\s+(closing|swelling|swollen)|tongue\s+swelling|swelling\s+of\s+the\s+(throat|tongue)/i,
      /hives.{0,40}(breath|swell)/i,
    ],
  },
  {
    id: 'fever_stiff_neck',
    label: 'Fever with stiff neck or rash',
    patterns: [/stiff\s+neck/i, /fever.{0,60}(rash|purple\s+spots)/i],
  },
  {
    id: 'infant_high_fever',
    label: 'High fever in a young infant',
    patterns: [
      /(baby|infant|newborn|\d{1,2}\s*(day|week|month)s?[\s-]*old)[^.]{0,80}\bfever/i,
      /\bfever[^.]{0,80}(baby|infant|newborn)/i,
    ],
  },
  {
    id: 'severe_abdominal_pain',
    label: 'Severe abdominal pain',
    patterns: [
      /(worst|severe|excruciating|intense)\s+(abdominal|stomach|belly)\s+pain/i,
      /(abdominal|stomach|belly)\s+pain[^.]{0,60}(vomit|rigid|bloody)/i,
    ],
  },
  {
    id: 'poisoning_overdose',
    label: 'Suspected poisoning or overdose',
    patterns: [
      /\boverdose[sd]?\b|took\s+(too\s+many|extra)\s+(pills|tablets)/i,
      /swallowed\s+(bleach|acid|poison|pills)|drink(ing)?\s+(bleach|chemical)/i,
      /\bpoison(ed|ing)\b/i,
    ],
  },
];

function detectRedFlags(text) {
  const haystack = String(text || '');
  const matches = [];
  for (const flag of RED_FLAG_PATTERNS) {
    if (flag.patterns.some((pattern) => pattern.test(haystack))) {
      matches.push({ id: flag.id, label: flag.label });
    }
  }
  return matches;
}

module.exports = { RED_FLAG_PATTERNS, detectRedFlags };
