'use strict';

/*
 * Arize Phoenix adapter (staging).
 *
 * Official shape, checked Dec 22, 2026: a Phoenix evaluator
 * returns a score, a label, and an explanation. The SDK
 * createEvaluator helper also accepts a metadata key. The
 * Phoenix UI code evaluator is stricter: its evaluate function
 * returns an object with only label, score, and explanation,
 * and any other key is an error. Evaluator names use lowercase
 * letters, digits, hyphen, and underscore, so tribunl_complete
 * fits. Sources are cited in build-report.md.
 *
 * No Arize or Phoenix SDK dependency. Wrap the evaluator below
 * with your own createEvaluator call, or paste the code
 * evaluator result shape into the Phoenix UI. Note the UI code
 * evaluator sandbox may not allow network calls to Tribunl in
 * your setup: that was not verified, and the SDK route is the
 * safer default. Nothing here was run against Arize or Phoenix.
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

function labelFor(mapped) {
  if (mapped.pass) return 'complete';
  if (mapped.verdict === 'reject') return 'reject';
  return mapped.state || 'held';
}

// Full annotation shape for the Phoenix SDK route: score, label,
// explanation, plus receipt metadata.
function toArizeAnnotation(mapped) {
  return {
    name: SCORE_NAME,
    score: mapped.score,
    label: labelFor(mapped),
    explanation: mapped.reason,
    metadata: mapped.metadata,
  };
}

// Strict shape for a Phoenix UI code evaluator: only label,
// score, and explanation. Receipt detail rides in the
// explanation text because extra keys are an error there.
function toArizeCodeEvaluatorResult(mapped) {
  return {
    label: labelFor(mapped),
    score: mapped.score,
    explanation: mapped.reason,
  };
}

// Evaluator function taking one object, matching the Phoenix
// TypeScript convention. Brief defaults to input.brief,
// input.question, or input.input. Deliverable defaults to
// output.output, output.answer, output.text, or a string
// output. Override with briefFrom and deliverableFrom options.
function createArizeEvaluator(options = {}) {
  const client = resolveClient(options);
  return async function tribunlComplete({ input, output } = {}) {
    const brief = extractBrief(input, options);
    const deliverable = extractDeliverable(output, options);
    const mapped = await scoreOutput(client, evalInputFrom(options, brief, deliverable), {
      nowMs: options.nowMs,
      sleepFn: options.sleepFn,
    });
    return options.codeEvaluatorShape
      ? toArizeCodeEvaluatorResult(mapped)
      : toArizeAnnotation(mapped);
  };
}

module.exports = {
  createArizeEvaluator,
  mapVerdictToScore,
  toArizeAnnotation,
  toArizeCodeEvaluatorResult,
};
