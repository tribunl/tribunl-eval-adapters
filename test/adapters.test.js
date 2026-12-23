'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { mapVerdictToScore, normalizeTask } = require('../src/core');
const {
  createLangSmithEvaluator,
  recordLangSmithFeedback,
  toLangSmithCodeEvaluatorResult,
  toLangSmithFeedback,
} = require('../src/langsmith');
const {
  recordLangfuseScore,
  scoreAndRecordLangfuse,
  toLangfuseScore,
} = require('../src/langfuse');
const { createBraintrustScorer, toBraintrustScore } = require('../src/braintrust');
const {
  createArizeEvaluator,
  toArizeAnnotation,
  toArizeCodeEvaluatorResult,
} = require('../src/arize');
const { createPromptfooAssertion, toPromptfooResult } = require('../src/promptfoo');
const { NOW, verdictClient, verdictTask } = require('./helpers');

function mappedFor(taskOpts, normalizeOpts = {}) {
  return mapVerdictToScore(
    normalizeTask(verdictTask(taskOpts), { nowMs: NOW, ...normalizeOpts }),
  );
}

const completeMapped = () => mappedFor({});
const rejectMapped = () => mappedFor({ verdict: 'reject' });
const pendingFinalityMapped = () =>
  mappedFor({ appealDeadline: '2026-12-24T00:00:00Z' }, { finality: 'appeal-window' });

test('langsmith feedback shape: complete 1, reject 0, pending-finality 0', () => {
  const complete = toLangSmithFeedback(completeMapped());
  assert.deepEqual(Object.keys(complete).sort(), ['comment', 'key', 'score', 'value']);
  assert.equal(complete.key, 'tribunl_complete');
  assert.equal(complete.score, 1);
  assert.equal(complete.value, 'complete');
  assert.match(complete.comment, /leaf: 0xleaf/);

  const reject = toLangSmithFeedback(rejectMapped());
  assert.equal(reject.score, 0);
  assert.equal(reject.value, 'reject');

  const pending = toLangSmithFeedback(pendingFinalityMapped());
  assert.equal(pending.score, 0);
  assert.equal(pending.value, 'complete');
  assert.match(pending.comment, /pending-finality/);
});

test('langsmith code evaluator dictionary shape', () => {
  assert.deepEqual(toLangSmithCodeEvaluatorResult(completeMapped()), { tribunl_complete: 1 });
  assert.deepEqual(toLangSmithCodeEvaluatorResult(rejectMapped()), { tribunl_complete: 0 });
});

test('langsmith evaluator scores dataset run output end to end', async () => {
  const { client } = verdictClient({});
  const evaluator = createLangSmithEvaluator({ client, nowMs: NOW });
  const feedback = await evaluator({
    inputs: { question: 'Write it' },
    outputs: { output: 'Done' },
    referenceOutputs: { output: 'reference is not the brief' },
  });
  assert.equal(feedback.key, 'tribunl_complete');
  assert.equal(feedback.score, 1);
});

test('langsmith evaluator accepts positional run and example', async () => {
  const { client } = verdictClient({ verdict: 'reject' });
  const evaluator = createLangSmithEvaluator({ client, nowMs: NOW, finality: 'immediate' });
  const feedback = await evaluator(
    { inputs: { brief: 'B' }, outputs: { answer: 'Wrong' } },
    { inputs: { brief: 'B' }, outputs: { answer: 'Right' } },
  );
  assert.equal(feedback.score, 0);
  assert.equal(feedback.value, 'reject');
});

test('langsmith feedback recorder uses injected client', async () => {
  const recorded = [];
  const fakeClient = { createFeedback: async (feedback) => recorded.push(feedback) };
  await recordLangSmithFeedback(fakeClient, completeMapped(), { runId: 'run-1' });
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].runId, 'run-1');
  assert.equal(recorded[0].score, 1);
  await assert.rejects(recordLangSmithFeedback({}, completeMapped(), { runId: 'run-1' }), /createFeedback/);
  await assert.rejects(recordLangSmithFeedback(fakeClient, completeMapped(), {}), /runId is required/);
});

test('langfuse score shape: boolean value, target, metadata preserved', () => {
  const score = toLangfuseScore(completeMapped(), { traceId: 'trace-1', observationId: 'obs-1' });
  assert.equal(score.name, 'tribunl_complete');
  assert.equal(score.value, 1);
  assert.equal(score.dataType, 'BOOLEAN');
  assert.equal(score.traceId, 'trace-1');
  assert.equal(score.observationId, 'obs-1');
  assert.equal(score.metadata.tribunlLeaf, '0xleaf');
  assert.equal(score.metadata.tribunlChecklistHash, '0xchecklist');

  const reject = toLangfuseScore(rejectMapped(), { datasetRunId: 'run-1' });
  assert.equal(reject.value, 0);
  assert.equal(reject.metadata.tribunlFailedChecks[0].id, 'claims-cited');

  const pending = toLangfuseScore(pendingFinalityMapped(), { traceId: 'trace-1' });
  assert.equal(pending.value, 0);
  assert.equal(pending.metadata.tribunlState, 'pending-finality');

  assert.throws(() => toLangfuseScore(completeMapped(), {}), /required/);
});

