'use strict';

/*
 * LangSmith example (staging, not run). Dataset example in,
 * run output judged by Tribunl, feedback recorded by your own
 * LangSmith evaluate call. Set TRIBUNL_API_KEY in your
 * environment. Install the LangSmith SDK yourself: this pack
 * has no platform dependencies.
 */

const { createLangSmithEvaluator } = require('../src/langsmith');

const tribunlComplete = createLangSmithEvaluator({
  // apiKey defaults to process.env.TRIBUNL_API_KEY.
  jobType: 'research',
  finality: 'appeal-window',
});

// In your eval script, with your own LangSmith client:
//   await client.evaluate(targetFn, {
//     data: 'your-dataset-name',
//     evaluators: [tribunlComplete],
//   });
// Each run gets feedback key tribunl_complete, score 1 only on
// a final signed complete, score 0 otherwise, with the verdict
// in value and the receipt reason in comment.

module.exports = { tribunlComplete };
