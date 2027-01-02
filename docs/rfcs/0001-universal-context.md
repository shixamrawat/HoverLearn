# RFC 0001 — Explain code in any VS Code language

**Approved for phased implementation · 2026-12-28 · Baseline [1.3.0 at e6f0a1d](https://github.com/shixamrawat/HoverLearn/tree/e6f0a1d)**

[GitHub milestone](https://github.com/shixamrawat/HoverLearn/milestone/1) · [Contribution guide](0001-issues.md) · [Tree-sitter measurements](0001-parser-probe.md) · [Current architecture](../../ARCHITECTURE.md)

> **Implementation update.** Reviewed selection is available on `main` ([#40](https://github.com/shixamrawat/HoverLearn/pull/40)). Optional editor evidence integration remains tracked in [#20](https://github.com/shixamrawat/HoverLearn/issues/20) and access beyond the active document is still research in [#22](https://github.com/shixamrawat/HoverLearn/issues/22). The source build adds a separate user opt-in for automatic identifiers beyond the initial reviewed-selection milestone described below. Unlike the original selection-only proposal for uncertain syntax, this permits one hovered name, a language ID and a tentative role without per-request review. It never authorizes automatic sharing of surrounding text. See [Privacy](../../PRIVACY.md) for limitations and controls.

## Approved direction

Make language ID a hint for finding better evidence. Every eligible text editor should offer **Explain Selection**, including a newly installed language nobody on the project has heard of. A grammar, server or project index must never be an installation prerequisite. Preserve the existing Copilot connection, native hovers, panel, text view and depth controls. This RFC changes neither the shipped preview nor the model provider.

Start with explicit selections. An unknown syntax can make a word in a multiline string look exactly like a call. When safe classification is unavailable, show the user the exact filtered excerpt for approval before a manual request. An automatic hover must never silently send that uncertain text. Offer a local hint to select the expression instead. This is the key safety boundary of the initial milestone, not a permanent limitation.

**Long-term goal.** Universal automatic hover for unfamiliar and custom languages is a long-term product goal. Explicit, reviewed selections are the first safe milestone, not a permanent replacement. Future classification, optional adapters and policy improvements must be able to make automatic hover safe for any eligible language without requiring a dedicated parser or installed language server. Safety decisions remain evidence- and policy-driven rather than tied permanently to a fixed list of language IDs. Preserve existing JavaScript and TypeScript behavior, keep multiple AI providers compatible, and keep cache, request limits and token accounting language-independent.

### What a user should experience

| Situation                                                           | Result                                                                                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Python without extensions, explicit selection of `sum(values)`      | Preview only the selected expression. Explain the possible call and qualify what `sum` resolves to. No invented type or import. |
| Same expression with matching symbol and signature information      | Describe the active parameter and local binding if supported. An unresponsive server must not prevent the first result.         |
| Rust with an unfinished statement elsewhere                         | Use an intact local target if independently safe. Omit uncertain structure.                                                     |
| Custom language, punctuation operator, no word range                | Use an explicit selection of the operator or expression. Never expand to the whole line or file automatically.                  |
| JS Mongoose `trim: false` next to a call to `name.trim()`           | Keep Babel’s distinction between a disabled setter and a string method, including existing example validation.                  |
| Excluded path, sensitive target, untrusted folder or a stale editor | Zero explanation requests. Silence automatic results. Give a fixed reason for an actionable explicit denial.                    |

## Findings in the preview

| Boundary                                                                                                                         | Current behavior and required change                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Manifest](../../package.json), [settings](../../src/configuration.ts), [activation](../../src/extension.ts)                     | Four activation events, the language setting’s enum and default, a second intersection in configuration, menu and shortcut conditions, status item and hover selectors all assume four IDs. Removing only the enum leaves most languages unreachable.                                                                                                                  |
| [Hover](../../src/hover/hoverProvider.ts), [service](../../src/hover/explanationService.ts)                                      | Hover and cursor lookup use a JS-like identifier expression. The service checks language membership and owns cancellation, authorization and selection priority. Keep one policy here for every entry point, including panel retry.                                                                                                                                    |
| [Extractor](../../src/context/contextExtractor.ts), [worker](../../src/context/worker.ts), [index](../../src/context/extract.ts) | A bounded snapshot goes to a local worker on revision change. Babel currently determines masking, selection complexity, scope and framework meaning. Automatic failures can collapse to undefined. Preserve the reason before deciding whether a fallback is permissible.                                                                                              |
| [Context](../../src/context/context.ts), [prompt](../../src/ai/prompt.ts), [response](../../src/ai/response.ts)                  | Meaning depends on the Babel module. The prompt has JS teaching rules and library validation looks for import-shaped evidence strings. External symbol descriptions must never acquire import authority by text matching.                                                                                                                                              |
| [Formatter](../../src/hover/markdownFormatter.ts), [panel](../../src/hover/panelView.ts)                                         | Unknown languages default to JavaScript headings and fences. Panel highlighting assumes JS tokens. Fix these before enabling more languages.                                                                                                                                                                                                                           |
| [Request manager](../../src/performance/requestManager.ts), [definition experiment](../../src/test/interactive.test.ts)          | Answer keys include the prompt, model identity, provider and optional selection but lack explicit schema, language and privacy-scope metadata. Reconfiguring creates a new service and can reset rolling quota state. The definition experiment demonstrates an external location but the production path sends only active-document evidence; preserve that boundary. |

## Proposed request path

1. Capture the active document, version, language ID, target offsets, mode, model ID, privacy policy revision and cancellation token. Keep URIs and document identities local.
2. Enforce the shared policy before reading surrounding text, asking language providers or looking up answers. Resolve one target. Reject changed or closed documents.
3. Obtain a local candidate. Prefer the existing Babel worker for its supported family. Otherwise use the parser-free extractor. Optional syntax and editor evidence may improve the candidate before a single deadline.
4. Validate, mask, rank, deduplicate and serialize evidence once. Request confirmation when needed. Freeze the resulting payload. Recheck the captured state at dispatch and before display.
5. Use the existing request manager, Copilot adapter and response validator. A late enrichment result never causes a second send or changes the displayed answer.

### Contract between contributors

The following internal types define the proposed handoff. Keep adapters private until the contract stabilizes.

```ts
type Span = { start: number; end: number }; // half-open UTF-16 offsets
type Fact = {
  origin: 'text' | 'babel' | 'editor' | 'tree-sitter';
  kind: 'role' | 'scope' | 'signature' | 'binding' | 'token' | 'import';
  span: Span;
  value: string;
};
type Outcome<T> =
  | { state: 'ok'; value: T }
  | { state: 'unavailable'; reason: 'unsupported' | 'syntax' | 'timeout' | 'worker' }
  | { state: 'blocked'; reason: 'policy' | 'sensitive' | 'masked' | 'limit' | 'target' }
  | { state: 'cancelled' };

type Candidate = {
  target: Span;
  mode: 'hover' | 'explicit' | 'walkthrough';
  coverage: 'classified' | 'uncertain';
  masks: readonly Span[];
  facts: readonly Fact[];
};
```

A local extractor returns a candidate containing a target, proposed masks, classification coverage, mode and facts. An editor adapter returns additional facts anchored to the active target. All candidates and facts are untrusted local inputs. Only a shared finalizer can create a sendable context. Keep raw ranges, provider objects, version keys, timings and consent state out of model JSON. Adapt the approved result to today’s `CodeContext` during migration. Move the meaning union and optional JS hints into a lightweight type module without a runtime parser import.

**Failure precedence.** Cancellation and policy denials end the request. An existing `sensitive`, `masked`, `document`, `limit` or invalid-target refusal is terminal, even if another adapter succeeds. Distinguish unsupported token shapes from policy denials explicitly. Only unavailable capabilities permit a less specific route. A missing Babel worker can offer a newly reviewed explicit selection, never an automatic raw-text retry. A malformed optional fact is discarded. If it signals a sensitive target, block the request. Neither transport errors nor invalid model output trigger re-extraction or another model call.

**Ownership.** A pure orchestrator in `src/context/` takes a bounded reader and returns `Outcome<Candidate>`. Keep JavaScript ASTs inside the worker. A VS Code bridge collects facts on the host. Only the finalizer can label an excerpt safe for automatic use. Require reviewed, complete lexical coverage of every included span from a trusted adapter, including the target. Unclassified spans stay excluded or manual-only. A provider can veto a send but cannot promote uncertain text. Use the same decision for hover, cursor, selection and retry. When Babel is disabled or absent, the four JS-family IDs also use the reviewed generic path. Retain the bundled parser by default during migration.

**Example handoff.** For an approved, parser-free Python selection the model-facing data could be as small as the following. The preview shows this data before sending. The answer should describe the assignment and call while allowing a locally defined `sum`.

```json
{
  "language": "python",
  "mode": "explicit",
  "symbol": "selection",
  "role": "selected code",
  "snippet": "total = sum(values)",
  "enclosing": [],
  "evidence": []
}
```

### Eligibility and upgrade behavior

- Use generic [onLanguage activation](https://code.visualstudio.com/api/references/activation-events#onLanguage) and lazy initialization. Scope [document selectors](https://code.visualstudio.com/api/references/vscode-api#DocumentSelector) by the existing file, untitled and vscode-remote schemes. Keep workspace trust, virtual workspace restrictions, path exclusions, protected basenames and model consent. Exclude output, diff history schemes, the extension’s own text views and notebook cells until reviewed. Evaluate actual documents again on command execution.
- Read only user-level settings. An absent language list means all eligible IDs. An explicit list stays an exact user restriction, including custom IDs. An empty list disables both modes. Invalid values fail closed. Remove the fixed enum. Derive a VS Code context key such as `hoverlearn.canExplain` for menu and keybinding visibility from the same predicate used by registration, status and commands. Never rely on the context key for authorization. Recheck when language, editor, profile or settings change.
- Fresh installations remain selection-only. An upgrade with automatic hover enabled must not broaden transmission. Require a new, user-level opt-in for automatic requests outside the previous scope. Preserve an explicit existing subset. Treat the four old IDs as migration data and Babel capability metadata only. Resolve shortcut conflicts in newly eligible editors before widening default bindings. Keep the command available if a shortcut is unavailable.
- Apply a user-only migration flag to existing auto-enabled profiles with no explicit list. Keep new languages manual-only until the user expands scope. A language ID can describe prose, logs or configuration. Do not infer consent from the ID or filename. Allow explicit reviewed requests under the same safeguards. Unknown text has no automatic raw excerpt path. Lazy-load the worker and avoid model requests during activation.

## Parser-free fallback

1. Explicit non-empty selections win. Otherwise ask `document.getWordRangeAtPosition` using the editor’s word definition. Reject whitespace, oversized or multiline inferred words, and positions outside the returned half-open range. Fall back to a bounded Unicode identifier scan on the current line. Preserve the existing JS resolver for its family. Never split a surrogate pair. Require selection for unsupported punctuation.
2. Preserve the 12,000-line and 262,144-UTF-16-unit document limits. Read only the selected range or word plus at most two adjacent lines per side, clipped to 512 units per side for local checks. Bound ranges before copying. Preserve line breaks and indentation. The parser-free prompt starts with **only** the explicit target. Adjacent text is for safety checks, never appended by default.
3. Check the target and local guard window with [privacyGuard](../../src/security/privacyGuard.ts). Reject detected secrets. Mask recognizable quoted spans, numbers and comment spans conservatively. Omit adjacent lines and reject an ambiguous open delimiter when a safe boundary cannot be established. An entirely masked selection stays blocked. Never assume that a line lacking delimiters is outside a heredoc, string or comment.
4. Without trusted coverage, require an explicit action and show the exact bounded, filtered data in a local plain-text preview. Include the destination and a warning that comment and literal detection is incomplete. Permit cancel or reselect. Approval applies to that payload and revision only. Never allow the preview to override a refusal. For known comments, literals and keywords respect existing opt-outs. When classification is unknown, automatic sends are disabled. A missing semantic token is not proof of code.
5. For a short target use a neutral role such as “selected expression”. For manual multiline or longer selections, use the walkthrough format without JS keyword heuristics. Unknown meaning remains unknown. Example code must match the document language or be omitted. Treat language IDs as untrusted metadata. Bound and escape display names, use validated fence IDs or plain text, and escape code in the panel. Never insert arbitrary selections into raw Markdown headings. Keep native IntelliSense, depth presets, copy, retry and text view behavior.

**Language-aware prompts and validation.** Name the active document language explicitly in the prompt and request terminology and examples in that language. Keep teaching hints neutral unless verified Babel facts authorize framework-specific guidance. Strip safe fences for any language, use language-neutral example labels instead of JavaScript comment markers, allow valid language syntax such as HTML tags in code examples with escaping, and apply JavaScript import, Mongoose and transformation validators only to verified JS/TS evidence. Keep the prompt and response schema independent of the model provider and compatible with language-independent token accounting.

**Useful without a grammar.** For an explicitly selected `total = sum(values)`, the model can explain the call and assignment from the selected expression. It cannot claim where `sum` was defined. For an ambiguous token under the mouse, return a local action hint only when the user enabled hovers and the target is otherwise eligible. Do not repeatedly prompt on mouse movement.

## Editor evidence without a language-server dependency

Use [VS Code provider commands](https://code.visualstudio.com/api/references/commands) on the extension host. Installed extensions may implement them directly or via a language server. Do not start servers, read their databases or require the Language Server Protocol. Test on 1.110.0 and stable. An empty result, missing command, failure or late response contributes no facts.

| Command                                                                                           | Retain                                                                                                                   | Discard or reject                                                                                                  |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `vscode.executeDocumentSymbolProvider`                                                            | Narrowest enclosing symbol kind and validated name. Handle hierarchical DocumentSymbol and flat SymbolInformation.       | Foreign URIs, invalid ranges, entire outlines, documentation and free-form detail.                                 |
| `vscode.executeDefinitionProvider`                                                                | A unique declaration within this document, from Location or LocationLink, with a safe masked declaration span.           | Every external URI by default, before opening it. Multiple incompatible hits mean ambiguous binding.               |
| `vscode.executeSignatureHelpProvider`                                                             | At a valid argument position, active parameter index and a bounded masked signature shape.                               | All overload dumps, default literal values, docs, Markdown and a guessed call position. No simulated typing.       |
| `vscode.provideDocumentRangeSemanticTokensLegend` and `vscode.provideDocumentRangeSemanticTokens` | Decode token deltas with the matching legend for the same revision. Keep intersecting kinds and relevant modifiers only. | Missing or mismatched legends, invalid indices, overlapping malformed ranges and unbounded full-document fallback. |

For a call argument, prefer signature help and a same-document definition. For an identifier, prefer definition and enclosing symbol. When token classification is the only missing fact, choose the range-token pair instead. Request a small range, validate delta arithmetic against document positions and reject any span outside the request. Cap inspected symbol records and nesting before walking children. Provider commands may still materialize large results on the host. Skip document-wide queries on hover until benchmarks justify them.

Never call `vscode.executeHoverProvider` from HoverLearn’s hover path. It can invoke HoverLearn recursively. Treat provider output as data and reject embedded instructions, links, control characters and paths. Normalize only known fields and reapply masking and sensitivity checks. A server may infer a type from another file. By default retain only a kind, shape or name independently anchored in the active document. Do not include external names, text or paths. Invoking another extension may trigger its own processing. Document that distinction and provide a user-level off switch before enabling enrichment.

**Merge order.** Safety vetoes always win. Preserve Babel’s verified local meaning and shadowing checks. Use exact same-document declarations and active signatures before enclosing symbol names, then token kinds, syntax shapes and finally lexical guesses. If two plausible bindings disagree, drop the disputed claim. Authorize JS framework claims only from the existing verified import path. Deduplicate by fact kind, anchor and normalized value. Use stable ordering independent of response arrival. Limit retained facts to five, each at most 180 UTF-16 units. Drop optional facts in reverse priority until the entire serialized context fits. Never silently truncate an explicit target.

## Performance, privacy and cache invariants

- Preserve the existing serialized context budget of 2,000 UTF-16 units by default, configurable from 300 to 8,000. Count JSON escaping and every new field. Apply the existing model token check to the completed prompt as well. Never buy more context with multiple requests.
- Keep explicit selection priority, 60 ms default hover dwell, 15 s default model timeout, rolling limit of 10 per minute per window, reserved explicit slot, backoff, cancellation and validated-answer caching. Share one request manager across languages, adapters, AI providers and configuration changes, keeping it outside service recreation. Avoid resetting quota on configuration, language or detail changes by keeping its rolling budget at window scope. Keep token counting and usage accounting language- and provider-independent.
- Proposed initial editor lookup budgets are 40 ms for hover within the dwell and 150 ms for explicit requests. Skip hover enrichment for zero dwell. Start at most two provider commands per target, selected by intent. A token legend and range pair consume both slots. Share pending work and cap outstanding commands per window at four. A timed-out command holds its slot until settlement. Skip further enrichment when saturated. Commands may lack physical cancellation. Stop waiting, discard late results and never publish or cache stale work. Measure before tuning these targets.
- Cache safe extraction separately from answers. Scope it to document identity, version, language, range, mode, masking settings, adapter version and policy revision. Invalidate when `languageId` changes even if the document version does not. Reuse a completed plan before doing provider work. Invalidate on edits, close, trust or settings changes, model changes, cache clear and source language changes. Expire optional provider facts after a short bounded lifetime, initially 30 seconds. Never keep a raw provider payload. Preserve the worker’s one-revision index and idle disposal.
- Retain the existing answer digest over provider, model, full prompt and local selection. Add explicit schema version, language ID, context fingerprint and privacy-scope key. Keep cache keys, request limits and token accounting provider-neutral and language-independent. A cache hit never bypasses eligibility or preview approval. Cancel on changed context and recheck immediately before a queued dispatch, including after rate-limit waits. A consumer cancelling a shared request must not cancel remaining consumers.
- Keep diagnostic fields limited to fixed strategy names, reason codes, durations, counts and size buckets. No source, symbol names, document identifiers, raw errors, prompts or model replies. Treat the panel’s original selection as local display data. Never serialize it implicitly in retry handlers.

## Future opt-in context beyond one file

Keep this work outside the universal rollout. Default to the current document and zero external reads. Later, add a separate explicit command with per-request confirmation, disabled for automatic hovers. Start with one definition, one hop and at most 300 units of masked declaration within the same total budget.

Before reading anything, reject ambiguous locations, another workspace root, another authority, non-file schemes, dependencies, generated files and sensitive paths. Require canonical containment under the same trusted local root. Apply exclusions to original and resolved paths. Reject symlinks and uncertain identity. Prefer a versioned open document. Otherwise bound file size and read only the declaration window with a safe reader. If safe identity or lexical boundaries cannot be confirmed, skip the read or omit the result.

Show the destination, local source labels and exact outgoing excerpt. Keep labels, URIs and filesystem paths out of the model request. Declining must send nothing. A separate current-file-only action can start over. Check every dependency version before dispatch and display. Disable caching for this mode until dependency invalidation and revocation are tested.

A later codebase experiment could rank a few symbol matches locally from user-selected roots using `vscode.executeWorkspaceSymbolProvider`. Require a nonempty specific query, cap candidates, allow the user to choose one and reuse the same disclosure flow. No repository crawl, background embedding service, bulk upload, automatic import traversal or workspace-wide fallback.

## Alternatives and release sequence

| Choice                                           | Decision and trade-off                                                                                                                                                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Remove the list and send surrounding lines       | Reject. It bypasses token masking and can disclose unrelated code.                                                                                                                                                                   |
| Require a language server or Tree-sitter grammar | Reject. Missing tools would recreate the compatibility barrier.                                                                                                                                                                      |
| Replace Babel wholesale                          | Reject. Existing inference and example validation require scope and framework evidence beyond syntax.                                                                                                                                |
| Optional Tree-sitter worker                      | Investigate independently. The [probe](0001-parser-probe.md) shows useful boundary detection and meaningful grammar costs. Require explicit review of grammar provenance, packaging, licenses and recovery behavior before adoption. |

1. **Characterize and isolate.** Freeze the JS/TS baseline, introduce typed outcomes behind the existing path and verify the Babel adapter. No public selector changes.
2. **Preview in a test host.** Build the generic extractor, conservative disclosure flow and neutral presentation independently. Exercise new languages behind a disabled experimental gate. No automatic expansion.
3. **Enable universal selection.** Remove hardcoded eligibility after privacy and regression gates pass. Keep automatic hover eligibility separate from safe automatic transmission, and preserve a rollout path to universal automatic hover for unfamiliar and custom languages as classification and optional evidence improve. Roll back via the gate without changing saved user lists.
4. **Add editor evidence gradually.** First test manual requests. Enable bounded hover enrichment only after timing and stale-result checks. Disable each enricher independently. Keep Babel first for JS/TS by default, with no required extra lookups.
5. **Evaluate deeper context.** Tree-sitter and cross-file work have separate approval gates. Neither blocks universal selection.

### Merge and rollout criteria

- Verified baseline on 2026-12-28 before production changes: `npm ci`, `npm run check` and `npm test` completed with **223 tests passing**. All 223 preview tests and 66 synthetic evaluations remain meaningful. Move outdated four-language UI assertions into compatibility tests. Preserve the JS/TS fixtures, masked payloads, mock call counts, prompt hints, imports, shadowing and validated example behavior. Compare exact baseline prompts when enrichment is off. Keep live Copilot testing user-initiated.
- Run a no-server matrix for Python, C, C++, Java, Rust, Go, C#, SQL, shell, HTML, CSS and an arbitrary custom ID. Include untitled files, CRLF, indentation, Unicode, incomplete input, operators, multiline strings, language-specific comments and literals, and false-positive secret guards. Check language-aware prompts, neutral fences and example labels, HTML-safe examples and non-JS highlighting. Assert the exact permitted payload and zero calls on denial, cancellation or stale state.
- Test provider absence, throwing, late delivery, conflicting answers, oversized responses, recursion and provider saturation with deterministic fake providers. Require no second generation, no external file reads and no raw evidence in diagnostics.
- Measure cold and warm p50/p95 separately over at least 100 synthetic requests per path with fixed model latency. Proposed gate for JS/TS with editor enrichment off is at most 10% or 2 ms additional p95 service time, whichever allowance is larger. Report host and toolchain. Use deterministic deadline assertions in CI instead of flaky wall-clock limits.
- Run `npm run check`, `npm test`, `npm run package` and `npm run test:vsix`. Verify the package allowlist and licenses. Test minimum and stable editors and obtain platform results through existing [Windows](https://github.com/shixamrawat/HoverLearn/issues/2), [Linux](https://github.com/shixamrawat/HoverLearn/issues/3) and [accessibility](https://github.com/shixamrawat/HoverLearn/issues/4) work.

### Decisions and remaining research questions

Approved on 2026-12-28:

- Explicit selections become universal first. Uncertain automatic targets return a local hint or reviewed selection, never a silent raw send.
- Existing automatic-hover consent stays scoped to the previous four IDs until a user-level opt-in; fresh profiles remain selection-only.
- Babel remains bundled and lazy for JavaScript/TypeScript parity. No grammar or language server is required for any other language.
- Universal automatic hover remains a long-term product goal beyond the initial reviewed-selection milestone.
- Language-aware prompts, validation, cache, request limits and token accounting remain provider- and language-independent.

Remaining research questions:

1. Which optional grammar, if any, earns a distribution trial? Choose from measured boundary improvements, package size and contributor demand.
2. When, if ever, should editor enrichment become default after latency and side-effect measurements? Keep it opt-in during evaluation because provider invocation can have side effects.
3. What threat model and consent language should govern a future one-definition cross-file opt-in?
