# HoverLearn roadmap

[Version 1.3.0](https://github.com/shixamrawat/HoverLearn/releases/tag/v1.3.0) supports JavaScript and TypeScript only, including JSX and TSX. It uses GitHub Copilot through the VS Code Language Model API. The plans below have no promised release dates.

## Where to contribute

- **P1 · [Marketplace readiness](https://github.com/shixamrawat/HoverLearn/issues/44)** — Help verify installs, native shortcuts, packaging, privacy and performance or prepare listing materials. [Milestone](https://github.com/shixamrawat/HoverLearn/milestone/2)
- **P2 · [Provider design](https://github.com/shixamrawat/HoverLearn/issues/7)** — Compare destinations and consent in [#54](https://github.com/shixamrawat/HoverLearn/issues/54). Copilot remains the only provider. [Milestone](https://github.com/shixamrawat/HoverLearn/milestone/3)
- **P3 · [Cross-file research](https://github.com/shixamrawat/HoverLearn/issues/22)** — Measure value and risk with synthetic workspaces in [#58](https://github.com/shixamrawat/HoverLearn/issues/58). Production context stays within the active document. [Milestone](https://github.com/shixamrawat/HoverLearn/milestone/4)

Research can proceed alongside release checks. Both proposals require maintainer approval before implementation. Neither is a prerequisite for publication. [How to claim a task](CONTRIBUTING.md#starter-tasks)

## Universal language support

Our goal is to explain code in any eligible text editor, including unfamiliar and custom programming languages with no dedicated parser or installed language server. The source build offers reviewed selections and optional automatic identifier explanations. Richer language-specific evidence remains a goal. [RFC 0001](docs/rfcs/0001-universal-context.md) defines a parser-free starting point, optional evidence from VS Code and language servers, and continued lazy Babel support for JavaScript and TypeScript.

Preserve all existing JavaScript and TypeScript behavior, keep the provider interface independent of language, and keep cache, request limits and token accounting language-independent. A privacy refusal always stops the request. Expanding language coverage must preserve existing choices about automatic transmission.

[Milestone](https://github.com/shixamrawat/HoverLearn/milestone/1) · [Ready tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22status%3A%20ready%22) · [Blocked tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22status%3A%20blocked%22) · [Maintainer tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22owner%3A%20maintainer%22) · [Community tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22owner%3A%20community%22) · [Scope and acceptance checks](docs/rfcs/0001-issues.md)

### Implementation status

Reviewed selections ([#40](https://github.com/shixamrawat/HoverLearn/pull/40)) and separately enabled automatic identifiers ([#41](https://github.com/shixamrawat/HoverLearn/pull/41)) have landed on `main`. The [screen-reader review](https://github.com/shixamrawat/HoverLearn/issues/4) led to a [Retry focus and announcement fix](https://github.com/shixamrawat/HoverLearn/pull/43).

The remaining language work includes Babel isolation, connecting optional evidence to request scheduling, and research on parser value and cross-file privacy. See the [RFC contribution map](docs/rfcs/0001-issues.md#issue-ownership-at-a-glance) for ownership. Maintainers review dependencies and update readiness labels after each merge.

## Future exploration

- **Universal automatic hover** — Improve local classification and optional evidence for the opt-in identifier path without requiring parsers or installed servers. Never widen automatic consent silently.
- **Multiple providers** — Keep provider contracts, cache, request limits and token accounting language-independent. Require explicit destination confirmation. Test failed changes, cleanup and restart before considering another service. Never fall back silently.
- **Local models** — Show where the extension host runs and verify offline operation, remote workspaces and model unloading.
- **Token tracking** — Keep counting and usage accounting language- and provider-independent. Distinguish counts reported by a model from estimates. Account for cancellations, retries and simultaneous windows without storing source.
- **Cost estimates** — Show dated pricing sources and mark unknown charges clearly. Avoid inferring Copilot billing from unrelated API prices.

Start with a [small contribution](CONTRIBUTING.md#starter-tasks).
