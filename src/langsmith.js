'use strict';

/*
 * LangSmith adapter (staging).
 *
 * Official shape, checked Dec 22, 2026: LangSmith feedback is a
 * key, a numeric score, an optional categorical value, and an
 * optional comment. SDK evaluators return that feedback shape,
 * and UI code evaluators return a dictionary of feedback key to
 * score. Sources are cited in build-report.md.
 *
 * This module has no LangSmith SDK dependency. The evaluator
 * function is plain JavaScript you pass to your own LangSmith
 * evaluate call, and recordLangSmithFeedback takes your own
 * injected client. The exact JS client method name for writing
 * feedback was not verified live, so the recorder accepts either
 * createFeedback or create_feedback and throws a clear error if
 * neither exists. Nothing here was run against LangSmith.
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

// Feedback object for one mapped Tribunl score. value carries
// the verdict or state so pending is visible next to score 0,
// and comment carries the receipt reason text.
function toLangSmithFeedback(mapped, { runId } = {}) {
  const feedback = {
    key: SCORE_NAME,
    score: mapped.score,
    value: mapped.verdict || mapped.state,
    comment: mapped.reason,
  };
  if (runId) feedback.runId = runId;
  return feedback;
}

// Dictionary form for a LangSmith UI code evaluator, which
// returns feedback key to score. Receipt detail does not fit
// this shape, so prefer the SDK evaluator below when you need
// the leaf and failed checks recorded.
function toLangSmithCodeEvaluatorResult(mapped) {
  return { [SCORE_NAME]: mapped.score };
}

// Evaluator function for a LangSmith SDK evaluate call. Accepts
// the object argument style ({ inputs, outputs, referenceOutputs,
// run, example }) and the positional (run, example) style, so it
// does not depend on one SDK version. Brief defaults to
// inputs.brief, inputs.question, or inputs.input. Deliverable
// defaults to outputs.output, outputs.answer, or outputs.text.
// Override with briefFrom and deliverableFrom options.
function createLangSmithEvaluator(options = {}) {
  const client = resolveClient(options);
  return async function tribunlComplete(args, exampleArg) {
    let inputs;
    let outputs;
    if (args && typeof args === 'object' && ('inputs' in args || 'outputs' in args)) {
      inputs = args.inputs;
      outputs = args.outputs;
      if (inputs === undefined && args.run) inputs = args.run.inputs;
      if (outputs === undefined && args.run) outputs = args.run.outputs;
      if (inputs === undefined && args.example) inputs = args.example.inputs;
    } else {
      const run = args || {};
      inputs = run.inputs;
      outputs = run.outputs;
      if (inputs === undefined && exampleArg) inputs = exampleArg.inputs;
    }
    const brief = extractBrief(inputs, options);
    const deliverable = extractDeliverable(outputs, options);
    const mapped = await scoreOutput(client, evalInputFrom(options, brief, deliverable), {
      nowMs: options.nowMs,
      sleepFn: options.sleepFn,
    });
    return toLangSmithFeedback(mapped);
  };
}

// Record feedback on an existing run through an injected
// LangSmith client. The client is yours: this staging pack does
// not bundle or call the LangSmith SDK itself.
async function recordLangSmithFeedback(client, mapped, { runId } = {}) {
  if (!runId) throw new Error('runId is required to record LangSmith feedback.');
  const feedback = toLangSmithFeedback(mapped, { runId });
  if (client && typeof client.createFeedback === 'function') {
    return client.createFeedback(feedback);
  }
  if (client && typeof client.create_feedback === 'function') {
    return client.create_feedback(feedback);
  }
  throw new Error(
    'Injected LangSmith client has no createFeedback method. Pass the feedback object to your SDK version directly.',
  );
}

module.exports = {
  createLangSmithEvaluator,
  mapVerdictToScore,
  recordLangSmithFeedback,
  toLangSmithCodeEvaluatorResult,
  toLangSmithFeedback,
};
