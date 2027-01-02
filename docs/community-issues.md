# Preview issue drafts

These historical drafts have already been filed. Check [live issues](https://github.com/shixamrawat/HoverLearn/issues) for scope and ownership before contributing. Use synthetic examples only. Report security concerns through [SECURITY.md](../SECURITY.md).

## Write a quick guide to installing in a named VS Code profile

Labels — `good first issue`, `documentation`

A terminal can report the default profile’s version while your project runs another version. Make this easy to diagnose without connecting to Copilot.

- [ ] In a temporary named profile, install the preview and run **HoverLearn: Diagnostics**. Compare the active version with `code --profile "PROFILE_NAME" --list-extensions --show-versions`.
- [ ] Add a short troubleshooting example using a fictional profile name, the expected version and **Developer: Reload Window**.
- [ ] Verify the steps on one desktop OS and report the VS Code version. Do not include local account names or paths.

## Verify native hovers and shortcuts on Windows

Labels — `good first issue`, `help wanted`

Install the preview in a temporary Windows VS Code profile. Record OS build, editor version, keyboard layout and display scaling. Use the [sample function](../README.md#try-it) without proprietary code.

- [ ] Confirm Ctrl+K then Shift+H invokes Explain Selection and Ctrl+. still opens Quick Fix.
- [ ] Check command placement and the native TypeScript tooltip. Report whether the selection survives dismissal.
- [ ] Attach a pass/fail table. Identify conflicting keybindings and mark any Copilot-dependent checks skipped if unavailable.

## Reproduce the Linux installation in a clean environment

Labels — `help wanted`, `documentation`

Run the [release checks](../RELEASE-CHECKS.md) on a Linux desktop. Record the distribution, architecture, editor version and Wayland or X11.

- [ ] Run the simulated suite and installed smoke test. Record results separately.
- [ ] Check the worker loads, the panel opens beside the source and Ctrl+K then Shift+H reaches the command.
- [ ] Submit missing prerequisite steps or a minimal reproduction for any failure. Exclude machine paths and raw logs.

## Check walkthrough navigation with a screen reader

Labels — `accessibility`, `help wanted`

Use NVDA, VoiceOver or Orca with the sample walkthrough. State the reader and version.

- [ ] Move from the source to the panel using only the keyboard. Record focus order and control names.
- [ ] Change depth, expand a section, copy code and return to the editor. Check status announcements and focus indicators.
- [ ] List each barrier with expected speech or focus, actual behavior and the key sequence.

## Distinguish a shadowed next callback from Express middleware

Labels — `good first issue`, `enhancement`

Add paired synthetic cases in `src/test/context.test.ts`. Start with Express middleware, then introduce a nested local callback named `next`.

- [ ] Confirm the outer call has middleware evidence and the inner one avoids the middleware claim.
- [ ] Assert on local classification or prompt evidence. Do not call a live model.
- [ ] Run `npm test` and include the two case names.

## Keep walkthrough controls usable in narrow editor groups

Labels — `enhancement`, `accessibility`

Check `src/hover/panelView.ts` with a long synthetic model name in a narrow split at 200% zoom.

- [ ] Document clipping or overflow before changing CSS.
- [ ] Ensure depth, copy, retry and model controls remain reachable with visible keyboard focus in light, dark and high contrast.
- [ ] Include sanitized before/after images and a panel regression test. Keep code scrolling inside its code block.

## Design consent and recovery for future provider support

Labels — `enhancement`, `help wanted`

Write a design proposal only. The preview remains Copilot-only.

- [ ] Diagram the destination shown to the user before sending, including local models on remote hosts.
- [ ] Specify behavior after cancellation, storage failure, revocation and restart. Reject silent fallback.
- [ ] Define simulated tests proving no code reaches an unapproved destination. Cover a failed cleanup after a saved choice changes.
