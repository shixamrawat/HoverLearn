# HoverLearn contributor instructions

- Keep the user's configured Git identity as primary author and committer. Never substitute a bot identity for either field.
- For every commit that Codex contributes to, use a meaningful Conventional Commit subject, followed by a blank line and this exact trailer at the end of the message.

  ```text
  Co-authored-by: Codex <267193182+codex@users.noreply.github.com>
  ```

- HoverLearn is intentionally a public open-source repository. Public visibility is expected and approved.
- Never commit API keys, credentials, private information, or sensitive local configuration. Review pending changes for secrets and personal data before committing. Keep changes atomic.
- Run relevant checks and tests before committing or submitting changes.
- Use feature branches and pull requests for production changes. Check the remote identity and privacy before pushing.
- Preserve contributor ownership. Check issue assignees, ownership labels and comments before starting; do not implement or substantially rewrite claimed issues without coordination.
- Push completed work to the public `shixamrawat/HoverLearn` repository under the user's standing authorization.
- After each push, verify the GitHub commit's primary author and committer and inspect the GitHub GraphQL `Commit.authors` list for login `codex`. Report any attribution mismatch honestly. A trailer alone does not prove GitHub account recognition.
- Do not force-push, amend published commits, rewrite pushed history, or publish to the Marketplace without explicit permission.
- Keep the OpenAI Codex development acknowledgment in the README.

## Engineering checks

Run `npm run check` and `npm test` before feature commits. Use simulated AI providers in automated tests. Keep live Copilot authorization user-initiated and distinguish manual verification from automated checks. For releases run `npm run package` and inspect the resulting VSIX, including the parser and its license.

## Branch protection and pull request workflow

These rules apply to all future tasks and coding sessions.

- The default branch (`main`) is protected. Never push directly to `main`, never force-push, and never rewrite or amend pushed history.
- Do all work on a dedicated feature or fix branch (e.g. `docs/...`, `feat/...`, `fix/...`) and open a pull request targeting `main`. Do not merge without explicit user approval.
- Respect all repository rulesets and branch protection requirements; do not attempt to bypass them.
- Before opening a pull request, run relevant checks and tests (`npm run check`, `npm test`) and keep changes atomic. Use simulated AI providers in automated tests; keep live Copilot authorization user-initiated.
- Keep the user's configured Git identity as primary author and committer. For every commit Codex contributes to, use a meaningful Conventional Commit subject followed by a blank line and the exact trailer:

  ```text
  Co-authored-by: Codex <267193182+codex@users.noreply.github.com>
  ```

- After pushing, verify the GitHub commit's primary author and committer and inspect the GraphQL `Commit.authors` list for login `codex`. Report any attribution mismatch honestly.
- Never commit API keys, credentials, private information, or sensitive local configuration. Do not publish to the Marketplace or force-push without explicit permission.
- Do not merge a pull request without explicit user approval.
