# Changelog

## 1.4.0 — Release candidate

- Run **HoverLearn: Get Started** to try the offline demo, check your Explain Selection shortcut in VS Code or connect GitHub Copilot. Profiles with a remembered model skip the welcome prompt.
- Explore built-in hovers and a walkthrough in the read-only sample without authorizing Copilot or changing automatic hover settings.

- Explain selections in other VS Code language modes, including custom modes. Review the filtered excerpt before each request outside the JavaScript and TypeScript parser.
- Offer a separate opt-in for automatic identifier explanations in those modes. The request includes the word, language ID and estimated role. Existing profiles keep their previous automatic sharing scope.
- Keep keyboard focus in the walkthrough and announce successful retries.

## 1.3.0 — Copilot-only preview

- Use GitHub Copilot through the VS Code Language Model API for all explanations. Authorize again after upgrading.
- Keep native hovers, inline examples, selection walkthroughs, depth presets and Copilot model selection.
- Remove external connections, credential management, usage history, cost estimates and daily or monthly caps. The rolling request limit remains.
- Leave private preview data untouched. See the [upgrade instructions](README.md#upgrade-and-rollback).

## 1.2.0 — Historical private preview

- Walkthroughs accept numbered step lists and multiline text from more models. Missing optional sections stay hidden.
- Change providers or models from a walkthrough. Check plan charges before connecting.
- Inspect daily and monthly AI usage, set local request caps and reset history.

Beta feedback is especially useful for model response differences and keyboard navigation. Use synthetic examples. Pricing coverage is limited and simultaneous windows can undercount usage.

## 1.1.0 — Interactive walkthroughs

- Show longer explanations beside the editor in a reusable, theme-aware panel with highlighted source, original line references, execution steps and examples.
- Add local depth presets, collapsible sections, copy controls and cancellable retry. Keep compact hovers and an optional plain-text view.
- Restrict webview resources and messages, escape source and model content, and discard the panel on provider changes.

## 1.0.0 — Prepared for release

- Choose Copilot, Ollama, Gemini, Groq, OpenRouter, OpenAI or a compatible server. Discover models, test connections and save credentials through VS Code.
- Reserve request capacity for selections and show specific guidance for protected, oversized or incomplete targets.
- Respect loop and expression scopes, detect method overrides and recover valid code around some unfinished declarations.
- Mask numeric literals and private import paths, exclude user-defined paths and reject more misleading examples.
- Expand evaluation to 66 cases and add cross-platform verification, reproducible packaging and installed tests.

## 0.4.1 — 2026-12-27

- Added **HoverLearn: Customize Keyboard Shortcuts** to open the native shortcut editor filtered to HoverLearn.
- Changed the default Explain Selection shortcut on macOS to Control+Period (`Ctrl+.`). Windows and Linux keep Ctrl+K, then Shift+H.

## 0.4.0 — 2026-12-27

- Renamed the existing selection command to **Explain Selection** and added a configurable shortcut, cursor fallback and editor menu access.
- Added structured walkthroughs in native read-only tabs for larger selections. Short answers stay in the hover.
- Added cancellable progress, guarded retries, explicit request priority and separate cache identities.
- Reduced default automatic dwell from 120 to 60 ms, added status bar feedback and reused recent filtered context.
- Preserved JavaScript line breaks during selection masking. Expanded host and packaged extension checks.

## 0.3.0 — 2026-12-27

- Distinguished Mongoose options, schema fields and queries from similarly named properties and calls. Added local evidence for Express callbacks, string trimming, array mapping and Map constructors.
- Combined the symbol and context on one line and removed both separators. Kept native IntelliSense, highlighted examples and a short provider credit.
- Added phase timings to Diagnostics and 47 synthetic evaluation cases with a separate live grading guide.

- Added optional input/output examples, before/after comparisons and short syntax-highlighted snippets.
- Updated prompts to explain the practical effect and important nuances in context.
- Preserved significant string whitespace and filtered incomplete, repetitive or oversized examples independently from the explanation.

## 0.2.2 — 2026-12-27

- Added HoverLearn Diagnostics to identify running builds, profile installation mismatches and response handling.
- Routed malformed model replies through the structured formatter without caching them. Added live, cached and malformed response regression coverage for Mongoose `timestamps`.
- Documented profile-specific installation and reload checks.

## 0.2.1 — 2026-12-27

- Added opt-in Copilot model restoration across restarts and trusted windows in the same profile, with no generation requests during restoration.
- Added window-only authorization and a Forget Authorization command. VS Code retains control of model permissions.

## 0.2.0 — 2026-12-27

- Reorganized native hovers around a local symbol, context label, separator, short explanation, highlighted example and discreet provider footer.
- Added structured response validation before caching and kept generated HTML, links and commands disabled.
- Shortened prompts, preserved inline code and filtered copied or oversized examples.

## 0.1.0 — 2026-12-26

- Added native AI hover and selected-code explanations for JavaScript, TypeScript, JSX and TSX.
- Added explicit GitHub Copilot authorization and a provider-independent explanation service.
- Added local syntax analysis, scoped import evidence, secret filtering and safe Markdown rendering.
- Added configurable dwell time, request cancellation, deduplication, rate limits and expiring memory cache.
- Added automated Extension Development Host tests with simulated providers and latency measurements.
