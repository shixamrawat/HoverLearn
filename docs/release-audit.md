# HoverLearn 1.3.0 release audit

**Historical snapshot for the 1.3.0 preview.** Branches, test results and open checks below describe that review. See [current release gates](../RELEASE.md) for the next candidate. No Marketplace upload or visibility change is part of this review.

## Live Copilot check

The maintainer manually verified real GitHub Copilot access, interactive walkthroughs and short explanations in 1.3.0 on macOS. The active window’s diagnostics confirmed the 1.3.0 install path after updating the named profile. All 25 installed runtime and parser files match the final package. Only the packaged README changed from the tested VSIX. These checks do not measure model accuracy across the evaluation dataset or validate permission restoration after a restart.

## Active code and package

- [Activation](../src/extension.ts) constructs the Copilot adapter directly. [Model discovery](../src/ai/copilot.ts) requests only the Copilot vendor. The single generation site calls VS Code’s LanguageModelChat.sendRequest for the user-initiated probe and explanations. The prompt size check can call countTokens. It does not accumulate usage.
- Removed the HTTP client, provider hub, custom setup, credential handling, provider picker, usage dashboard and daily and monthly caps. The 1.2.0 failed-secret-deletion switch bug has no active path. Do not treat the archived implementation as fixed.
- Reviewed runtime imports and request sites. The VSIX verifier checks the exact payload against source, checks the Copilot call site and rejects common direct network and credential APIs. This static check supplements code review. It cannot inspect GitHub’s own processing.
- A separate remembered-model key prevents startup from resuming an older preview’s connection. Existing automatic-hover settings persist. Old credentials and usage records may remain in the previous profile. Follow the [upgrade instructions](../README.md#upgrade-and-rollback).
- The only direct production dependency is the Babel parser. npm audit returned zero production findings and seven moderate development findings. Review upstream fixes before release.

## History and privacy

The original 24 development commits and subsequent preparation commits are preserved individually. A separate private archive and complete local bundles retain the original metadata and the historical multi-provider branch. The release repository has only main and no tags. The local git-filter-repo conversion replaces personal author and committer emails with the maintainer’s GitHub noreply identity. Compare raw commit messages, co-author trailers, timestamps, tree IDs and mapped parents before replacing the shared branch.

A local pattern and entropy scan covered historical blobs, paths, messages, identity metadata and documentation. Matches included synthetic fixtures, package metadata, loopback addresses and attribution. Reviewed the nine PNG revisions and SVG icon. No credible active secret was identified. This cannot exclude all sensitive data.

**Hold visibility changes until the shared history is verified.** The original commits expose a personal email. The owner's name and account remain intentional attribution. Before any approved history replacement, refresh backups, compare the final tip and check for intervening pushes. Recheck GitHub authors, branches, tags, pull requests and historical links after migration. Old clones and copies can still contain the original email.

## Development dependencies

The npm audit reports seven moderate package findings from three advisories. The affected paths run through VSCE, the VS Code test CLI, Mocha, c8 and test-exclude. They are absent from the runtime archive.

- [glob ignore patterns](https://github.com/advisories/GHSA-qxr8-q827-836c) and [minimatch pattern expansion](https://github.com/advisories/GHSA-g3hv-75wg-m249) concern resource exhaustion. Use trusted patterns and isolated, time-limited builds.
- [minimatch escaping](https://github.com/advisories/GHSA-c859-jr93-m5j4) concerns incorrect matching. Check archive paths and bytes independently against the expected payload.
- The affected dependency ranges resolve to glob 13.0.7 and minimatch 10.2.6. No patched versions were available in those majors at review. The suggested VSCE downgrade does not fix the full tree. Avoid forced overrides and check upstream compatibility again before release.

## Verification on macOS

- TypeScript, lint, formatting and the worker benchmark passed. Each of VS Code 1.151.1 and 1.110.0 passed 221 simulated tests. The two native hover checks also passed two additional runs on each host.
- Earlier failures on 1.110.0 affected Show Hover, while direct provider calls still worked. Moving focus to the sidebar and then testing separately with focus restored did not reproduce the issue. Each host now has separate workbench state. Tests focus the editor, clear the previous hover and distinguish missing dispatch from missing content without retries or relaxed assertions. The original cause remains unconfirmed.
- Both temporary installations passed command checks, interactive panel, selection walkthrough and native hover checks under light, dark and high contrast.
- Two builds with matching permissions produced 37 entries and SHA-256 `a5758f04d8f0924517af1da55241808a88aed98b33f394406eed321172941a67`. The verifier checked runtime code, manifest, parser, parser license and MIT license.
- Windows, Linux, live Copilot authorization and answer quality, screen readers and private reporting remain unverified. See [publication gates](../RELEASE.md#publication-gates).
