# HoverLearn roadmap

[Version 1.3.0](https://github.com/shixamrawat/HoverLearn/releases/tag/v1.3.0) supports JavaScript and TypeScript only, including JSX and TSX. It uses GitHub Copilot through the VS Code Language Model API. The plans below have no promised release dates.

## Verified baseline

Before any production work, the 1.3.0 baseline was verified on 2026-12-28 with `npm ci`, `npm run check` and `npm test`: **223 tests passing** (Node 26.8.2, npm 11.19.1, macOS arm64). No production code changed. Re-run the checks before each change.

## Universal language support

Our goal is to explain code in any eligible text editor, including unfamiliar and custom programming languages with no dedicated parser or installed language server. **Universal automatic hover is a long-term product goal; selection-based explanations are the initial safe milestone, not a permanent replacement.** [RFC 0001](docs/rfcs/0001-universal-context.md) defines a parser-free starting point, optional evidence from VS Code and language servers, and continued lazy Babel support for JavaScript and TypeScript.

Preserve all existing JavaScript and TypeScript behavior, keep multiple AI providers compatible, and keep cache, request limits and token accounting language-independent. A privacy refusal always stops the request. Expanding language coverage must preserve existing choices about automatic transmission.

[Milestone](https://github.com/shixamrawat/HoverLearn/milestone/1) · [Ready tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22status%3A%20ready%22) · [Blocked tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22status%3A%20blocked%22) · [Maintainer tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22owner%3A%20maintainer%22) · [Community tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22owner%3A%20community%22) · [Scope and acceptance checks](docs/rfcs/0001-issues.md)

| Priority | Scope   | Completion goal                                                                                                         |
| -------- | ------- | ----------------------------------------------------------------------------------------------------------------------- |
| P0       | U01–U03 | Protect today’s behavior, define extraction outcomes and enforce shared privacy and size limits.                        |
| P1       | U04–U08 | Isolate Babel, support reviewed selections, render unfamiliar languages accurately and preserve existing hover consent. |
| P2       | U09–U12 | Add bounded editor evidence with safe fallback when providers are missing or slow.                                      |
| P3       | U13–U14 | Evaluate Tree-sitter and opt-in cross-file context separately. Research does not authorize runtime changes.             |

### Implementation status on 2026-12-28

The [typed extraction contract (U02)](https://github.com/shixamrawat/HoverLearn/pull/26) landed on main at `dd23506`. All 245 automated tests passed on macOS with VS Code 1.151.1. The 1.3.0 release has not changed.

- **Merged into main** — [U03 privacy and serialized size](https://github.com/shixamrawat/HoverLearn/pull/28), [U05 bounded range extraction](https://github.com/shixamrawat/HoverLearn/pull/29) and [U06 neutral rendering](https://github.com/shixamrawat/HoverLearn/pull/30). These changes leave activation and automatic transmission unchanged.
- **Next gates** — U04 needs the contributor’s [U01 regression comparisons](https://github.com/shixamrawat/HoverLearn/issues/9). U07 can now use the bounded reader and privacy finalizer for local review. U08 follows U01–U07 and must verify disclosure, cancellation, language-aware prompts and installed behavior before widening selection access.
- **Optional evidence** — U09 can be developed independently after U02. U10 and U11 need U09. U12 needs U08, U10 and U11. Keep lookups opt-in during evaluation and measure latency before enabling any hover enrichment.

### Ownership

- **Maintainer-led foundational work:** U02, U03, U04, U07, U08, U09 and U12. These define shared contracts, privacy and budget decisions, Babel isolation, consent and review behavior, provider isolation, and cache/request integration. The maintainer owns readiness labels and merges.
- **Community-delegable with maintainer review:** U05, U06, U10, U11, U13, U14, and verification/documentation issues #1–#4 and provider consent design #7.
- **Claimed work:** U01 (#9) is claimed by `@aayush-rajgupta`, and [#5](https://github.com/shixamrawat/HoverLearn/pull/25) by `@rahulagnihotri51` has merged. Coordinate on #9 before starting related work.

See the [issue ownership map](docs/rfcs/0001-issues.md#issue-ownership-at-a-glance) for priority, difficulty, dependencies, readiness and suitability for new contributors.

## How to join

Choose an unclaimed `status: ready` issue, check for an assignee, ownership label or linked pull request, and comment with your proposed scope. Do not duplicate claimed work on #9 (U01). The `level` label describes experience. Priority describes sequencing. A ready research task can run while a higher-priority implementation depends on another change.

- **Beginner** — Verification and documentation issues #1–#4 are good entry points. U01 is currently claimed.
- **Intermediate** — U10 and U11 cover editor evidence once U09 lands.
- **Advanced** — U02 defines shared contracts. U03, U04, U07–U09 and U12 involve privacy, parser isolation or integration and are maintainer-led. U13 and U14 are independent research proposals.

Maintainers should review the linked blockers after each merge. When every prerequisite is available on main, replace `status: blocked` with `status: ready`. If a prerequisite closes without a merge, confirm its replacement before changing status.

## Current preview improvements

- **Walkthrough accessibility** — Check screen-reader announcements, focus after retry and navigation at 200% zoom. Keep depth changes local.
- **Explanation quality** — Compare simulated fixtures with manually approved Copilot answers. Expand coverage of shadowed names and ambiguous method calls.

## Future exploration

- **Universal automatic hover** — Improve local classification and optional evidence so unfamiliar and custom languages can eventually use automatic hover safely without dedicated parsers or installed servers. Never widen automatic consent silently.
- **Multiple providers** — Keep provider contracts, cache, request limits and token accounting language-independent. Require explicit destination confirmation. Test failed changes, cleanup and restart before considering another service. Never fall back silently.
- **Local models** — Show where the extension host runs and verify offline operation, remote workspaces and model unloading.
- **Token tracking** — Keep counting and usage accounting language- and provider-independent. Distinguish counts reported by a model from estimates. Account for cancellations, retries and simultaneous windows without storing source.
- **Cost estimates** — Show dated pricing sources and mark unknown charges clearly. Avoid inferring Copilot billing from unrelated API prices.

Start with a [small contribution](CONTRIBUTING.md#starter-tasks).
