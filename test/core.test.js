'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  deriveIdempotencyKey,
  evaluateOutput,
  mapVerdictToScore,
  normalizeTask,
  scoreOutput,
} = require('../src/core');
const { NOW, jsonResponse, mockClient, verdictClient, verdictTask } = require('./helpers');

test('complete signed final verdict passes with score 1', async () => {
  const { client, calls } = mockClient(async (url, options) =>
    options.method === 'POST'
      ? jsonResponse({ result: { task: { id: 'task-1', status: { state: 'working' } } } })
      : jsonResponse(verdictTask()),
  );
  const mapped = await scoreOutput(
    client,
    { brief: 'Write it', deliverable: 'Done', jobType: 'research', jobValueUsd: 100 },
    { nowMs: NOW, sleepFn: async () => {} },
  );
  assert.equal(mapped.pass, true);
  assert.equal(mapped.score, 1);
  assert.equal(mapped.verdict, 'complete');
  assert.equal(mapped.metadata.tribunlLeaf, '0xleaf');
  assert.equal(mapped.metadata.tribunlChecklistHash, '0xchecklist');
  assert.equal(calls.length, 2);
  const submit = JSON.parse(calls[0].options.body);
  assert.equal(submit.method, 'SendMessage');
  assert.equal(submit.params.message.messageId, mapped.metadata.tribunlIdempotencyKey);
});

test('reject fails with score 0 and carries failed checks', async () => {
  const { client } = verdictClient({ verdict: 'reject' });
  const mapped = await scoreOutput(
    client,
    { brief: 'Write it', deliverable: 'Wrong', finality: 'immediate' },
    { nowMs: NOW },
  );
  assert.equal(mapped.pass, false);
  assert.equal(mapped.score, 0);
  assert.equal(mapped.verdict, 'reject');
  assert.equal(mapped.metadata.tribunlFailedChecks[0].id, 'claims-cited');
  assert.match(mapped.reason, /failed checks: claims-cited/);
});

test('complete inside appeal window is pending-finality, not pass', async () => {
  const { client } = verdictClient({ appealDeadline: '2026-12-24T00:00:00Z' });
  const mapped = await scoreOutput(
    client,
    { brief: 'B', deliverable: 'D', finality: 'appeal-window' },
    { nowMs: NOW },
  );
  assert.equal(mapped.pass, false);
  assert.equal(mapped.score, 0);
  assert.equal(mapped.state, 'pending-finality');
  assert.equal(mapped.metadata.tribunlFinality, 'appeal-window');
  assert.equal(mapped.metadata.tribunlAppealDeadline, '2026-12-24T00:00:00Z');
});

test('immediate finality complete passes before appeal window', async () => {
  const { client } = verdictClient({ appealDeadline: '2026-12-24T00:00:00Z' });
  const mapped = await scoreOutput(
    client,
    { brief: 'B', deliverable: 'D', finality: 'immediate' },
    { nowMs: NOW },
  );
  assert.equal(mapped.pass, true);
  assert.equal(mapped.score, 1);
});

test('pending task is not pass', async () => {
  const { client } = mockClient(async () =>
    jsonResponse({ result: { task: { id: 'task-9', status: { state: 'working' }, artifacts: [] } } }),
  );
  const mapped = await scoreOutput(
    client,
    { brief: 'B', deliverable: 'D', waitForVerdict: false },
    { nowMs: NOW },
  );
  assert.equal(mapped.pass, false);
  assert.equal(mapped.score, 0);
  assert.equal(mapped.state, 'pending');
});

test('poll timeout is not pass', async () => {
  const { client } = mockClient(async (url, options) =>
    options.method === 'POST'
      ? jsonResponse({ result: { task: { id: 'task-1', status: { state: 'working' } } } })
      : jsonResponse({ id: 'task-1', status: { state: 'working' }, artifacts: [] }),
  );
  const mapped = await scoreOutput(
    client,
    { brief: 'B', deliverable: 'D', pollTimeoutSeconds: 0, pollIntervalSeconds: 1 },
    { nowMs: NOW, sleepFn: async () => {} },
  );
  assert.equal(mapped.pass, false);
  assert.equal(mapped.score, 0);
  assert.equal(mapped.metadata.tribunlReason, 'timeout');
});

test('unsigned complete is not pass', () => {
  const result = normalizeTask(verdictTask({ leaf: null, signer: null }), {
    nowMs: NOW,
    finality: 'immediate',
  });
  const mapped = mapVerdictToScore(result);
  assert.equal(mapped.pass, false);
  assert.equal(mapped.score, 0);
  assert.equal(mapped.metadata.tribunlReason, 'unsigned-verdict');
  assert.equal(mapped.metadata.tribunlSigned, false);
});

