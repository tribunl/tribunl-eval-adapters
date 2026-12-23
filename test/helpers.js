'use strict';

const { createClient } = require('../src/core');

const NOW = Date.parse('2026-12-22T12:00:00Z');

function verdictTask({
  verdict = 'complete',
  leaf = '0xleaf',
  signer = '0xsigner',
  state = 'completed',
  appealDeadline = '2026-12-20T00:00:00Z',
} = {}) {
  return {
    id: 'task-1',
    status: { state },
    artifacts: [
      { name: 'tribunl-verdict-text', parts: [{ text: `${verdict} summary` }] },
      {
        name: 'tribunl-verdict-data',
        parts: [
          {
            data: {
              verdict,
              leaf,
              tvfSigner: signer,
              receiptUrl: 'https://thetribunl.com/verdicts',
              checklistHash: '0xchecklist',
              appealDeadline,
              evidenceBundle: {
                jobId: 42,
                judgedAt: '2026-12-18T00:00:00Z',
                checks:
                  verdict === 'complete'
                    ? [{ id: 'claims-cited', result: 'pass', detail: 'ok' }]
                    : [{ id: 'claims-cited', result: 'fail', detail: 'unsupported claim' }],
              },
            },
          },
        ],
      },
    ],
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  };
}

// Mock Tribunl HTTP. handler(url, options, callNumber) returns a
// response. No network, no key, no judge spend.
function mockClient(handler) {
  const calls = [];
  const fetchFn = async (url, options) => {
    calls.push({ url, options });
    return handler(url, options, calls.length);
  };
  return { client: createClient({ fetchFn, apiKey: 'test-key' }), calls };
}

// Client that immediately returns the given verdict task.
function verdictClient(taskOpts) {
  return mockClient(async () =>
    jsonResponse({ result: { task: verdictTask(taskOpts) } }),
  );
}

module.exports = { NOW, jsonResponse, mockClient, verdictClient, verdictTask };
