'use strict';

/*
 * Braintrust adapter (staging).
 *
 * Official shape, checked Dec 22, 2026: a Braintrust scorer
 * receives { input, output, expected, metadata } and returns a
 * number from 0 to 1, or an object with score and optional name
 * and metadata. Scorers go in the scores array of an Eval call.
 * A pass threshold can be set in scorer metadata as
 * __pass_threshold. Sources are cited in build-report.md.
 *
 * No Braintrust SDK dependency. The scorer is a plain async
 * function for your own Eval call. Nothing here was run against
 * Braintrust.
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

// Score object for one mapped Tribunl score. The threshold sits
// between 0 and 1 so only a final signed complete passes, under
// either a greater-than or greater-or-equal threshold reading.
function toBraintrustScore(mapped) {
  return {
    name: SCORE_NAME,
    score: mapped.score,
    metadata: {
      ...mapped.metadata,
      tribunlReasonText: mapped.reason,
      __pass_threshold: 0.5,
    },
  };
}

// Scorer function for the scores array of a Braintrust Eval.
// Brief defaults to input.brief, input.question, or input.input.
// Deliverable defaults to output.output, output.answer,
// output.text, or a string output. expected is the reference
// output and is never treated as the brief or rubric. Override
// with briefFrom and deliverableFrom options.
function createBraintrustScorer(options = {}) {
  const client = resolveClient(options);
  return async function tribunlComplete({ input, output } = {}) {
    const brief = extractBrief(input, options);
    const deliverable = extractDeliverable(output, options);
    const mapped = await scoreOutput(client, evalInputFrom(options, brief, deliverable), {
      nowMs: options.nowMs,
      sleepFn: options.sleepFn,
    });
    return toBraintrustScore(mapped);
  };
}

module.exports = {
  createBraintrustScorer,
  mapVerdictToScore,
  toBraintrustScore,
};
