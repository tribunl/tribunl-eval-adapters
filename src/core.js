'use strict';

/*
 * Tribunl shared core for eval scorer adapters (staging).
 *
 * Tribunl is an independent evaluator: delivered work is judged
 * against a brief and checklist locked before judging, inside a
 * TEE, and returns a complete or reject verdict with a signed
 * evidence receipt. Same flat fee complete or reject, and Tribunl
 * never holds job funds. These adapters return a score signal
 * only. They never pay, release, merge, publish, or send.
 *
 * pass is true, and score is 1, only on a final, signed, complete
 * verdict: immediate finality chosen up front, a recorded appeal
 * waiver, or the 48 hour appeal window passed. Reject, pending,
 * pending-finality, payment required, judge error, timeout,
 * malformed response, unknown verdict, unsigned verdict, and HTTP
 * error all score 0 with pass false. Fail closed everywhere.
 * Receipt metadata (leaf, checklist hash, verdict, finality,
 * failed checks) is preserved on every result so a score of 0 for
 * pending is never confused with a reject.
 */

const crypto = require('node:crypto');

const DEFAULT_BASE_URL = 'https://a2a.thetribunl.com';
const APPEAL_WINDOW_MS = 48 * 60 * 60 * 1000;
const SCORE_NAME = 'tribunl_complete';
const TERMINAL_STATES = new Set([
  'completed',
  'failed',
  'canceled',
  'cancelled',
  'input-required',
  'auth-required',
]);
const HOUSE_CHECKLISTS = {
  research: 'core-research',
  code: 'core-code',
  data: 'core-data',
  retail: 'retail',
  b2b: 'b2b',
  core: 'core-research',
};

