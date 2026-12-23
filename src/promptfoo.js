'use strict';

/*
 * promptfoo adapter (staging). Included because it fits the
 * shared core with no extra machinery.
 *
 * Official shape, checked Dec 22, 2026: a promptfoo JavaScript
 * assertion is a function (output, context) returning a boolean,
 * a number, or a grading result { pass, score, reason,
 * namedScores }. Assertion config arrives as context.config and
 * test variables as context.vars. Sources are cited in
 * build-report.md.
 *
 * No promptfoo dependency. Point a javascript assertion at a
 * small file that exports createPromptfooAssertion(...), or use
 * the default export below with environment config. Nothing
 * here was run against promptfoo.
 */

const {
  SCORE_NAME,
  evalInputFrom,
  extractBrief,
  extractDeliverable,
  mapVerdictToScore,
  resolveClient,
  scoreOutput,
} = require('./core');

// Grading result for one mapped Tribunl score. Receipt detail
// rides in the reason text and the named score.
function toPromptfooResult(mapped) {
  return {
    pass: mapped.pass,
    score: mapped.score,
    reason: mapped.reason,
    namedScores: { [SCORE_NAME]: mapped.score },
  };
}

// Assertion factory. Brief comes from options.brief, then
// context.config.brief, then context.vars.brief or
// context.vars.question. Eval-owner choices such as finality
// come from options or assertion config, never from the model
// output under test.
function createPromptfooAssertion(options = {}) {
  const client = resolveClient(options);
  return async function tribunlAssertion(output, context = {}) {
    const config = context.config || {};
    const merged = { ...config, ...options };
    const brief =
      extractBrief(context.vars || {}, merged) ||
      extractBrief(config, merged) ||
      extractBrief(context.prompt || '', merged);
    const deliverable = extractDeliverable(output, merged);
    const mapped = await scoreOutput(client, evalInputFrom(merged, brief, deliverable), {
      nowMs: merged.nowMs,
      sleepFn: merged.sleepFn,
    });
    return toPromptfooResult(mapped);
  };
}

// Default assertion for file:// use with environment config:
// TRIBUNL_API_KEY must be set by the eval owner.
module.exports = createPromptfooAssertion();
module.exports.createPromptfooAssertion = createPromptfooAssertion;
module.exports.toPromptfooResult = toPromptfooResult;
module.exports.mapVerdictToScore = mapVerdictToScore;
