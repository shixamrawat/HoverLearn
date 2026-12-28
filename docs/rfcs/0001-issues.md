# RFC 0001 — Contribution issues

The [Universal Language Support milestone](https://github.com/shixamrawat/HoverLearn/milestone/1) tracks [RFC 0001](0001-universal-context.md). U01–U14 are stable planning IDs. Search the milestone by ID for the live discussion and assignee. The sections below describe scope, prerequisites and updated acceptance criteria. For current readiness use [ready tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22status%3A%20ready%22) and [blocked tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22status%3A%20blocked%22).

U01 (#9) is claimed by `@aayush-rajgupta`, and #5 by `@rahulagnihotri51` has merged. Coordinate on #9 before starting related work. Check linked pull requests as well as the ready list.

## Verified baseline

The 1.3.0 baseline was verified on 2026-12-28 before production changes: `npm ci`, `npm run check` and `npm test` completed with **223 tests passing** (Node 26.8.2, npm 11.19.1, macOS arm64). The test host ran from a short temporary copy of the clean checkout because the worktree path exceeded macOS’s 103-character Electron IPC socket limit; source and configuration were unchanged. No production code was modified. Every feature pull request must still run `npm run check` and `npm test` in its own workspace.

## Issue ownership at a glance

GitHub uses the labels `owner: maintainer` and `owner: community` together with `priority`, `level`, `status` and `help wanted` / `good first issue`. Claimed tasks are noted here and coordinated through their issue comments.

### Universal language workstream

| Work item | Issue                                                      | Priority | Difficulty   | Depends on    | Ownership                                 | Readiness / notes                                   |
| --------- | ---------------------------------------------------------- | -------- | ------------ | ------------- | ----------------------------------------- | --------------------------------------------------- |
| U01       | [#9](https://github.com/shixamrawat/HoverLearn/issues/9)   | P0       | beginner     | —             | Community (claimed by `@aayush-rajgupta`) | Claimed; coordinate before starting                 |
| U02       | [#10](https://github.com/shixamrawat/HoverLearn/issues/10) | P0       | advanced     | —             | Maintainer                                | Merged in #26                                       |
| U03       | [#11](https://github.com/shixamrawat/HoverLearn/issues/11) | P0       | advanced     | U02           | Maintainer                                | Under review in #28                                 |
| U04       | [#12](https://github.com/shixamrawat/HoverLearn/issues/12) | P1       | advanced     | U01, U02      | Maintainer                                | Blocked; Babel isolation and JS/TS parity           |
| U05       | [#13](https://github.com/shixamrawat/HoverLearn/issues/13) | P1       | intermediate | U02           | Community, maintainer review              | Under review in #29                                 |
| U06       | [#14](https://github.com/shixamrawat/HoverLearn/issues/14) | P1       | beginner     | —             | Community, maintainer review              | Under review in #30                                 |
| U07       | [#15](https://github.com/shixamrawat/HoverLearn/issues/15) | P1       | advanced     | U03, U05      | Maintainer                                | Blocked; reviewed selection flow                    |
| U08       | [#16](https://github.com/shixamrawat/HoverLearn/issues/16) | P1       | advanced     | U01–U07       | Maintainer                                | Blocked; universal selection integration            |
| U09       | [#17](https://github.com/shixamrawat/HoverLearn/issues/17) | P2       | advanced     | U02           | Maintainer                                | Ready after #26                                     |
| U10       | [#18](https://github.com/shixamrawat/HoverLearn/issues/18) | P2       | intermediate | U09           | Community, maintainer review              | Blocked; same-document symbols and definitions      |
| U11       | [#19](https://github.com/shixamrawat/HoverLearn/issues/19) | P2       | intermediate | U09           | Community, maintainer review              | Blocked; signatures and semantic tokens             |
| U12       | [#20](https://github.com/shixamrawat/HoverLearn/issues/20) | P2       | advanced     | U08, U10, U11 | Maintainer                                | Blocked; cache, request scheduling and measurements |
| U13       | [#21](https://github.com/shixamrawat/HoverLearn/issues/21) | P3       | advanced     | —             | Community, maintainer review              | Ready; research only                                |
| U14       | [#22](https://github.com/shixamrawat/HoverLearn/issues/22) | P3       | advanced     | —             | Community, maintainer review              | Ready; research only                                |

### Existing verification, documentation and bug work

| Issue                                                    | Area                            | Difficulty | Ownership                    | Readiness / notes                               |
| -------------------------------------------------------- | ------------------------------- | ---------- | ---------------------------- | ----------------------------------------------- |
| [#1](https://github.com/shixamrawat/HoverLearn/issues/1) | Profile installation guide      | beginner   | Community, maintainer review | Good first issue                                |
| [#2](https://github.com/shixamrawat/HoverLearn/issues/2) | Windows hover/shortcut check    | beginner   | Community, maintainer review | Good first issue, help wanted                   |
| [#3](https://github.com/shixamrawat/HoverLearn/issues/3) | Linux clean install check       | beginner   | Community, maintainer review | Help wanted                                     |
| [#4](https://github.com/shixamrawat/HoverLearn/issues/4) | Screen-reader walkthrough check | beginner   | Community, maintainer review | Accessibility, help wanted                      |
| [#5](https://github.com/shixamrawat/HoverLearn/issues/5) | Shadowed `next` callback        | beginner   | Community (merged in #25)    | Claimed; coordinate before starting             |
| [#7](https://github.com/shixamrawat/HoverLearn/issues/7) | Future provider consent design  | advanced   | Community, maintainer review | Design only, help wanted; preview stays Copilot |

**Maintainer-led foundational work:** U02, U03, U04, U07, U08, U09 and U12. These define shared contracts, privacy and budget decisions, Babel isolation, consent and review behavior, provider isolation, and cache/request integration. The maintainer owns readiness labels, consent policy and merges.

**Community-delegable with maintainer review:** U05, U06, U10, U11, U13, U14, and issues #1–#4 and #7. U01 and #5 are already claimed by community contributors.

## How to split the work

| Workstream                      | Start         | Next                                               |
| ------------------------------- | ------------- | -------------------------------------------------- |
| Regression and language quality | U01           | U04 after U02                                      |
| Privacy and extraction          | U02           | U03 and U05 in parallel, then U07                  |
| Editor experience               | U06           | U08 after the safety and presentation changes land |
| Language services               | U09 after U02 | U10 and U11 in parallel, then U12                  |
| Research                        | U13 and U14   | Separate review before production work             |

**Universal selection requires U01–U08.** U09–U12 improve depth independently. U13–U14 are research only. Existing [Windows](https://github.com/shixamrawat/HoverLearn/issues/2), [Linux](https://github.com/shixamrawat/HoverLearn/issues/3), [accessibility](https://github.com/shixamrawat/HoverLearn/issues/4) and [shadowing](https://github.com/shixamrawat/HoverLearn/issues/5) issues stay in scope without duplication. Universal automatic hover for unfamiliar and custom languages remains a long-term goal beyond the initial reviewed-selection milestone; no implementation may permanently limit automatic hover to a fixed language list or require a dedicated parser or installed language server.

**Shared checks.** Use synthetic documents and simulated Copilot. Include positive and negative fixtures, assert model call counts where relevant, run `npm run check` and `npm test`, and report host versions. For runtime or manifest changes run `npm run package` and `npm run test:vsix`. No live credentials, user code, automatic downloads or publishing. Keep changes behind the existing behavior until the integration gate. Coordinate changes to shared interfaces through U02. The integration owners in U08 and U12 handle registration and wiring.

## U01 — Capture JS and TS behavior before changing extraction

[RFC section](0001-universal-context.md#merge-and-rollout-criteria) · `good first issue`, `help wanted`, `priority: P0`, `level: beginner` · Depends on nothing · Claimed by `@aayush-rajgupta`

Use `src/test/evaluation.test.ts` and `evaluation/cases.json`. Add a companion regression suite without changing production code or weakening existing checks.

- [ ] Capture representative baseline context and prompt snapshots for JS, JSX, TS and TSX, including disabled trim, map doubling and ambiguous calls. Reuse existing shadowing cases. Leave the [Express fixture pair](https://github.com/shixamrawat/HoverLearn/issues/5) to that separate issue.
- [ ] Cover explicit identifier versus long walkthrough, comments, masked numbers and incomplete declarations. Record refusal reasons and zero calls on denial.
- [ ] Keep all 66 classifications passing. Document how to compare before and after without blessing unexpected snapshot changes.

## U02 — Define typed extraction outcomes and an adapter seam

[RFC section](0001-universal-context.md#contract-between-contributors) · `enhancement`, `priority: P0`, `level: advanced` · Depends on nothing

In `src/context/`, introduce the RFC’s candidate, typed fact and outcome contracts. Provide a fake extractor and a compatibility wrapper for the existing worker.

- [x] Represent unavailable, blocked and cancelled outcomes separately for hover and selection. Map every ContextProblem and handle the existing undefined result without defaulting it to safe.
- [x] Test a blocked adapter followed by a permissive adapter. The second adapter must never run. Test timeout, cancellation and worker exit separately.
- [x] Keep the model-facing JSON stable. Demonstrate the interface works in a unit test without importing Babel or VS Code at runtime.
- [x] Keep candidate, fact and outcome contracts language- and provider-neutral: language ID and policy/schema identity are local metadata, and no Copilot or Babel runtime type enters the shared contract.

## U03 — Centralize privacy decisions and the serialized budget

[RFC section](0001-universal-context.md#performance-privacy-and-cache-invariants) · `enhancement`, `help wanted`, `priority: P0`, `level: advanced` · Depends on U02

Build a pure finalizer next to `src/security/privacyGuard.ts`. Consume typed facts and a policy snapshot. Return a filtered payload, review requirement or refusal.

- [ ] Check raw target, candidate facts and final serialization. Never grant framework import authority to arbitrary text. Preserve existing protected paths, exclusions and opt-outs.
- [ ] Test 300, 2,000 and 8,000 unit budgets including quotes, escaped newlines, surrogate pairs and five long facts. Remove optional evidence deterministically. Refuse oversized required targets.
- [ ] Test secret-like examples, comments, heredocs, malformed tokens, fake paths and malicious provider prose. Ensure denials never reach model, cache, logs or fallback.
- [ ] Keep finalization language- and provider-independent. Apply conservative masking to unfamiliar syntax such as triple quotes, raw strings, heredocs and HTML, SQL or CSS comments, and require review rather than guessing when a safe boundary cannot be established.

## U04 — Isolate Babel while preserving JS and TS accuracy

[RFC section](0001-universal-context.md#proposed-request-path) · `enhancement`, `priority: P1`, `level: advanced` · Depends on U01 and U02

Wrap `src/context/worker.ts`, `extract.ts` and `meaning.ts` in a lazy JS-family adapter. Preserve the one-document index, bounded worker timeout and idle release.

- [ ] Preserve syntax recovery, scope, imports, framework hints, disabled setters and transformation validators. Run U01 with exact prompt comparison.
- [ ] Assert an unknown language starts zero Babel workers. Simulate unavailable worker and verify a typed failure. Keep masked and sensitive targets terminal.
- [ ] Verify the packaged worker, parser and license. No grammar or transport dependency changes.

## U05 — Build a parser-free target and selection extractor

[RFC section](0001-universal-context.md#parser-free-fallback) · `enhancement`, `help wanted`, `priority: P1`, `level: intermediate` · Depends on U02

Add an isolated generic extractor and table-driven tests. Provide a small document-reader interface to test range access without an editor.

- [ ] Prefer explicit ranges, editor words, then bounded Unicode scanning. Cover punctuation-only selections, emoji, CRLF, indentation, long lines, empty cursor targets and custom IDs.
- [ ] Read only the RFC guard window. Have a fake reader fail on whole-document reads. Show adjacent text never enters the outgoing selection.
- [ ] Classify uncertain boundaries as requiring review. Test incomplete syntax without pretending a parse succeeded. No model calls or VS Code registrations in this module.
- [ ] Cover Python, C, C++, Java, Rust, Go, SQL, HTML, CSS and an unknown/custom ID with comment, string, heredoc/raw/triple-quote and operator fixtures, without dedicated parsers or installed language servers.

## U06 — Remove JavaScript defaults from neutral rendering

[RFC section](0001-universal-context.md#findings-in-the-preview) · `good first issue`, `enhancement`, `priority: P1`, `level: beginner` · Depends on nothing

Use synthetic CodeContext fixtures in `src/test/presentation.test.ts` and `src/test/panel.test.ts`. Limit the change to shared rendering and display helpers.

- [ ] Verify a Python example, Rust expression and unknown language display appropriate labels. Unknown IDs use plain code blocks. Preserve JS, JSX, TS and TSX labels and examples.
- [ ] Escape malicious language IDs, backticks and HTML. Skip JS token coloring for other languages. Retain untrusted Markdown, panel CSP and original line numbers.
- [ ] Verify Overview, Guided and Detailed stay keyboard accessible without extra model calls. Do not widen selectors in this PR.
- [ ] Use language-neutral example labels and fences; never emit JavaScript-style `// Input` or `// Before` markers for other languages. Render HTML and other non-JS examples safely as code without interpreting tags or backticks.

## U07 — Review uncertain selections locally before sending

[RFC section](0001-universal-context.md#parser-free-fallback) · `enhancement`, `accessibility`, `priority: P1`, `level: advanced` · Depends on U03 and U05

Create the confirmation flow for the parser-free route using a fake model and an injectable review UI. Keep it separate from Copilot authorization.

- [ ] Display the exact filtered context and model destination in escaped, keyboard-accessible text. Offer approve once, cancel and reselect. Never offer approval for a hard block.
- [ ] Test edits, closed documents, settings changes, model switches and changed selection during review or rate-limit waits. Assert zero sends for stale approvals and cancellation.
- [ ] Show an eligible local hint for uncertain automatic targets. No modal on hover. Verify retry cannot reuse approval for changed data and depth changes cost no requests.

## U08 — Enable universal selection without widening automatic consent

[RFC section](0001-universal-context.md#eligibility-and-upgrade-behavior) · `enhancement`, `help wanted`, `priority: P1`, `level: advanced` · Depends on U01–U07

Own the integration in `package.json`, configuration, commands, diagnostics, extension registration, hover provider, explanation service, prompt and response validation. Stage behind an experimental gate before switching defaults.

- [ ] Test generic activation with a non-JS file as the first editor. Verify menu, command, status and shortcut behavior on a previously unseen language ID. Check shortcut conflicts and explicit command availability.
- [ ] Cover fresh profiles, absent settings, empty lists, custom lists, malformed settings and an upgrade with automatic hover enabled. A workspace setting must never expand consent.
- [ ] In an isolated host with no relevant language server, exercise Python, C, C++, Java, Rust, Go, C#, SQL, shell, HTML, CSS and an arbitrary custom ID. Validate reviewed walkthrough and short answer payloads, language labels and fences, and HTML-safe examples. Keep untrusted, protected and unsupported schemes blocked.
- [ ] Confirm JS parity and installed behavior before enabling the default. Document the rollback gate, update privacy and setup docs, and preserve model authorization, cache, cancellation and rolling request limits.
- [ ] Make prompts language-aware: name the active document language, request that language’s terminology and examples, and apply JavaScript or framework hints only from verified Babel evidence. Keep prompt and response schemas provider-neutral and compatible with multiple AI providers and language-independent token accounting.
- [ ] Make response validation language-neutral: accept safe fenced examples for any language, allow valid language syntax such as HTML tags in examples with escaping, use neutral example labels, and restrict JS import, Mongoose and transformation validators to verified JS/TS facts.
- [ ] Replace fixed JS/TS restriction copy in commands and diagnostics with language-neutral eligibility and refusal reasons. Keep reviewed universal selection as the initial safe milestone while preserving an architecture and rollout path to universal automatic hover for unfamiliar and custom languages without dedicated parsers or installed servers.

## U09 — Bound and isolate VS Code evidence lookups

[RFC section](0001-universal-context.md#performance-privacy-and-cache-invariants) · `enhancement`, `priority: P2`, `level: advanced` · Depends on U02

Build an injectable provider-command runner outside the parser worker. Allow only the RFC’s document symbol, definition, signature and semantic range commands.

- [ ] Use a fake clock to test the shared deadline, two-command limit, four outstanding slots, pending deduplication and explicit selection priority. Timed-out work counts until settlement.
- [ ] Test no provider, missing command, errors, cancellation, hung providers, stale versions and delayed results. Late facts cannot mutate a completed plan or request another generation.
- [ ] Guard against nested dispatch. Assert zero HoverProvider queries and no direct network access. No production activation in this PR.

## U10 — Resolve symbols and definitions within the active document

[RFC section](0001-universal-context.md#editor-evidence-without-a-language-server-dependency) · `enhancement`, `help wanted`, `priority: P2`, `level: intermediate` · Depends on U09

Implement the symbol and binding adapter. Extend the definition boundary test in `src/test/interactive.test.ts` with simulated providers.

- [ ] Handle hierarchical and flat symbol results, Location and LocationLink, invalid ranges, ambiguous matches and shadowed locals. Select the innermost relevant scope.
- [ ] Reject foreign URIs before any document open. Instrument the reader to fail on external reads. Include generated files, symlinks, untitled targets and a second workspace root.
- [ ] Retain a bounded masked same-document declaration only. No path, provider documentation or complete symbol list in the prompt.

## U11 — Collect signature shapes and semantic token kinds

[RFC section](0001-universal-context.md#editor-evidence-without-a-language-server-dependency) · `enhancement`, `help wanted`, `priority: P2`, `level: intermediate` · Depends on U09

Create two independent optional enrichers. Use separate fixtures for a call argument and a token under the pointer.

- [ ] Verify the active parameter for nested calls. Omit ambiguous overloads, default literal values, ungrounded names and provider Markdown.
- [ ] Decode a small semantic range against the correct legend. Test multiline deltas, modifiers, UTF-16 positions, missing legends and malformed arrays. Do not request full-document tokens as fallback.
- [ ] Ensure mismatched versions, missing providers or unsafe data yield no fabricated facts. A token kind alone cannot authorize disclosure.

## U12 — Integrate optional facts with cache and request scheduling

[RFC section](0001-universal-context.md#performance-privacy-and-cache-invariants) · `enhancement`, `priority: P2`, `level: advanced` · Depends on U08, U10 and U11

Own final evidence composition in the explanation service. Add an explicit opt-in for provider lookups during evaluation. Start with selections. Enable hover only after measurement.

- [ ] Test reversed provider completion order, conflicts, disabled enrichment, no server and a saturated queue. Preserve verified Babel hints. Never send two explanations for one gesture.
- [ ] Check invalidation on language and `languageId` changes even without a document version change, plus version, settings, model, cache clear and trust changes. Include explicit schema version, language ID, context fingerprint, masking mode and privacy-scope revision in cache keys. One cancelled consumer must not interrupt others.
- [ ] Keep cache, request manager, rolling limits and token counting or usage accounting language- and provider-independent. Share one request manager across language, detail and configuration changes, including service recreation, so changing settings never resets the rolling budget. Preserve provider and model identity in answer keys.
- [ ] Compare at least 100 cold and 100 warm simulated samples per path on minimum and stable VS Code. Report p50/p95, actual call counts, JS overhead, language and mode coverage and the RFC rollback decision.

## U13 — Measure optional Tree-sitter value against simpler alternatives

[RFC section](0001-universal-context.md#alternatives-and-release-sequence) · `help wanted`, `enhancement`, `priority: P3`, `level: advanced`, `research` · Research only, no prerequisite

Reproduce the eight cases in `docs/rfcs/0001-parser-probe.md`. Keep experiments outside the production dependency tree.

- [ ] Compare the same fixtures with and without a grammar and with simulated editor evidence. Add nested scopes, edit recovery, ERROR and MISSING nodes and false-positive masks.
- [ ] Report target accuracy, missed sensitive spans, cold load, incremental edits, worker heap, compressed VSIX delta, version compatibility and grammar licensing.
- [ ] Recommend adoption or rejection per grammar. Demonstrate missing or corrupted assets degrade safely. Do not add bundled grammars or network downloads.
- [ ] Assess whether an optional grammar could eventually make automatic hover safe for that language without becoming a prerequisite for selection or any other language.

## U14 — Threat-model a one-definition opt-in before cross-file access

[RFC section](0001-universal-context.md#future-opt-in-context-beyond-one-file) · `help wanted`, `documentation`, `priority: P3`, `level: advanced`, `research` · Research only, no prerequisite

Write a follow-up design note and synthetic test matrix. Keep production access restricted to the active document.

- [ ] Specify the explicit action, confirmation, maximum one same-root declaration, 300-unit sub-budget, no background indexing and revocation.
- [ ] Cover linked files, traversal, remote authorities, unsaved changes, generated code, dependencies, nested roots, an edit after approval and stale cached answers.
- [ ] Use a fake filesystem to show zero external reads by default, zero sends on cancellation and no paths in model data. Explain how a future user-selected workspace symbol search could reuse the same controls.