function sha256Hex(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

function strOrNull(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function checklistIdFor(jobType, rubric) {
  if (rubric) return 'custom-rubric';
  return HOUSE_CHECKLISTS[jobType] || jobType || 'core-research';
}

// Stable across reruns of the same agreement, checklist, brief,
// and deliverable, so a caller can dedupe on it. The submit call
// is not claimed to be server-idempotent: a rerun may judge
// again, which is why the key is returned on every result.
function deriveIdempotencyKey({ brief, deliverable, checklistId, agreementId }) {
  return (
    'tribunl-eval-' +
    sha256Hex(
      [agreementId || '', checklistId || '', brief || '', deliverable || ''].join('\n'),
    ).slice(0, 48)
  );
}

function normalizeState(raw) {
  if (!raw) return '';
  return String(raw)
    .trim()
    .toLowerCase()
    .replace(/^task_state_/, '')
    .replace(/_/g, '-');
}

function taskState(task) {
  if (!task || typeof task !== 'object') return '';
  const raw =
    (task.status && task.status.state) ||
    task.state ||
    (typeof task.status === 'string' ? task.status : '') ||
    '';
  return normalizeState(raw);
}

function artifactParts(artifact) {
  if (!artifact || typeof artifact !== 'object') return [];
  if (Array.isArray(artifact.parts)) return artifact.parts;
  const parts = [];
  if (typeof artifact.text === 'string') parts.push({ text: artifact.text });
  if (artifact.data && typeof artifact.data === 'object') parts.push({ data: artifact.data });
  return parts;
}

// Parse a Tribunl A2A task into verdict fields. Unknown upstream
// fields stay null, never invented.
function parseVerdictTask(task) {
  const artifacts = task && Array.isArray(task.artifacts) ? task.artifacts : [];
  let summary = '';
  let data = null;
  for (const artifact of artifacts) {
    const name = String((artifact && artifact.name) || '');
    for (const part of artifactParts(artifact)) {
      if (name === 'tribunl-verdict-text' && typeof part.text === 'string') {
        summary = part.text;
      }
      if (name === 'tribunl-verdict-data' && part.data && typeof part.data === 'object') {
        data = part.data;
      }
    }
  }
  if (!data) {
    for (const artifact of artifacts) {
      for (const part of artifactParts(artifact)) {
        if (part.data && typeof part.data === 'object' && part.data.verdict) data = part.data;
      }
    }
  }
  if (!data && task && typeof task === 'object' && task.verdict) data = task;
  if (!summary && data && typeof data.summary === 'string') summary = data.summary;
  const bundle = (data && data.evidenceBundle) || {};
  const checks = Array.isArray(bundle.checks)
    ? bundle.checks
    : Array.isArray(data && data.checks)
      ? data.checks
      : [];
  const failedChecks = checks
    .filter((c) => String((c && c.result) || '').toLowerCase() !== 'pass')
    .map((c) => ({
      id: String((c && c.id) || 'check'),
      result: String((c && c.result) || 'fail'),
      detail: String((c && (c.detail || c.reason)) || ''),
    }));
  const leaf =
    data && data.leaf !== undefined && data.leaf !== null
      ? typeof data.leaf === 'string'
        ? data.leaf
        : JSON.stringify(data.leaf)
      : null;
  return {
    verdict: data && data.verdict ? String(data.verdict).toLowerCase() : null,
    summary: summary || null,
    leaf: leaf || null,
    signer:
      strOrNull(data && data.tvfSigner) ||
      strOrNull(bundle.tvfSigner) ||
      strOrNull(bundle.evaluator) ||
      strOrNull(data && data.signer) ||
      null,
    receiptUrl: strOrNull(data && data.receiptUrl),
    checklistHash:
      strOrNull(data && data.checklistHash) ||
      strOrNull(data && data.rubricHash) ||
      strOrNull(bundle.checklistHash),
    judgedAt: strOrNull(bundle.judgedAt) || strOrNull(data && data.judgedAt),
    appealDeadline: strOrNull(data && data.appealDeadline),
    jobId: bundle.jobId ? String(bundle.jobId) : null,
    failedChecks,
    data,
  };
}

// Pay on Complete finality rule. releasable is true only for a
// signed complete that is final. This function never throws.
function computeRelease({ verdict, leaf, signer, finality, appealWaived, appealDeadline, judgedAt, nowMs }) {
  const held = (state, reason) => ({ state, reason, releasable: false });
  if (verdict === 'reject') return held('held', 'reject');
  if (verdict !== 'complete') return held('held', 'unknown-verdict');
  if (!leaf || !signer) return held('held', 'unsigned-verdict');
  if (finality === 'immediate' || appealWaived) {
    return { state: 'final', reason: appealWaived ? 'appeal-waived' : 'immediate-finality', releasable: true };
  }
  let deadlineMs = appealDeadline ? Date.parse(appealDeadline) : Number.NaN;
  if (!Number.isFinite(deadlineMs) && judgedAt) {
    const judgedMs = Date.parse(judgedAt);
    if (Number.isFinite(judgedMs)) deadlineMs = judgedMs + APPEAL_WINDOW_MS;
  }
  if (!Number.isFinite(deadlineMs)) return held('held', 'unknown-finality');
  if (nowMs >= deadlineMs) {
    return { state: 'final', reason: 'appeal-window-closed', releasable: true };
  }
  return held('pending-finality', 'appeal-window');
}

function heldOutput(reason, detail, extra = {}) {
  return {
    verdict: extra.verdict || null,
    status: extra.status || 'held',
    state: 'held',
    reason,
    detail: detail || null,
    releasable: false,
    signed: false,
    taskId: extra.taskId || null,
    verdictId: extra.taskId || null,
    leaf: extra.leaf || null,
    signer: extra.signer || null,
    receiptUrl: extra.receiptUrl || null,
    checklistId: extra.checklistId || null,
    checklistHash: extra.checklistHash || null,
    idempotencyKey: extra.idempotencyKey || null,
    agreementId: extra.agreementId || null,
    finality: extra.finality || 'appeal-window',
    appealDeadline: extra.appealDeadline || null,
    failedChecks: extra.failedChecks || [],
    summary: extra.summary || null,
  };
}

function normalizeTask(task, opts = {}) {
  const state = taskState(task);
  const taskId =
    task && (task.id || task.taskId) ? String(task.id || task.taskId) : opts.taskId || null;
  const parsed = parseVerdictTask(task);
  const base = {
    taskId,
    checklistId: opts.checklistId || null,
    idempotencyKey: opts.idempotencyKey || null,
    agreementId: opts.agreementId || null,
    finality: opts.finality || 'appeal-window',
  };
  if (!TERMINAL_STATES.has(state) && !parsed.verdict) {
    return {
      ...heldOutput('pending', 'Verdict is not final yet. Poll again before trusting this score.', {
        ...base,
        status: state || 'pending',
      }),
      status: state || 'pending',
      state: 'pending',
    };
  }
  if (state === 'failed' || state === 'canceled' || state === 'cancelled') {
    return heldOutput('judge-error', `Tribunl task ended in state ${state}.`, base);
  }
  if (state === 'input-required' || state === 'auth-required') {
    return heldOutput('payment-required', 'Tribunl task needs payment or input before judging.', {
      ...base,
      status: 'payment_required',
    });
  }
  if (!parsed.verdict) {
    return heldOutput('malformed-response', 'Tribunl response carried no verdict. Holding.', base);
  }
  const release = computeRelease({
    verdict: parsed.verdict,
    leaf: parsed.leaf,
    signer: parsed.signer,
    finality: base.finality,
    appealWaived: Boolean(opts.appealWaived),
    appealDeadline: parsed.appealDeadline,
    judgedAt: parsed.judgedAt,
    nowMs: opts.nowMs !== undefined ? opts.nowMs : Date.now(),
  });
  const out = {
    verdict: parsed.verdict,
    status: state || 'completed',
    state: release.state,
    reason: release.reason,
    detail: null,
    releasable: release.releasable,
    signed: Boolean(parsed.leaf && parsed.signer),
    taskId,
    verdictId: taskId || parsed.jobId,
    jobId: parsed.jobId,
    leaf: parsed.leaf,
    signer: parsed.signer,
    receiptUrl: parsed.receiptUrl,
    checklistId: base.checklistId,
    checklistHash: parsed.checklistHash,
    idempotencyKey: base.idempotencyKey,
    agreementId: base.agreementId,
    finality: base.finality,
    appealDeadline: parsed.appealDeadline,
    judgedAt: parsed.judgedAt,
    failedChecks: parsed.failedChecks,
    summary: parsed.summary,
  };
  if (opts.includeRaw) out.raw = task;
  return out;
}

// Receipt metadata preserved on every platform score. Values the
// server did not return stay null.
function receiptMetadata(result) {
  const r = result || {};
  return {
    tribunlVerdict: r.verdict || null,
    tribunlState: r.state || null,
    tribunlReason: r.reason || null,
    tribunlFinality: r.finality || null,
    tribunlSigned: Boolean(r.signed),
    tribunlLeaf: r.leaf || null,
    tribunlSigner: r.signer || null,
    tribunlChecklistId: r.checklistId || null,
    tribunlChecklistHash: r.checklistHash || null,
    tribunlTaskId: r.taskId || null,
    tribunlVerdictId: r.verdictId || null,
    tribunlReceiptUrl: r.receiptUrl || null,
    tribunlAppealDeadline: r.appealDeadline || null,
    tribunlIdempotencyKey: r.idempotencyKey || null,
    tribunlAgreementId: r.agreementId || null,
    tribunlFailedChecks: Array.isArray(r.failedChecks) ? r.failedChecks : [],
  };
}

function reasonText(result) {
  const r = result || {};
  const parts = [
    `Tribunl verdict: ${r.verdict || 'none'}`,
    `state: ${r.state || 'held'}`,
    `reason: ${r.reason || 'unknown'}`,
  ];
  if (r.summary) parts.push(r.summary);
  if (r.detail) parts.push(r.detail);
  if (Array.isArray(r.failedChecks) && r.failedChecks.length) {
    parts.push(
      'failed checks: ' +
        r.failedChecks.map((c) => `${c.id} (${c.result})`).join(', '),
    );
  }
  if (r.leaf) parts.push(`leaf: ${r.leaf}`);
  if (r.receiptUrl) parts.push(`receipt: ${r.receiptUrl}`);
  return parts.join('. ');
}

// The one score mapping every adapter shares. pass and score 1
// only when releasable is exactly true. Everything else is
// score 0, pass false, with metadata saying why.
function mapVerdictToScore(result) {
  const pass = Boolean(result && result.releasable === true);
  return {
    name: SCORE_NAME,
    pass,
    score: pass ? 1 : 0,
    verdict: (result && result.verdict) || null,
    state: (result && result.state) || 'held',
    reason: reasonText(result),
    metadata: receiptMetadata(result),
    result: result || null,
  };
}

function createClient({ fetchFn, baseUrl, apiKey, timeoutMs = 30000 } = {}) {
  const root = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const doFetch = fetchFn || globalThis.fetch;
  if (typeof doFetch !== 'function') throw new Error('No fetch implementation available.');

  async function request(path, { method = 'GET', body, auth = true } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth && apiKey) headers['X-API-Key'] = apiKey;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), Math.max(1000, timeoutMs))
      : null;
    let res;
    try {
      res = await doFetch(`${root}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller ? controller.signal : undefined,
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        const timeout = new Error(`Tribunl request timed out after ${timeoutMs}ms.`);
        timeout.code = 'timeout';
        throw timeout;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      const detail =
        (parsed && parsed.error && (parsed.error.message || JSON.stringify(parsed.error))) ||
        (parsed && parsed.message) ||
        `HTTP ${res.status}`;
      const err = new Error(`Tribunl request failed: ${detail}`);
      err.status = res.status;
      throw err;
    }
    if (parsed && parsed.error) {
      throw new Error(
        `Tribunl request failed: ${parsed.error.message || JSON.stringify(parsed.error)}`,
      );
    }
    if (parsed === null) {
      const err = new Error('Tribunl response was not valid JSON. Holding.');
      err.code = 'malformed-response';
      throw err;
    }
    return parsed;
  }

  return {
    async submit({ brief, deliverable, jobType, jobValueUsd, rubric, idempotencyKey }) {
      const data = { brief, deliverable, sources: [], jobType, jobValueUsd, idempotencyKey };
      if (rubric) data.rubric = rubric;
      const payload = {
        jsonrpc: '2.0',
        id: idempotencyKey,
        method: 'SendMessage',
        params: {
          message: {
            messageId: idempotencyKey,
            role: 'ROLE_USER',
            parts: [{ text: brief }, { data }],
          },
        },
      };
      const body = await request('/', { method: 'POST', body: payload });
      const task =
        (body && body.result && (body.result.task || body.result)) || (body && body.task) || null;
      const taskId = task && (task.id || task.taskId);
      if (!taskId) {
        const err = new Error('Tribunl submit returned no task id. Holding.');
        err.code = 'malformed-response';
        throw err;
      }
      return { taskId: String(taskId), task };
    },
    async pollOnce(taskId) {
      const body = await request(`/tasks/${encodeURIComponent(taskId)}`);
      return (body && body.result && (body.result.task || body.result)) || (body && body.task) || body;
    },
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollToTerminal({ client, taskId, timeoutSeconds, intervalSeconds, sleepFn }) {
  const deadline = Date.now() + Math.max(0, timeoutSeconds) * 1000;
  let lastTask = null;
  for (;;) {
    lastTask = await client.pollOnce(taskId);
    const state = taskState(lastTask);
    if (TERMINAL_STATES.has(state) || parseVerdictTask(lastTask).verdict) return lastTask;
    if (Date.now() >= deadline) {
      const err = new Error(
        `Timed out after ${timeoutSeconds}s waiting for Tribunl task ${taskId} (last state: ${state || 'unknown'}).`,
      );
      err.code = 'timeout';
      err.task = lastTask;
      throw err;
    }
    await (sleepFn || sleep)(Math.max(0, intervalSeconds) * 1000);
  }
}

// Evaluate one deliverable and return the normalized verdict
// result. Fail closed by default: HTTP errors, timeouts, and
// malformed responses return a held result instead of throwing.
// Missing brief or deliverable is a caller bug and throws, so a
// miswired eval fails loudly instead of scoring a silent 0.
// Finality and appeal waiver are eval-owner choices. Never set
// them from model output.
async function evaluateOutput(client, input, deps = {}) {
  const brief = String(input.brief || '').trim();
  const deliverable = String(input.deliverable || '');
  if (!brief) throw new Error('Brief is required.');
  if (!deliverable.trim()) throw new Error('Deliverable is required.');
  const jobType = String(input.jobType || 'research').toLowerCase();
  const checklistId = checklistIdFor(jobType, input.rubric);
  const idempotencyKey =
    strOrNull(input.idempotencyKey) ||
    deriveIdempotencyKey({
      brief,
      deliverable,
      checklistId,
      agreementId: input.agreementId,
    });
  const opts = {
    checklistId,
    idempotencyKey,
    agreementId: strOrNull(input.agreementId),
    finality: input.finality || 'appeal-window',
    appealWaived: Boolean(input.appealWaived),
    includeRaw: Boolean(input.includeRaw),
    nowMs: deps.nowMs,
  };
  try {
    const { taskId, task } = await client.submit({
      brief,
      deliverable,
      jobType,
      jobValueUsd: Number(input.jobValueUsd || 100),
      rubric: strOrNull(input.rubric),
      idempotencyKey,
    });
    let finalTask = task;
    if (input.waitForVerdict !== false && !TERMINAL_STATES.has(taskState(task))) {
      finalTask = await pollToTerminal({
        client,
        taskId,
        timeoutSeconds: Number(input.pollTimeoutSeconds ?? 300),
        intervalSeconds: Number(input.pollIntervalSeconds ?? 5),
        sleepFn: deps.sleepFn,
      });
    }
    return normalizeTask(finalTask, { ...opts, taskId });
  } catch (err) {
    if (input.failClosed === false) throw err;
    return heldOutput(err.code || 'error', err.message, opts);
  }
}

// Convenience: evaluate, then map to the shared score shape.
async function scoreOutput(client, input, deps = {}) {
  return mapVerdictToScore(await evaluateOutput(client, input, deps));
}

// Pull a brief and deliverable out of platform-shaped values.
// Explicit extractor functions in adapter options always win.
// Defaults look for common field names and otherwise stringify.
function pickText(value, fields) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    for (const field of fields) {
      if (typeof value[field] === 'string' && value[field].trim()) return value[field];
    }
  }
  return '';
}

function extractBrief(source, options = {}) {
  if (typeof options.briefFrom === 'function') return String(options.briefFrom(source) || '');
  if (options.brief) return String(options.brief);
  return pickText(source, ['brief', 'question', 'input', 'prompt', 'task', 'text']);
}

function extractDeliverable(source, options = {}) {
  if (typeof options.deliverableFrom === 'function') {
    return String(options.deliverableFrom(source) || '');
  }
  const text = pickText(source, ['deliverable', 'output', 'answer', 'response', 'text', 'content']);
  if (text) return text;
  if (source && typeof source === 'object') return JSON.stringify(source);
  return source === undefined || source === null ? '' : String(source);
}

// Adapter options shared by every platform: Tribunl client
// config plus eval-owner choices. apiKey comes from the caller,
// normally an environment variable. Never hardcode it.
function resolveClient(options = {}) {
  if (options.client) return options.client;
  return createClient({
    fetchFn: options.fetchFn,
    baseUrl: options.baseUrl,
    apiKey: options.apiKey || process.env.TRIBUNL_API_KEY,
    timeoutMs: options.timeoutMs,
  });
}

function evalInputFrom(options, brief, deliverable) {
  return {
    brief,
    deliverable,
    jobType: options.jobType || 'research',
    jobValueUsd: options.jobValueUsd,
    rubric: options.rubric || null,
    agreementId: options.agreementId || null,
    idempotencyKey: options.idempotencyKey || null,
    finality: options.finality || 'appeal-window',
    appealWaived: Boolean(options.appealWaived),
    waitForVerdict: options.waitForVerdict,
    pollTimeoutSeconds: options.pollTimeoutSeconds,
    pollIntervalSeconds: options.pollIntervalSeconds,
    failClosed: options.failClosed,
  };
}

module.exports = {
  DEFAULT_BASE_URL,
  SCORE_NAME,
  TERMINAL_STATES,
  checklistIdFor,
  computeRelease,
  createClient,
  deriveIdempotencyKey,
  evalInputFrom,
  evaluateOutput,
  extractBrief,
  extractDeliverable,
  heldOutput,
  mapVerdictToScore,
  normalizeTask,
  parseVerdictTask,
  pollToTerminal,
  reasonText,
  receiptMetadata,
  resolveClient,
  scoreOutput,
  taskState,
};