test('malformed terminal response is not pass', () => {
  const result = normalizeTask(
    { id: 'task-2', status: { state: 'completed' }, artifacts: [] },
    { nowMs: NOW },
  );
  const mapped = mapVerdictToScore(result);
  assert.equal(mapped.pass, false);
  assert.equal(mapped.score, 0);
  assert.equal(mapped.metadata.tribunlReason, 'malformed-response');
});

test('unknown verdict is not pass', () => {
  const result = normalizeTask(verdictTask({ verdict: 'maybe' }), {
    nowMs: NOW,
    finality: 'immediate',
  });
  const mapped = mapVerdictToScore(result);
  assert.equal(mapped.pass, false);
  assert.equal(mapped.score, 0);
});

test('HTTP error fails closed with score 0 by default', async () => {
  const { client } = mockClient(async () => jsonResponse({ message: 'nope' }, 500));
  const mapped = await scoreOutput(client, { brief: 'B', deliverable: 'D' }, { nowMs: NOW });
  assert.equal(mapped.pass, false);
  assert.equal(mapped.score, 0);
  assert.equal(mapped.state, 'held');
  assert.match(mapped.reason, /nope/);
});

test('HTTP error throws when failClosed is false', async () => {
  const { client } = mockClient(async () => jsonResponse({ message: 'nope' }, 500));
  await assert.rejects(
    evaluateOutput(client, { brief: 'B', deliverable: 'D', failClosed: false }, { nowMs: NOW }),
    /nope/,
  );
});

test('non-JSON response fails closed', async () => {
  const { client } = mockClient(async () => ({
    ok: true,
    status: 200,
    text: async () => 'not json',
  }));
  const mapped = await scoreOutput(client, { brief: 'B', deliverable: 'D' }, { nowMs: NOW });
  assert.equal(mapped.pass, false);
  assert.equal(mapped.score, 0);
  assert.equal(mapped.metadata.tribunlReason, 'malformed-response');
});

test('idempotency derivation is stable and input-sensitive', () => {
  const a = deriveIdempotencyKey({ brief: 'B', deliverable: 'D', checklistId: 'core-research' });
  const b = deriveIdempotencyKey({ brief: 'B', deliverable: 'D', checklistId: 'core-research' });
  const c = deriveIdempotencyKey({ brief: 'B', deliverable: 'D2', checklistId: 'core-research' });
  const d = deriveIdempotencyKey({
    brief: 'B',
    deliverable: 'D',
    checklistId: 'core-research',
    agreementId: 'agreement-1',
  });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
  assert.ok(a.startsWith('tribunl-eval-'));
});

test('supplied idempotency key and agreement id are preserved', async () => {
  const { client, calls } = verdictClient({});
  const mapped = await scoreOutput(
    client,
    { brief: 'B', deliverable: 'D', agreementId: 'agreement-1', idempotencyKey: 'my-key-1' },
    { nowMs: NOW },
  );
  assert.equal(mapped.metadata.tribunlIdempotencyKey, 'my-key-1');
  assert.equal(mapped.metadata.tribunlAgreementId, 'agreement-1');
  const submit = JSON.parse(calls[0].options.body);
  assert.equal(submit.params.message.messageId, 'my-key-1');
});

test('receipt metadata is preserved on a reject', async () => {
  const { client } = verdictClient({ verdict: 'reject' });
  const mapped = await scoreOutput(client, { brief: 'B', deliverable: 'D' }, { nowMs: NOW });
  assert.equal(mapped.metadata.tribunlLeaf, '0xleaf');
  assert.equal(mapped.metadata.tribunlSigner, '0xsigner');
  assert.equal(mapped.metadata.tribunlChecklistId, 'core-research');
  assert.equal(mapped.metadata.tribunlChecklistHash, '0xchecklist');
  assert.equal(mapped.metadata.tribunlTaskId, 'task-1');
  assert.equal(mapped.metadata.tribunlReceiptUrl, 'https://thetribunl.com/verdicts');
  assert.equal(mapped.metadata.tribunlVerdict, 'reject');
});

test('missing brief or deliverable throws instead of scoring', async () => {
  const { client } = verdictClient({});
  await assert.rejects(scoreOutput(client, { brief: '', deliverable: 'D' }), /Brief is required/);
  await assert.rejects(scoreOutput(client, { brief: 'B', deliverable: ' ' }), /Deliverable is required/);
});
