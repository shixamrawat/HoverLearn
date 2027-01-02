# Release decisions

The [1.3.0 GitHub preview](docs/preview-1.3.0.md) uses Copilot and supports JavaScript and TypeScript, including JSX and TSX. Its [audit](docs/release-audit.md) records historical evidence. The public repository has advanced since that release. See the [changelog](CHANGELOG.md) and [upgrade notes](README.md#upgrade-and-rollback).

Track the 1.4.0 preview candidate in [Marketplace readiness](https://github.com/shixamrawat/HoverLearn/issues/44). Record the commit, version and VSIX digest alongside the [verification results](RELEASE-CHECKS.md). Publication is manual.

## Publication gates

- [ ] Confirm the private reporting route and check public support, privacy, license and screenshot links.
- [ ] Verify the final commit on Windows, Linux and macOS, including the minimum supported editor. Test native shortcuts, screen readers, clipboard, themes and rollback.
- [ ] Repeat the user-initiated Copilot check with a short explanation and an interactive walkthrough on the candidate.
- [ ] Separately verify cancellation, revocation, model selection, restart and [answer quality](evaluation/README.md) using synthetic code.
- [ ] For a separate Marketplace submission, verify ownership of publisher `shivamrawat`, ID availability, applicable terms and the rendered listing. Obtain separate approval for the exact reviewed VSIX.
