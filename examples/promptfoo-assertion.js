'use strict';

/*
 * promptfoo assertion file (staging, not run). Point a
 * javascript assertion at this file. Set TRIBUNL_API_KEY in
 * your environment. Brief comes from the test var brief or the
 * assertion config brief.
 */

const { createPromptfooAssertion } = require('../src/promptfoo');

module.exports = createPromptfooAssertion({
  jobType: 'research',
  finality: 'appeal-window',
});
