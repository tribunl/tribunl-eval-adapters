'use strict';

/*
 * Langfuse example (staging, not run). Dataset run output in,
 * Tribunl verdict judged, BOOLEAN score recorded on the trace
 * through your own Langfuse client. Set TRIBUNL_API_KEY in your
 * environment and pass your configured Langfuse client in.
 */

const { scoreAndRecordLangfuse } = require('../src/langfuse');

async function scoreOne({ langfuseClient, traceId, brief, output }) {
  return scoreAndRecordLangfuse(
    {
      langfuseClient,
      jobType: 'research',
      finality: 'appeal-window',
    },
    {
      input: { brief },
      output,
      traceId,
    },
  );
  // Records score name tribunl_complete, value 1 only on a
  // final signed complete, value 0 otherwise, with receipt
  // metadata (leaf, checklist hash, failed checks) attached.
}

module.exports = { scoreOne };
