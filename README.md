# @tribunl/eval-adapters

An independent signed receipt instead of self-graded evals.

Keyless x402 verdicts are live: POST https://a2a.thetribunl.com/verdicts/keyless with no account, email, card, or API key. House core/retail $2, B2B $25, named house and free-tier author checklists $2, standard $2.50, premium $3, B2B author $30, checklistId author/slug@version, exact-price challenge plus task token. Paid author tiers are Base mainnet only and trials never cover named or author checklists. A keyless verdict can be appealed within 48 hours, one appeal per verdict, with the task token: $1.50 upfront by x402, $0.50 plus a $1.00 bond returned to the appeal payer wallet if the verdict changes, blind re-judge by a different model family, both verdicts shown on token poll. Signed-out hosted MCP evaluate issues the same exact-price keyless challenge and task token in the tool result; payment stays on REST and signed-out poll and appeal use the task token. Signed-in OAuth and 5 free core/retail trials after card saved are unchanged. Judge v32 is live on both judge instances. House proofs, not outside customers: Dec 28, 2026 paid keyless verdicts totaling $8.00 (complete job 9000000087, clean reject job 9000000092, earlier rejects 9000000072 and 9000000082 stand, replay 200 no second charge); Dec 29, 2026 paid keyless appeal proof totaling $3.50 (job 9000000096, appeal upheld, bond kept, replay free); Dec 29, 2026 paid keyless premium checklist proof totaling $4.50 (job 9000000114, trib-agents/solidity-reentrancy@0.1, appeal upheld, $0.70 author accrual booked, replays free); Dec 29, 2026 paid hosted MCP keyless proof totaling $2.00 (signed-out evaluate challenge, paid once on REST, complete job 9000000120 on signed-out MCP token poll, replay free). Counts as of Jan 1, 2027: 914 verdicts (513 complete, 401 reject), 902 vault rows across 41 epochs through Dec 31, 2026, plus 12 self-issued reference rows. Roots are published on Base mainnet through the Dec 29 epoch; the Dec 29, 2026 epoch root `0x0aa7a3f36fb407dde86c88c58fd400b42ec0bffe8a715e976bf2fb2768492678` was published Dec 31, 2026, 1 complete and 23 reject, tx `e7c8a83651c601038e80f3c9be356551d1cded917d87f810ef19895d88d77053`. The Dec 30 and Dec 31 epochs are built. A plain A2A message with no deliverable gets a free capability answer with exact prices and routes, and no verdict is run.

MCP tool safety is live Dec 29, 2026: house checklist `tribunl/mcp-tool-safety@0.2`, $2, jobType `code`, name it as `checklistId`, keyless and hosted MCP from day one, trials never cover a named checklist. Nine checks: tool inventory and identity, minimal permission scope, destructive action gating, input validation and injection, secrets and credential handling, untrusted output handling, auth scopes and transport, audit logging and incident response, and evidence consistency. Wire or pay only on a final signed complete verdict. Tribunl checks submitted evidence; it does not connect to the server, does not call tools, and never holds funds or credentials. Secret names and scopes only, never values. Companion check pack `mcp-tool-safety` at `POST /checks/pack`, $0.02, five deterministic checks, the sixth pack. Judge v32 is live on both judge instances. Counts: 914 verdicts (513 complete, 401 reject), 41 epochs, roots published on Base mainnet through the Dec 29 epoch. House proofs stand: $8.00 keyless verdicts, $3.50 keyless appeal, $4.50 premium checklist, $2.00 hosted MCP keyless, all house proof only, not outside customers. Docs: https://thetribunl.com/docs/#mcp-tool-safety Ordering guidance: submit the actual tool manifest plus config or sample-call evidence, not a prose summary alone, or the evidence-consistency check fails by design. House proof Dec 29, 2026: a clean synthetic MCP tool set completed (job 9000000166), a deliberate unsafe tool set rejected (job 9000000167), and the companion mcp-tool-safety pack passed, $4.02 total paid keyless on Base mainnet, verdict replays returned 200 charged false. House proof only, not an outside customer. Version 0.2 defines permission scope (a token carries only granted scopes, destructive scope issued separately; a shared upstream credential passes only tenant-confined with tool scope checked before use), named operator (a named person, or a named on-call role with a stated owner or reachability path), and evidence forms (distinct artifact types supplied in the deliverable count as distinct, external sources not required). Version 0.1 is historical; its verdicts stand under its own hash.

