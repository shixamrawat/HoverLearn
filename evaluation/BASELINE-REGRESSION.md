# JS and TS Baseline Regression Snapshots (U01)

`src/test/baseline.test.ts` and `evaluation/baseline-snapshots.json` record HoverLearn's JavaScript, JSX, TypeScript, and TSX extraction, prompt, and refusal behavior **before** RFC 0001 extraction refactors.

This suite complements `src/test/evaluation.test.ts` (all 66 classifications in `evaluation/cases.json`) and does not replace or weaken any existing test.

## What is captured

- **`cases`**: serialized `CodeContext` (`JSON.parse(JSON.stringify(context))`), `promptMode` (`concise` or `walkthrough`), `detail`, and exact `promptLines` (the prompt split on `\n` for readable diffs).
  - Covers JS, JSX, TS, TSX, disabled `trim: false` vs `trim: true` and numeric `trim`, existing shadowing cases, map doubling, ambiguous calls, explicit identifier selection vs walkthrough selection, comments, masked numbers, and incomplete declarations.
  - Existing shadowed `next` cases are captured from the current suite. Issue #5 owns the new Express fixture pair; do not add that pair here.
- **`refusals`**: exact refusal outputs from the current code path — `reportedProblem` from `indexSource` (or `null`), `hoverReturnsUndefined`, thrown `selectionError` (`errorType`, `problem` or `null` when the error instance has no reason property, and `message`), and `modelCalls: 0`.
  - A positive control test runs an allowed request through the same simulated `AIProvider` and asserts `modelCalls === 1`, proving the zero-call assertions can fail.

## Rules enforced during `npm test`

- Snapshots are **strictly read-only**. `npm test` never creates or updates `evaluation/baseline-snapshots.json`.
- A missing snapshot file, missing or extra key, or any value mismatch fails the test run.
- Determinism checks forbid machine-specific home paths and timing fields.
- No live model calls, network access, or secrets are used.

## How to compare before and after

1. Run `npm run check` and `npm test` before making extraction or prompt changes. Confirm all 66 evaluation classifications and all U01 baseline tests pass.
2. Make your change, then re-run `npm run check` and `npm test`.
3. Inspect any differences against the committed baseline:
   - Run `git diff evaluation/baseline-snapshots.json` to see line-by-line changes.
   - Check `cases.<id>.context` for changes to roles, scopes, `enclosing`, `evidence`, `snippet`, `meaning`, `trimEnabled`, `mapDoubles`, or `mode`.
   - Check `cases.<id>.promptLines` for changes to prompt instructions or the final JSON payload line (both `concise` and `walkthrough` prompt modes are recorded).
   - Check `refusals.<id>` for changes to refusal reasons, error types, user-facing messages, or any non-zero `modelCalls`.
4. Confirm `src/test/evaluation.test.ts` still passes all 66 existing classifications.

## How to review an intentional snapshot change

Never regenerate or update snapshots blindly to make CI pass. When a change is genuinely intentional:

1. Verify every changed entry in `git diff evaluation/baseline-snapshots.json` individually.
2. Confirm no privacy, masking, shadowing, language-hint, or zero-call invariant regressed.
3. Update only the specific reviewed snapshot entries (keep formatting valid via `npx prettier --write evaluation/baseline-snapshots.json`).
4. Document **what** changed, **why** it is intentional, and which issue/RFC requirement calls for it in the PR description.
5. Re-run `npm run check` and `npm test`.
