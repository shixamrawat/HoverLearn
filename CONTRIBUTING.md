# Contributing to HoverLearn

HoverLearn helps people read unfamiliar code without leaving the editor. A short explanation appears beside IntelliSense. Longer selections open a walkthrough. Read the [request path](ARCHITECTURE.md#request-path) to see where the extension filters code, calls Copilot and renders the answer.

## Starter tasks

Browse [good first issues](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22), [help wanted](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22) or the [roadmap](ROADMAP.md). Testing a clean install and reporting what happened can be a complete contribution.

1. Pick a child issue marked `owner: community` and `status: ready`. Check assignees, comments and linked pull requests. If someone has started, ask how you can help.
2. Comment with the part you want to cover, your platform if relevant and how you will verify it. For example, “I can check the Windows shortcut in a clean profile and report the keyboard layout and results.”
3. Leave blocked and maintainer-owned work to the maintainer. A research issue invites evidence or a proposal. Wait for explicit design approval before implementing it. For an unrelated larger change, open a feature request first.

## Run a source build

Fork the repository, clone your fork and branch from current `main`. The README also describes installing a release tag, which has different behavior. Use Git, Node.js 24, npm and desktop VS Code 1.110 or newer. Archive verification uses Python 3.9+.

```sh
git switch -c docs/my-change
npm ci
npm run check
npm test
```

Open the repository root in VS Code. Press F5 to launch **Run HoverLearn** in an Extension Development Host. The checks compile TypeScript, lint and verify formatting. Tests use simulated models in an isolated host. They need no Copilot account. See [build options](README.md#build-and-test-from-source) for choosing a test editor.

## Before opening a pull request

- Read the [code of conduct](CODE_OF_CONDUCT.md) and [project instructions](AGENTS.md). Use Conventional Commits and add the Codex trailer only when Codex contributed.
- Reproduce bugs with synthetic code. Test parser changes for masking and scope, including refusals. Check UI changes with a keyboard and a high-contrast theme. Keep live Copilot checks voluntary and separate.
- Run the checks above. If the package contents change, run `npm run package` and `npm run test:vsix`. See [release verification](RELEASE-CHECKS.md) for archive checks.
- Push your topic branch to your fork and open a PR against `shixamrawat/HoverLearn:main`. Link the issue, explain the behavior and risks, and list OS, editor version, results and skipped checks. Keep unrelated work separate.

Use [private reporting](SECURITY.md) for vulnerabilities. Never include private code, credentials or raw provider logs. Maintainers handle publication.
