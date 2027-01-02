# Architecture and verification

HoverLearn is a desktop VS Code extension with a Node extension host and a lazily created worker. The extension manifest activates for any language or after startup and declares thirteen commands and user-level settings. A local webview presents longer answers. There is no HoverLearn backend or separate conversation.

## First use

The production extension offers setup once per profile. The Get Started command remains available after dismissal. VS Code owns the keybinding recorder, conflict display and profile overrides. The `hoverlearn-demo` document has its own read-only content, CodeLens actions and hover provider. Explain Selection routes this sample to a separate walkthrough panel without an explanation service. Retry and model selection are unavailable in this panel. The ordinary file policy rejects the demo scheme.

## Request path

1. `extension.ts` wires up the provider, language status, commands and native hover registration. It replaces registrations and releases stale work when configuration changes.
2. `hover/hoverProvider.ts` identifies a word under the pointer. A short explicit selection reuses the same service and briefly makes its result available to the native Show Hover action for that editor, document version and selection.
3. `hover/explanationService.ts` checks trust, document scheme, file eligibility, language, model access and cancellation. Edits or closure cancel outstanding work. A generation counter prevents late results after cache clears.
4. For languages outside the Babel adapter, `context/generic.ts` reads a bounded range. `security/finalize.ts` masks recognizable literals and comments and serializes only the filtered target and metadata. Hover returns a local hint by default. With separate identifier consent, `identifierContext` checks a single word and derives a tentative role from punctuation. A local prefix scan checks delimiters spanning more than the review window. `identifierPrompt` projects only the language ID, word and role into the prompt. The request uses normal automatic dwell, caching, cancellation and quota. Explicit requests require one-time review of that exact serialization before cache lookup, including on retry. The service checks the source selection, model and document again before dispatch. Language labels come from local VS Code contributions and stay out of the prompt.
5. For JavaScript, TypeScript and their React modes, `context/contextExtractor.ts` sends a bounded snapshot to a local worker on document change. `context/extract.ts` uses Babel syntax nodes and tokens to classify the target, mask literal values, identify enclosing calls or properties and gather scoped evidence. After a syntax error the parser can retry a complete prefix or mask an isolated unfinished declaration. It never parses an arbitrary selection outside its lexical boundaries. Explicit failures carry fixed remediation messages. The index covers one document. It does not resolve types across files.
6. `ai/prompt.ts` requests structured JSON. `ai/response.ts` validates prose before caching, checks library names against import evidence, and drops unsafe, oversized or copied examples. `performance/requestManager.ts` uses a digest of provider ID, model identity (Copilot ID and version), the full prompt including mode, and the original selection for explicit requests. Prompt, detail, language and contextual changes therefore change the key.
7. Cache hits skip the dwell delay. Concurrent identical misses share one provider request. Each consumer can cancel independently. The final cancellation, a timeout, a reset or disposal cancels the shared token. Copilot requests share a rolling allowance in the window with one reserved selection slot and a cooldown. Failed requests are never cached.
8. `ai/copilot.ts` consumes the official model response stream. `hover/markdownFormatter.ts` builds an untrusted native MarkdownString with escaped prose, short inline spans and a language-tagged example. The symbol comes from the editor. Ordinary signatures stay with IntelliSense. Native providers cannot inspect each other’s final rendered output, so a supported schema option type may still appear twice. The standard hover interface returns a completed response. Other IntelliSense providers run independently.

## Interactive requests

The existing `hoverlearn.enabled` option already controls automatic generation independently of explicit requests. Explicit work cancels pending automatic consumers and blocks new automatic sends during generation. It skips dwell and shares the same authorization, rolling quota and timeout. Repeating the same command while pending is ignored. A changed selection, editor, document or provider invalidates the previous request. A provider cooldown or exhausted rolling limit delays explicit sends under cancellable progress. Cancelled sends still count if they reached the provider.

