# Contributing to HoverLearn

Use a supported desktop VS Code, Node 24, npm and Python 3.9+. Run `npm ci`, then `npm run check` and `npm test`. F5 opens the development host.

Start with a failing regression using synthetic code. Keep model access behind the provider interface and simulate network calls. A parser change needs positive and negative cases for masking and scope. Test native UI changes with the keyboard and a high-contrast theme. Do not include customer code, access tokens or raw provider logs in reports.

Use Conventional Commits and follow [the project instructions](AGENTS.md). Include behavior changes, risk, verification and remaining manual checks in the review description. See [release verification](RELEASE-CHECKS.md) for installed tests and [security reporting](SECURITY.md) for sensitive findings.

## Starter tasks

See the [universal contribution map](docs/rfcs/0001-issues.md#issue-ownership-at-a-glance) for current ownership, priority, difficulty, dependencies and readiness. Coordinate with the active contributor on #9 (U01) before starting related work. The #5 regression has merged. See also the [preview contribution tasks](docs/community-issues.md) for steps and acceptance criteria.

For a first pull request, fork the repository, clone your fork and create a topic branch from main. Open the root folder in VS Code. Read the [request path](ARCHITECTURE.md) before editing. Run the checks above and include a short reproduction with your results. For package changes also run `npm run package` and `npm run test:vsix`.

- **Language rendering review (U06 / #14)** — Try the synthetic rendering fixtures in [PR #30](https://github.com/shixamrawat/HoverLearn/pull/30) on your platform and report any differences in labels or code fences.
- **Good first issue · Model preference** — Add a troubleshooting example for a stale preferred model ID. Show how to clear the setting and reconnect using synthetic names.
- **Good first issue · Keyboard navigation** — Document a keyboard-only walkthrough in RELEASE-CHECKS.md. Include focus order, retry and high-contrast checks with synthetic data.

## Before opening a pull request

Read the [code of conduct](CODE_OF_CONDUCT.md) and [roadmap](ROADMAP.md). For a larger change, describe the user problem in a feature request first. For a starter task, check existing issues and pull requests to avoid duplicating work. Include the OS and VS Code version you tested and call out any skipped checks. The maintainer handles release pushes. Only add a Codex trailer when Codex actually contributed.