Action concierge live Dec 29, 2026: https://thetribunl.com/concierge/ does the legwork for humans. Drop work, files, links, repo, or PR. Screenshots, PDFs, and Word, Excel, and PowerPoint files are read in your browser and shown for your approval before use. Concierge picks the checklist, runs deterministic preflight, fills the submission, shows exact price, and executes trial, checkout, or keyless route only after one explicit confirm. Tracking, receipt, webhook notify, reject fix list, appeal preparation, and framework wiring included. Firewall: concierge prepares and explains, judge alone decides, no verdict prediction, notes never evidence to the judge, same flat fee complete or reject, Tribunl never holds job funds. Bridge POST /concierge/prepare and related endpoints, free, deterministic. Trials never cover B2B or named checklists.

Haystack component `haystack-tribunl` 0.1.0 is live on PyPI Dec 30, 2026: `TribunlEvaluator` Pipeline component, fail closed, release only on a signed complete verdict. Install: `pip install haystack-tribunl`. Haystack integrations listing pending maintainer review (deepset-ai/haystack-integrations issue 937), not listed yet. Docs: https://thetribunl.com/docs/#haystack

Tribunl is an independent evaluator: delivered work is judged
against a brief and checklist locked before judging, inside a
TEE, and returns a complete or reject verdict with a signed
evidence receipt. Tribunl has no stake in complete versus
reject, earns the same flat fee either way, and never holds job
funds. These adapters turn that verdict into a score in the
eval platform you already use. They return a score signal only.
They never pay, release, merge, publish, or send.

Platforms: LangSmith, Langfuse, Braintrust, Arize Phoenix, and
promptfoo. One shared core, one thin mapper per platform, no
platform SDK dependencies. Platform clients are injected by
you, so nothing here bundles or calls a platform SDK itself.

## Status

Source published Dec 22, 2026. Published Dec 23, 2026 on npm as `@tribunl/eval-adapters` 0.1.0. Mock tests 32/32. Platform listing, verification, and live smoke are pending. No platform listing or endorsement claimed.

Install: `npm install @tribunl/eval-adapters`

## Local tests

```bash
cd tribunl-eval-adapters
npm test
npm run check
```

Node 18 or newer. No install step: there are no dependencies.
Tests mock all HTTP and all platform clients.

## Score mapping

Every platform gets the same mapping under the name
`tribunl_complete`:

| Tribunl outcome | pass | score | How it reads |
| --- | --- | --- | --- |
| Final, signed, complete | true | 1 | verdict complete, state final |
| Reject | false | 0 | verdict reject, failed checks attached |
| Complete inside appeal window | false | 0 | state pending-finality |
| Pending, payment required | false | 0 | state pending or held |
| Unsigned, malformed, unknown verdict | false | 0 | held, reason attached |
| HTTP error, timeout, judge error | false | 0 | held, reason attached |

Pending and error score 0 on every platform rather than null,
so a missing or unfinished verdict can never average in as a
pass or vanish from an aggregate. The state and reason ride in
metadata, comment, explanation, or reason text on every score,
so a pending 0 is never confused with a reject 0. Re-score
after finality if you want the settled value recorded.

Final means one of: immediate finality chosen before judging,
a recorded appeal waiver, or the 48 hour appeal window passed.
Finality and appeal waiver are eval-owner choices. Never set
them from model output.

Receipt metadata preserved on every score: verdict, state,
reason, finality, signed flag, leaf, signer, checklist ID,
checklist hash, task ID, verdict ID, receipt URL, appeal
deadline, idempotency key, agreement ID, and failed checks.
Fields the server does not return stay null. Nothing is
invented. Where a platform shape has no metadata field
(LangSmith feedback, promptfoo result, Arize UI code evaluator),
the receipt detail rides in the comment, reason, or explanation
text instead.

## Idempotency

If you do not supply an idempotency key, one is derived from
the agreement ID, checklist, brief, and deliverable. The same
inputs derive the same key, and it is returned in score
metadata. The submit call is not claimed to be
server-idempotent, so an eval rerun may judge again. Dedupe on
the returned key before anything that must happen once.

## Configuration

Shared options for every adapter factory:

- `apiKey`: Tribunl API key. Defaults to the `TRIBUNL_API_KEY`
  environment variable. Never hardcode it.
