const { getDb } = require('../config/database');
const { evaluateTriage } = require('../rules/triageRules');

async function runTriage(input, actor, patientProfileId) {
  const result = evaluateTriage(input);

  const row = await getDb().triageResult.create({
    data: {
      userId: actor.id,
      ...(patientProfileId ? { patientId: patientProfileId } : {}),
      symptomsText: String(input.symptoms || '').slice(0, 4000),
      ageYears: input.ageYears ?? input.age ?? null,
      durationDays: Number.isFinite(Number(input.durationDays)) ? Number(input.durationDays) : null,
      severityInput: (input.severity || '').toUpperCase() || null,
      level: result.level,
      riskCategory: result.riskCategory,
      matchedRedFlags: result.matchedRedFlags,
      advice: result.advice,
      engine: result.engine,
    },
  });

  return { id: row.id, ...result };
}

module.exports = { runTriage };
