'use strict';

/*
 * Langfuse adapter (staging).
 *
 * Official shape, checked Dec 22, 2026: a Langfuse score has a
 * name, a value, a dataType (NUMERIC, BOOLEAN, CATEGORICAL, or
 * TEXT), and attaches to exactly one of trace, observation,
 * session, or dataset run. Boolean scores use value 1 or 0. The
 * JS client writes with langfuse.score.create({ name, value,
 * dataType, traceId, observationId, comment, metadata }). A
 * score id can act as an idempotency key to update a score.
 * Sources are cited in build-report.md.
 *
 * No Langfuse SDK dependency. recordLangfuseScore takes your own
 * injected client and calls score.create, falling back to
 * createScore. Nothing here was run against Langfuse.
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

// Score object for one mapped Tribunl score. BOOLEAN value 1
// only on a final signed complete. Pending and error record 0
// with the state in metadata and comment, so they never read as
// a pass and never hide as a missing score. Pass scoreId only
// if your Langfuse setup accepts your id format for updates.
function toLangfuseScore(mapped, { traceId, observationId, sessionId, datasetRunId, scoreId } = {}) {
  if (!traceId && !observationId && !sessionId && !datasetRunId) {
    throw new Error('One of traceId, observationId, sessionId, or datasetRunId is required.');
  }
  const score = {
    name: SCORE_NAME,
    value: mapped.score,
    dataType: 'BOOLEAN',
    comment: mapped.reason,
    metadata: mapped.metadata,
  };
  if (traceId) score.traceId = traceId;
  if (observationId) score.observationId = observationId;
  if (sessionId) score.sessionId = sessionId;
  if (datasetRunId) score.datasetRunId = datasetRunId;
  if (scoreId) score.id = scoreId;
  return score;
}

async function recordLangfuseScore(client, mapped, target = {}) {
  const score = toLangfuseScore(mapped, target);
  if (client && client.score && typeof client.score.create === 'function') {
    return client.score.create(score);
  }
  if (client && typeof client.createScore === 'function') {
    return client.createScore(score);
  }
  throw new Error(
    'Injected Langfuse client has no score.create method. Pass the score object to your SDK version directly.',
  );
}

// Score one dataset run item end to end: brief and deliverable
// in, Tribunl verdict judged, Langfuse score recorded through
// the injected client. Returns the mapped score either way.
async function scoreAndRecordLangfuse(options, { input, output, traceId, observationId, sessionId, datasetRunId, scoreId } = {}) {
  const client = resolveClient(options);
  const brief = extractBrief(input, options);
  const deliverable = extractDeliverable(output, options);
  const mapped = await scoreOutput(client, evalInputFrom(options, brief, deliverable), {
    nowMs: options.nowMs,
    sleepFn: options.sleepFn,
  });
  if (options.langfuseClient) {
    await recordLangfuseScore(options.langfuseClient, mapped, {
      traceId,
      observationId,
      sessionId,
      datasetRunId,
      scoreId,
    });
  }
  return mapped;
}

module.exports = {
  mapVerdictToScore,
  recordLangfuseScore,
  scoreAndRecordLangfuse,
  toLangfuseScore,
};