The parser preserves selection line breaks and uses normal hover evidence for single identifiers. Multiple lines, blocks, control flow, functions, classes or snippets over 150 normalized characters trigger a walkthrough. The existing serialized budget applies to every mode. Excess context fails closed. The prompt requests five bounded text fields and one optional example. Missing or unsafe required fields trigger an explicit error and retry instead of a cached answer.

The service returns a validated walkthrough object for long selections. The default `WalkthroughPanel` reuses one editor beside the source. A local tokenizer colors bounded code, and ordered sentences form a connected sequence only for multi-step flows. Depth presets change disclosure state locally. The alternative [virtual document](https://code.visualstudio.com/api/extension-guides/virtual-documents) uses the same plain-text formatter as Copy answer. Native short answers keep the three-second selection handoff.

The panel denies resource access by default and permits only nonce-bound local styles and script. All variable text is escaped. A per-answer ID ties copy, retry and cancel messages to a host-owned snapshot. Retry checks the document version, skips the cached answer and keeps the usual validation, deduplication, cancellation and provider limits. On success, a visible panel updates the answer in place and announces “Explanation updated” through a polite live region. This preserves keyboard focus and the selected depth. Changing Copilot models disposes the panel.

## Local evidence and presentation

The worker indexes declarations by name. It resolves the closest visible binding at each use, follows short receiver chains and recognizes selected TypeScript annotations. `context/meaning.ts` distinguishes a schema's definition and options arguments, Express callback parameters, model queries, and array and string receivers. The optional `meaning` field is a short label within the existing context budget. A boolean `trimEnabled` comes from the hovered string option itself. Directly reassigned bindings lose their origin evidence. The syntax tree stays local. Computed names, reassignments, custom wrappers and cross-file types can remain ambiguous or misleading.

Prompt hints, example checks and the compact `structured-v4` heading share this label. For ambiguous calls, the header falls back to the document language and syntactic role. Model prose is still fallible. The native hover keeps the symbol and role together, followed by escaped prose, an optional labeled code block and a provider credit. There are no custom colors, controls or separators.

## Adaptive examples

The provider-independent prompt requests a nullable example. The supported shapes are `io` (input and output), `beforeAfter` (two states), and `code` (a snippet). Short pairs fit on one line. Longer values receive separate labels. The parser also accepts legacy string examples. Invalid examples are discarded independently of the explanation. HoverLearn uses the document language for native code highlighting and never evaluates generated snippets. Examples normally use one to five lines, with a maximum of seven lines of 54 characters each. Validation covers structure and selected behavioral checks, not general semantic correctness.

## Provider boundary

`AIProvider` exposes an identity, an explicit authorization action, a synchronous noninteractive model lookup, change notifications and disposal. `Model` exposes stable identity, a display name and cancellable generation. A provider must own discovery, consent, transport, its own settings and translation to `ExplanationError`. Provider changes invalidate the cache. The service never calls Copilot directly.

Copilot stores an exact model ID in extension global state only after an explicit confirmation request succeeds and the user chooses to remember it. Activation and model availability events can restore that model without a generation request. Unknown permission blocks restoration. Denial clears the saved model. VS Code remains responsible for authorizing each request.

Only `ai/copilot.ts` connects to a model. It requests `vendor: 'copilot'` through `vscode.lm.selectChatModels` and consumes `LanguageModelChat.sendRequest`. VS Code owns authentication. The saved choice uses a separate state key to prevent automatic restoration of an earlier preview’s model. The token count check only guards prompt size. It records no usage.

## Definition lookup experiment

A synthetic integration test uses `vscode.executeDefinitionProvider` to resolve an identifier in another document. Locations can point outside the workspace or into generated files, dependencies and excluded directories. Even a single signature can expose identifiers and requires separate trust and size checks. The production path stays within the active document. A future opt-in could restrict lookup to one same-workspace declaration with a masked signature, a short deadline and the same total context budget.

## Tests and latency

`npm test` uses the VS Code test CLI and Electron. The suites cover extraction, privacy, mocked Copilot access, cache and cancellation behavior, native selection results and coexistence with TypeScript IntelliSense. They neither authenticate to Copilot nor measure live model accuracy.

The latency suite runs six distinct TypeScript hovers twice per delay with `vscode.executeHoverProvider`. It logs `HOVER_TIMINGS_MS` for full provider dispatch and the HoverLearn handler. The first request includes parser startup. Repeats reuse the cache. The model simulator waits 180 ms per new request.

The phase records measure elapsed time in milliseconds. Context includes the worker round trip. AI time covers the shared model call through stream completion and excludes validation. Formatting covers Markdown construction. Total time runs from service entry through formatting and includes validation and remaining dwell. A cache hit still extracts context and formats the answer. Its total is the cache-hit latency. Concurrent callers observe the same model duration even if one arrived later.

The stable [HoverProvider](https://code.visualstudio.com/api/references/vscode-api#HoverProvider) returns one result or promise. VS Code controls merging, order and painting. Local IntelliSense may finish before a worker round trip, remaining HoverLearn dwell and streamed model response. There is no supported partial hover or refresh callback. HoverLearn shows status on a miss and never forces an automatic hover to reopen. Diagnostics measures time to the cache decision, not when pixels appear. One recent extraction is reusable with matching document revision, language and target options.

On VS Code 1.151.1 for macOS, six simulated misses at 60 ms dwell had median service time 242.31 ms and full dispatch 243.5 ms. With 120 ms dwell in the same run, dispatch took 304.5 ms. Median repeat service time at 60 ms was 0.18 ms and dispatch was 4.5 ms. Shorter dwell trades some cancellation time for quicker sends. A separate native Show Hover command probe measures command-to-provider entry and completion. Neither probe includes physical pointer dwell, painting or live Copilot latency.

## UI test scope

The host suite invokes native commands, inspects the default keybindings document and exercises editor selections, cancellation, virtual documents and the native hover provider. The [common shortcuts list](https://code.visualstudio.com/docs/reference/default-keybindings) complements the host platform check.

[VS Code Extension Tester](https://github.com/redhat-developer/vscode-extension-tester) offers Selenium page objects for editor selection and commands, with a matching ChromeDriver and version-specific locators. It could supplement these tests for visible interactions. Timing a transient hover across editor versions and pointer movement still requires a repeatability study. No driver or dependency was installed. Keep any future trial in a separate development project with a pinned editor, simulated responses and repeated warm and cold runs. Manually check actual shortcut delivery, pointer behavior, reading order and live responses.

## Packaging

`npm run package` runs the compiler and VSCE. The allowlist in `.vscodeignore` includes compiled runtime modules, documentation, icon and the Babel parser entry point, manifest and license. Babel's type-only dependencies, development tools, sources, tests and source maps stay out of the archive. Check `npx vsce ls` and repeat the isolated install test when upgrading the parser.

## Legacy hover investigation (0.2.2)

The affected window ran a named profile whose extension registry and Installed view both identified 0.1.0. The default profile registered 0.2.1. The 0.2.0 and 0.2.1 CLI installation records both targeted the default profile. The host reactivated on JavaScript after reload and still used the named profile. Each installed build matched its own archive and used `out/extension.js`. Only the 0.1.0 renderer contained the prominent legacy heading. Updating the affected profile and reloading its host addresses the mismatch.

The answer cache is in-memory and is discarded on reload. The saved Copilot model ID contains no answers. Version 0.2.1 rejected malformed model responses without rendering them. It had no legacy UI fallback. Version 0.2.2 sends failed validation through the same formatter with a fixed safe message and never caches malformed content. Diagnostics records the last completed response in the running host, including cache hits and validation failures, without storing source or generated text.

## Walkthrough controls

The panel dispatches copy, cancel, retry and Copilot model selection actions. Depth changes stay in the webview. The response parser normalizes overview and step aliases, string lists and multiline text before validation. Missing optional sections stay hidden.
