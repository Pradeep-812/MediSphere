const aiService = require('../services/ai.service');
const { detectRedFlags } = require('../rules/redFlags');

const SAFE_FALLBACK_REPLY =
  'The AI health-assistant service is not connected right now, so I will not guess at an answer. ' +
  'Use the Triage Check for a deterministic safety-first assessment of your symptoms, or book an appointment with a doctor.';

async function handleAssistantQuestion({ question }) {
  const flags = detectRedFlags(question);
  if (flags.length > 0) {
    const labels = flags.map((flag) => flag.label).join('; ');
    return {
      escalated: true,
      level: 'URGENT',
      source: 'rule-engine',
      reply:
        `Your message mentions possible emergency warning signs (${labels}). ` +
        'Do not wait for an AI assistant - contact your local emergency number or go to the nearest emergency department immediately.',
    };
  }

  try {
    const answer = await aiService.ask({ question });
    const reply = answer.reply || answer.answer || answer.text || '';
    if (!reply) throw new Error('Empty reply from AI service');
    return { escalated: false, source: 'ai-service', reply };
  } catch (err) {
    if (err.status !== 503 && err.status !== 502) throw err;
    return { escalated: false, source: 'fallback', reply: SAFE_FALLBACK_REPLY };
  }
}

module.exports = { handleAssistantQuestion };