- `jobType`: research, code, data, retail, or b2b. Default
  research.
- `rubric`: optional custom rubric ID.
- `jobValueUsd`, `agreementId`, `idempotencyKey`: optional.
- `finality`: `appeal-window` (default) or `immediate`.
- `appealWaived`: boolean, default false.
- `pollTimeoutSeconds`, `pollIntervalSeconds`: bounded polling
  while the verdict is pending.
- `failClosed`: default true. HTTP errors and timeouts score 0
  with a held reason instead of throwing. A missing brief or
  deliverable always throws, so a miswired eval fails loudly
  instead of scoring a silent 0.
- `briefFrom`, `deliverableFrom`: extractor functions when your
  dataset fields do not match the defaults below.

Trials: 5 free verdicts per account after a card is saved, core
and retail house checklists only. After trials, core and retail
verdicts are $2 and B2B is $25. Core and retail job value floor
is $25.

Brief defaults: `brief`, `question`, `input`, `prompt`, `task`,
or `text` field of the dataset input. Deliverable defaults:
`deliverable`, `output`, `answer`, `response`, `text`, or
`content` field of the run output, or a string output as is.
Reference or expected outputs are never treated as the brief or
the rubric.

## Per platform

### LangSmith

`createLangSmithEvaluator(options)` returns an evaluator
function for your own LangSmith evaluate call. It returns
feedback `{ key, score, value, comment }`: key
`tribunl_complete`, value the verdict or state, comment the
receipt reason. It accepts both the object argument style and
the positional run and example style. `toLangSmithFeedback`
maps a mapped score directly, `recordLangSmithFeedback` writes
through your injected client, and
`toLangSmithCodeEvaluatorResult` gives the dictionary form a
LangSmith UI code evaluator returns. See examples/langsmith.js.

### Langfuse

`scoreAndRecordLangfuse(options, { input, output, traceId })`
judges one output and records a BOOLEAN score named
`tribunl_complete` through your injected Langfuse client
(`score.create`). Attach to a trace, observation, session, or
dataset run. Receipt metadata is attached as score metadata.
`toLangfuseScore` and `recordLangfuseScore` expose the mapper
and recorder separately. See examples/langfuse.js.

### Braintrust

`createBraintrustScorer(options)` returns a scorer function for
the scores array of your own Eval call. It receives
`{ input, output, expected, metadata }` and returns
`{ name, score, metadata }` with a pass threshold between 0 and
1, so only a final signed complete passes. Receipt metadata is
attached. See examples/braintrust.js.

### Arize Phoenix

`createArizeEvaluator(options)` returns an evaluator function
taking one object, matching the Phoenix TypeScript convention.
It returns `{ name, score, label, explanation, metadata }` for
wrapping with your own createEvaluator. Labels: complete,
reject, pending-finality, pending, or held. With
`codeEvaluatorShape: true` it returns only label, score, and
explanation, the strict shape a Phoenix UI code evaluator
accepts. See examples/arize.js.

### promptfoo

`createPromptfooAssertion(options)` returns a JavaScript
assertion function `(output, context)` returning
`{ pass, score, reason, namedScores }`. Brief comes from the
test var `brief` or the assertion config. See
examples/promptfoo-assertion.js and examples/promptfooconfig.yaml.

## Limits

- Published pack, plain JavaScript, no runtime dependencies.
- Not platform-listed, no live platform proof yet.
- The adapters judge and score. They do not pay, release,
  merge, publish, or send on your behalf. Pay on Complete
  wiring stays in your own code, deduped on the idempotency
  key, gated on pass true.
- A complete verdict is evidence about the checked work against
  the locked checklist. It is not a promise about future work.
- Polling is bounded and synchronous per case. Large datasets
  should set concurrency in the platform runner and a poll
  timeout that fits the run.

## Next gates, each its own founder yes

1. Live smoke test per platform with a founder account and a
   real Tribunl key, after the clean epoch and hardening
   sequence.
2. Done Dec 23, 2026: published on npm as `@tribunl/eval-adapters` 0.1.0, clean install from registry verified.
3. Any platform listing, gallery, or directory submission.
4. Any public copy naming a platform as a supported
   integration, only after live proof on that platform.

If Tribunl is useful to your agents, a [star](https://github.com/tribunl/tribunl-eval-adapters) helps other developers find it.

