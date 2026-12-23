'use strict';

/*
 * Braintrust example (staging, not run). Dataset case in, task
 * output judged by Tribunl, score returned to your own Eval
 * call. Set TRIBUNL_API_KEY in your environment. Install the
 * Braintrust SDK yourself: this pack has no platform
 * dependencies.
 */

const { createBraintrustScorer } = require('../src/braintrust');

const tribunlComplete = createBraintrustScorer({
  jobType: 'research',
  finality: 'appeal-window',
});

// In your eval file, with your own Braintrust Eval import:
//   Eval('your-project', {
//     data: () => [{ input: { brief: '...' }, expected: '...' }],
//     task: async (input) => runYourAgent(input),
//     scores: [tribunlComplete],
//   });
// Each case gets score tribunl_complete, 1 only on a final
// signed complete, 0 otherwise, receipt metadata attached.

module.exports = { tribunlComplete };
