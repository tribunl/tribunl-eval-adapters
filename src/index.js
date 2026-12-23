'use strict';

/*
 * Tribunl eval scorer adapters (staging). One shared core, thin
 * platform mappers, no platform SDK dependencies. Score signal
 * only: no payment or release action anywhere in this pack.
 */

const core = require('./core');
const langsmith = require('./langsmith');
const langfuse = require('./langfuse');
const braintrust = require('./braintrust');
const arize = require('./arize');
const promptfoo = require('./promptfoo');

module.exports = {
  ...core,
  langsmith,
  langfuse,
  braintrust,
  arize,
  promptfoo,
  createLangSmithEvaluator: langsmith.createLangSmithEvaluator,
  createBraintrustScorer: braintrust.createBraintrustScorer,
  createArizeEvaluator: arize.createArizeEvaluator,
  createPromptfooAssertion: promptfoo.createPromptfooAssertion,
};