test('langfuse recorder uses injected score.create client', async () => {
  const recorded = [];
  const fakeClient = { score: { create: async (score) => recorded.push(score) } };
  await recordLangfuseScore(fakeClient, rejectMapped(), { traceId: 'trace-1' });
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].value, 0);
  await assert.rejects(recordLangfuseScore({}, rejectMapped(), { traceId: 't' }), /score\.create/);
});

test('langfuse scoreAndRecord judges then records through injected client', async () => {
  const { client } = verdictClient({});
  const recorded = [];
  const mapped = await scoreAndRecordLangfuse(
    {
      client,
      nowMs: NOW,
      langfuseClient: { score: { create: async (score) => recorded.push(score) } },
    },
    { input: { brief: 'B' }, output: 'Done', traceId: 'trace-1' },
  );
  assert.equal(mapped.pass, true);
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].value, 1);
  assert.equal(recorded[0].metadata.tribunlVerdict, 'complete');
});

test('braintrust score shape: name, score, metadata, threshold', () => {
  const complete = toBraintrustScore(completeMapped());
  assert.equal(complete.name, 'tribunl_complete');
  assert.equal(complete.score, 1);
  assert.equal(complete.metadata.__pass_threshold, 0.5);
  assert.equal(complete.metadata.tribunlLeaf, '0xleaf');

  const reject = toBraintrustScore(rejectMapped());
  assert.equal(reject.score, 0);
  assert.equal(reject.metadata.tribunlFailedChecks[0].id, 'claims-cited');

  const pending = toBraintrustScore(pendingFinalityMapped());
  assert.equal(pending.score, 0);
  assert.equal(pending.metadata.tribunlState, 'pending-finality');
});

test('braintrust scorer scores eval case end to end', async () => {
  const { client } = verdictClient({ verdict: 'reject' });
  const scorer = createBraintrustScorer({ client, nowMs: NOW, finality: 'immediate' });
  const score = await scorer({
    input: { question: 'Write it' },
    output: 'Wrong',
    expected: 'Right',
    metadata: { caseId: 'case-1' },
  });
  assert.equal(score.name, 'tribunl_complete');
  assert.equal(score.score, 0);
});

test('arize annotation shape: score, label, explanation, metadata', () => {
  const complete = toArizeAnnotation(completeMapped());
  assert.equal(complete.name, 'tribunl_complete');
  assert.equal(complete.score, 1);
  assert.equal(complete.label, 'complete');
  assert.match(complete.explanation, /Tribunl verdict: complete/);
  assert.equal(complete.metadata.tribunlLeaf, '0xleaf');

  const reject = toArizeAnnotation(rejectMapped());
  assert.equal(reject.score, 0);
  assert.equal(reject.label, 'reject');

  const pending = toArizeAnnotation(pendingFinalityMapped());
  assert.equal(pending.score, 0);
  assert.equal(pending.label, 'pending-finality');
});

test('arize code evaluator shape has only label, score, explanation', () => {
  const result = toArizeCodeEvaluatorResult(completeMapped());
  assert.deepEqual(Object.keys(result).sort(), ['explanation', 'label', 'score']);
  assert.equal(result.score, 1);
  assert.equal(result.label, 'complete');
});

test('arize evaluator scores experiment output end to end', async () => {
  const { client } = verdictClient({});
  const evaluator = createArizeEvaluator({ client, nowMs: NOW });
  const annotation = await evaluator({ input: { brief: 'B' }, output: { output: 'Done' } });
  assert.equal(annotation.score, 1);
  assert.equal(annotation.label, 'complete');

  const { client: rejectClient } = verdictClient({ verdict: 'reject' });
  const strict = createArizeEvaluator({
    client: rejectClient,
    nowMs: NOW,
    codeEvaluatorShape: true,
  });
  const strictResult = await strict({ input: { brief: 'B' }, output: 'Wrong' });
  assert.deepEqual(Object.keys(strictResult).sort(), ['explanation', 'label', 'score']);
  assert.equal(strictResult.score, 0);
});

test('promptfoo result shape: pass, score, reason, namedScores', () => {
  const complete = toPromptfooResult(completeMapped());
  assert.equal(complete.pass, true);
  assert.equal(complete.score, 1);
  assert.equal(complete.namedScores.tribunl_complete, 1);
  assert.match(complete.reason, /leaf: 0xleaf/);

  const reject = toPromptfooResult(rejectMapped());
  assert.equal(reject.pass, false);
  assert.equal(reject.score, 0);

  const pending = toPromptfooResult(pendingFinalityMapped());
  assert.equal(pending.pass, false);
  assert.equal(pending.score, 0);
  assert.match(pending.reason, /pending-finality/);
});

test('promptfoo assertion scores output end to end', async () => {
  const { client } = verdictClient({});
  const assertion = createPromptfooAssertion({ client, nowMs: NOW });
  const result = await assertion('Done', {
    vars: { brief: 'Write it' },
    config: {},
  });
  assert.equal(result.pass, true);
  assert.equal(result.score, 1);
});

test('no adapter exposes a payment or release action', () => {
  const index = require('../src/index');
  const names = Object.keys(index).map((n) => n.toLowerCase());
  for (const banned of ['pay', 'releasefunds', 'transfer', 'payout', 'sendpayment']) {
    assert.equal(names.includes(banned), false, `unexpected export ${banned}`);
  }
  for (const platform of ['langsmith', 'langfuse', 'braintrust', 'arize', 'promptfoo']) {
    assert.ok(index[platform], `missing ${platform} adapter`);
  }
});
