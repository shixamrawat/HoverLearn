# HoverLearn privacy

## First use and offline demo

HoverLearn stores a local flag in the profile so the welcome invitation appears once. The read-only demo uses bundled code and answers. It does not send a model request, access project files, or enable automatic hovers. VS Code handles recording shortcuts and saving any keybindings you confirm.

## When code leaves the editor

Automatic explanations start disabled. HoverLearn uses only GitHub Copilot models exposed by VS Code. VS Code handles sign-in and access. **Authorize GitHub Copilot** and **Select Copilot Model** can send a code-free confirmation prompt. Requests can consume quota or incur charges.

Once connected, **Explain Selection** explicitly requests an explanation of the selected code or the word at the cursor when nothing is selected. Choosing **Enable** also permits eligible hovers to send requests automatically in trusted workspaces. The automatic setting applies across projects. A hover provider can be invoked by VS Code or another extension for a visible document. The API does not reliably identify a physical mouse gesture. Use selection-only mode if you need direct control over each request.

## What is processed

- In the source build, explicit requests in languages without Babel support use a local review. Only the filtered selection or cursor word and its metadata (including the VS Code language ID) enter the explanation prompt. Nearby text helps detect sensitive content locally. The filter can miss unfamiliar comment and literal syntax. Check every page before approving. Each explicit request, including a retry or cache lookup, requires a separate approval.
- **Automatic Identifiers** is a separate user-level opt-in, off by default. With automatic hovers enabled, this permits a single hovered name, the VS Code language ID and an estimated role to be sent without a per-hover review in other language modes. The extension checks local text for sensitive patterns and can scan from the start of the size-limited document for open comments and literals. The surrounding text stays local. These checks are heuristic. Names may be confidential and a word in a string, comment or plain text may look like code. Only enable this for content you are allowed to share. Your path exclusions and language filter apply. Turning off **Automatic Identifiers** restores local hints in these modes.
- For JavaScript, JSX, TypeScript and TSX, a local worker parses a bounded snapshot of the current editor document. It never searches your repository, reads dependency files, follows imports, or executes source.
- For parser-backed requests, the model receives instructions, the language, symbol and syntactic role, a small code fragment or filtered selection, enclosing constructs, and relevant declaration or import evidence. A short label can describe the inferred use, such as an array method or schema option. Import evidence masks private module specifiers and retains selected framework and Node names. The default serialized context budget is 2,000 UTF-16 code units.
- HoverLearn does not attach files, repository contents, document URIs or absolute editor paths. A short expression can represent much of a tiny file. Explicit selections may cover all the code you selected.
- Comments and literal values are masked in normal snippets. Opting into hovers inside comments or strings allows a short text fragment around that target. Number literals are masked. Identifiers, structure, opted-in text, inferred behavior and library names can still disclose sensitive information.
- GitHub Copilot processes the request through the VS Code Language Model API. Account policies, model availability, charges, retention and handling are governed by GitHub and your organization. Review [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) and organizational policy before use.

## Safeguards and limitations

HoverLearn requires a trusted workspace, respects the user’s language filter, and skips many sensitive filenames and directories, including `.env` variants, credential files, private keys and common cloud credential directories. It rejects detected secrets, including common token patterns, credential assignments, private key headers and authenticated connection strings. Detection can miss secrets and can also reject safe code. Set `hoverlearn.excludedPaths` to block literal path segments in both modes. Paths are matched as presented by VS Code. Symlinks, alternate paths and untitled copies may evade the list. Keep automatic hovers off for sensitive work. Cancellation cannot recall a request that already reached a model.

The prompt marks code as untrusted. The model receives no tools. Responses appear as escaped text inside untrusted Markdown with HTML disabled. HoverLearn never runs generated code or edits your source. Model answers can be misleading. Verify them before acting.

## Storage and control

There is no extension telemetry or analytics service. Local diagnostics retain fixed error descriptions and the last completed response’s source category, validation result and phase durations in memory. They exclude source, prompts, generated answers and provider error bodies. VS Code and Copilot have their own logging and telemetry controls.

Explicit requests include the original selection in a local digest alongside the filtered prompt and mode. Only filtered context goes to the provider. One recent filtered result is reused for the same document revision and target until the extractor resets or goes idle.

The interactive panel shows your **original selection** locally, including values masked in the provider request. Close it before sharing your screen. Copy actions place the chosen text on your system clipboard. The panel cannot contact a provider or access credentials. Retry asks the extension host for a new filtered explanation. Changing depth or opening sections sends nothing. The panel stores only the depth preference in webview state. The optional text view is a virtual document accessible to other extensions. Clearing cached answers does not close open views.

Answers live in a per-window memory cache with hashed keys. Entries expire on lookup or eviction. One local parser worker retains the most recent document index until replaced, cleared, or idle for 60 seconds. **Clear Explanation Cache** cancels work and clears these resources. **Disable** turns off automatic hover requests. For Copilot, **Authorize & Remember** saves only the model ID in local extension global state for this profile. Restoration checks availability and model permission without sending a prompt. VS Code enforces consent on actual requests and may prompt again if access changes. **This Window Only** clears the saved model on successful connection. **Forget Authorization** disconnects the current window and removes the saved choice for future windows. To revoke access across sessions, use VS Code's language model permissions. User settings persist.

Upgrades leave old preview credentials, preferences and usage records untouched. This release never reads those connections or usage records. Use the previous build to forget its connection before upgrading and revoke unused keys at their issuer. A fresh Copilot authorization is required after upgrading from 1.2.0.

Report problems using [the private reporting guide](SECURITY.md).
