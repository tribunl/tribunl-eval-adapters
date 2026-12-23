'use strict';

/*
 * Arize Phoenix example (staging, not run). Experiment output
 * in, Tribunl verdict judged, annotation returned for your own
 * Phoenix experiment. Set TRIBUNL_API_KEY in your environment.
 * Wrap with your own createEvaluator from the Phoenix evals
 * SDK, or use codeEvaluatorShape for the strict UI code
 * evaluator result (label, score, explanation only).
 */

const { createArizeEvaluator } = require('../src/arize');

const tribunlComplete = createArizeEvaluator({
  jobType: 'research',
  finality: 'appeal-window',
});

// With your own Phoenix SDK import:
//   const evaluator = createEvaluator(tribunlComplete, {
//     name: 'tribunl_complete',
//   });
// Each experiment run gets score 1 and label complete only on
// a final signed complete, score 0 with label reject, pending,
// pending-finality, or held otherwise.

module.exports = { tribunlComplete };
