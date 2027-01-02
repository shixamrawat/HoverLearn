# HoverLearn

**[1.3.0 public preview](https://github.com/shixamrawat/HoverLearn/releases/tag/v1.3.0)** · Desktop VS Code 1.110+ · [MIT](LICENSE) · [Roadmap](ROADMAP.md) · [Contribute](CONTRIBUTING.md)

HoverLearn explains code where you read it in VS Code. **The source build supports automatic hovers and reviewed selections across VS Code languages.** The published 1.3.0 preview covers JavaScript and TypeScript, including JSX and TSX. Hover over a symbol for a short explanation alongside IntelliSense, or select a function to read a walkthrough beside your code.

**Want to contribute?** [Good first issues](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22) · [Help wanted](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22) · [Active milestones](https://github.com/shixamrawat/HoverLearn/milestones) · [Local setup](#build-and-test-from-source)

![A Mongoose trim option explained with a whitespace example and native IntelliSense](resources/hover.png)

This native VS Code hover uses synthetic code and a simulated answer. The demo label identifies the test model.

**New to HoverLearn?** [Install the preview](#installation), [try a short function](#try-it) or [see how requests work](ARCHITECTURE.md#request-path).

## Try the offline demo (source build)

The first time HoverLearn starts in a trusted window, choose **Try Offline Demo**, **Choose Shortcut**, or **Not Now**. To come back later, run **HoverLearn: Get Started** from the Command Palette. Profiles with a remembered model skip the invitation.

1. In **Bonus scores.js**, hover over `filter` and `map` to see how each step changes the scores. The sample is read-only and uses built-in explanations. It works before Copilot authorization.
2. Press your **Explain Selection** shortcut anywhere in the sample to open the walkthrough. The default is **Control+Period** on Mac or **Ctrl+K, then Shift+H** on Windows and Linux. You can also click **Open walkthrough** above the code.
3. To choose different keys, select **Choose Shortcut**. In VS Code’s Keyboard Shortcuts editor, press Enter on **Explain Selection** and type your preferred combination. Check the existing commands shown before you save. Press Escape to cancel or Enter to confirm, then return to the sample and test the keys.
4. Select **Continue setup** to connect Copilot, choose when HoverLearn can send requests or open settings. Automatic hovers for your own files start off.

## Explain code in another language

Build from the current branch with `npm ci` and `npm run package`, then install the resulting VSIX. Set the editor’s language mode so the model gets the right language ID. HoverLearn also works with custom modes that have no parser or language server.

1. Authorize Copilot in a trusted window. Select an expression such as `total = sum(values)` in Python and run **HoverLearn: Explain Selection**. With no selection, the command uses the word at the cursor.
2. Review the destination and filtered code. Choose **Approve Once** to continue, or **Reselect** to change what you share. If a name is ambiguous, select the enclosing expression or function.
3. Short answers appear in a native hover. Select multiple lines for a walkthrough. Retry requires fresh approval.

### Automatic hover in any language mode

Run **HoverLearn: Enable Automatic Hovers for All Languages** once in the source build. Review the sharing notice and authorize Copilot if needed. Try hovering over `sum` in `total = sum(values)`. HoverLearn asks about `sum` as a possible call in the editor’s language. It does not send `total` or `values` with that request.

- JavaScript, JSX, TypeScript and TSX keep their existing Babel analysis. Other modes use the editor’s word boundaries and local punctuation. A name can have several meanings, so use **Explain Selection** for more context.
- This opt-in applies across trusted workspaces, including custom modes and plain text. Filters can miss private words inside unfamiliar comments or strings. Set `hoverlearn.languages` or `hoverlearn.excludedPaths` first if you need narrower coverage.
- Run **HoverLearn: Disable** to stop all automatic requests. Turn off **Automatic Identifiers** in user settings to keep only parser-backed automatic explanations. Existing profiles keep their previous sharing scope until you opt in.

## Installation

You need desktop VS Code 1.110 or newer. Explaining your own code requires GitHub Copilot access through VS Code. HoverLearn uses the VS Code Language Model API. No separate API key is required.

**[Download hoverlearn-1.3.0.vsix](https://github.com/shixamrawat/HoverLearn/releases/download/v1.3.0/hoverlearn-1.3.0.vsix)** and skip to [Get started](#get-started). A VSIX is the installer file for a VS Code extension. The [release notes](https://github.com/shixamrawat/HoverLearn/releases/tag/v1.3.0) include the SHA-256 checksum.

**Building the exact preview from source?** Install Git and Node.js 24 with npm. Open a terminal in the folder where you keep projects. Run these commands one at a time.

```sh
git clone --branch v1.3.0 https://github.com/shixamrawat/HoverLearn.git
cd HoverLearn
npm ci
npm run package
```

Look for `hoverlearn-1.3.0.vsix` in the HoverLearn folder. If the build fails, check `node --version` and confirm your terminal is in the folder containing `package.json`. No Marketplace installation is required.

## Get started

1. In desktop VS Code 1.110 or later, open Extensions → **…** → **Install from VSIX…** and choose `hoverlearn-1.3.0.vsix`.
2. Reload the window if prompted. Open a trusted project. In the window you plan to use, run **HoverLearn: Diagnostics** from the Command Palette (⇧⌘P on Mac or Ctrl+Shift+P on Windows and Linux). Confirm **Running version** shows **1.3.0**. If it differs, [check your profile](#troubleshooting).
3. Sign in to GitHub Copilot and open a JavaScript, JSX, TypeScript or TSX file. From the Command Palette, run **HoverLearn: Authorize GitHub Copilot**.
4. Choose **This Window Only** or **Authorize & Remember**. Pick a model if prompted and approve VS Code’s access request. Authorization sends a short code-free probe. Remembering a model stores its ID in the current profile.
5. Choose **Selection Only** when prompted. Select a function and run **HoverLearn: Explain Selection**. Run **HoverLearn: Enable** for automatic hovers.

Copilot requests can consume quota or incur charges. Only explain code you have permission to share. Read [Privacy](PRIVACY.md) before using real projects.

## Try it

Create a JavaScript file in a trusted scratch project. Paste this example and select the whole function. You do not need to run it.

```js
function activeNames(members) {
  return members.filter((member) => member.active).map((member) => member.name);
}
```

Right-click and choose **HoverLearn: Explain Selection**. Look for two steps in the walkthrough. First, `filter` keeps active members. Then `map` returns their names. Select just `filter` and run the command again for a short explanation. Actual wording varies.

If nothing appears, run **HoverLearn: Diagnostics** and check the running version, model and authorization status. See [troubleshooting](#troubleshooting) or the [preview release notes](docs/preview-1.3.0.md).

## Configure selection-only use

Run **HoverLearn: Open Settings** or add these example values to your User Settings JSON.

```json
{
  "hoverlearn.enabled": false,
  "hoverlearn.excludedPaths": ["private", "src/billing"],
  "hoverlearn.detailLevel": "balanced",
  "hoverlearn.walkthroughView": "panel"
}
```

## Known limitations

- Filtering can miss sensitive information. Masked literals can hide thresholds. Verify explanations against the code.
- Copilot availability depends on your account, organization and model access. There is no fallback service.
- The rolling request limit applies in one window. HoverLearn does not track tokens, costs or account-wide quotas.
- The maintainer verified short explanations and interactive walkthroughs with live Copilot on macOS. Automated tests simulate Copilot. Windows, Linux and screen-reader checks remain open. See the [release audit](docs/release-audit.md).

## What it explains

Consider a Mongoose schema with an email field.

```js
import { Schema } from 'mongoose';

const user = new Schema({
  email: { type: String, required: true, trim: true },
});
```

Hover over `trim`. A useful answer might look like this.

> `trim: boolean` · Mongoose · Schema option
>
> Removes leading and trailing whitespace when a string value is assigned.
>
> **Example**
>
> ```javascript
> " Shivam " → "Shivam"
> ```
>
> _HoverLearn · Copilot_

On `email.trim()` the target is a method call. HoverLearn sends different syntax and declaration evidence for each case. The example above illustrates the intended result. Actual answers vary and may be wrong. See the [Mongoose setter reference](<https://mongoosejs.com/docs/api/schemastring.html#SchemaString.prototype.trim()>).

The local parser checks how the name is used. For example, a field named `timestamps` in the schema definition and the `timestamps` option in the second argument do different jobs. HoverLearn also checks the receiver of `map()` and `populate()`, the constructor behind `new Map()`, and the callback that supplies Express `next`. When the implementation is unclear, the prompt asks the model to say so.

## When examples help

HoverLearn asks for one or two sentences on the effect of the code. A transformation can show input and output, a query can show how a result changes, and syntax can use a short highlighted snippet. Simple explanations can stand alone. The explanation and optional example come from one request. HoverLearn asks for synthetic data and never executes the example.

For example, when `populate("author")` finds a matching Mongoose document, the returned book can expose author details while the stored reference stays unchanged.

```javascript
// Before
book.author; // "u1"
// After
book.author; // { _id: "u1", name: "Mia" }
```

## Explain Selection

Select an expression, line, block, function or class. Right-click and choose **HoverLearn: Explain Selection**, use the Command Palette, or use the platform shortcut. With an empty selection, put the cursor on a word.

| Platform          | Default shortcut          |
| ----------------- | ------------------------- |
| macOS             | Control+Period (`Ctrl+.`) |
| Windows and Linux | Ctrl+K, then Shift+H      |

On Windows and Linux, `Ctrl+.` remains available for Quick Fix. Other extensions and user bindings may override these defaults.

Short answers use the native hover. Larger selections open one reusable **HoverLearn** panel beside your editor. Follow the numbered execution steps, compare the example with the highlighted selection and check inputs, outputs and side effects. Line numbers refer to the original selection.

![HoverLearn walkthrough with highlighted source, execution steps and an input and output example](resources/walkthrough.png)

The screenshot shows the compiled panel rendered in Chromium with simulated VS Code theme values and a sample answer. **Copilot model** opens the model picker. Changing models closes the current walkthrough.

Choose **Overview**, **Guided** or **Detailed** to change the visible sections without another model request. Expand individual sections with Enter or Space. Copy the original code, explanation or example separately. **Retry** sends the original selection again and can use provider quota. **Cancel** keeps the previous answer. After editing the source, run Explain Selection again.

For a read-only text tab, set `hoverlearn.walkthroughView` to `text`. The default is `panel`.

Focus stays in the source editor. Use **View: Focus Next Editor Group** to navigate to the explanation with the keyboard.

Use **Cancel** in the progress notification to stop. Changing the selection, editing the file or switching editors also cancels pending work. **Retry** uses the same unchanged target. A retry may wait for provider backoff or the rolling minute limit. If the selection exceeds the context budget, select a smaller section. Content is never silently split across multiple requests.

For selection-only use, turn off **HoverLearn: Enabled** (`hoverlearn.enabled`) or run **HoverLearn: Disable**. Standard IntelliSense remains available. For automatic explanations a status bar message appears on a cache miss while VS Code waits for the result. Reducing the extra dwell may send more requests as you move the pointer.

## Customize keyboard shortcuts

Run **HoverLearn: Customize Keyboard Shortcuts** in the Command Palette. VS Code opens its Keyboard Shortcuts editor filtered to HoverLearn. Right-click a command and choose **Change Keybinding** or **Add Keybinding**, press the desired keys and confirm with Enter. Check the editor for conflicts before confirming.

Choose **Remove Keybinding** to unbind a shortcut or **Reset Keybinding** to restore its default. VS Code stores overrides in the current profile. HoverLearn leaves them unchanged across updates.

## Copilot model choice

Run **HoverLearn: Select Copilot Model** to pick another model. This sends a fresh authorization probe. If you set `hoverlearn.preferredModel`, that setting still governs normal authorization and restoration. Clear it to keep using the picker. A remembered model must match the preference to restore on restart.

## Commands

All commands use the **HoverLearn** prefix.

| Command                                   | Behavior                                                                                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Get Started                               | Try the demo, choose a shortcut, connect Copilot or configure when explanations appear.                                                       |
| Try Offline Demo                          | Open a read-only example with built-in hovers and a walkthrough.                                                                              |
| Authorize GitHub Copilot                  | Connect through VS Code and choose whether to remember the model.                                                                             |
| Select Copilot Model                      | Pick a model offered by Copilot in this window.                                                                                               |
| Diagnostics                               | Show the running version, extension folder name, provider, model, authorization, formatter, response metadata and sanitized errors in Output. |
| Forget Authorization                      | Disconnect this window and remove the saved model. VS Code permissions remain unchanged.                                                      |
| Enable                                    | Turn on automatic hovers or start authorization if needed.                                                                                    |
| Enable Automatic Hovers for All Languages | Enable automatic explanations and allow identifier sharing after confirmation.                                                                |
| Disable                                   | Stop automatic requests and clear pending work. Explicit selections remain available while authorized.                                        |
| Explain Selection                         | Explain the selection or cursor symbol in a hover, panel or text tab.                                                                         |
| Clear Explanation Cache                   | Cancel work and release cached answers and local parsing state.                                                                               |
| Customize Keyboard Shortcuts              | Open the native Keyboard Shortcuts editor filtered to HoverLearn.                                                                             |
| Open Settings                             | Filter the Settings editor to HoverLearn.                                                                                                     |

## Settings

Search Settings for `@ext:shivamrawat.hoverlearn`. These are user-level settings. Prefix each key below with `hoverlearn.` in user settings JSON.

| Key                     | Default   | Purpose                                                                                                                              |
| ----------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `enabled`               | `false`   | Opt into automatic hovers in authorized windows.                                                                                     |
| `automaticIdentifiers`  | `false`   | Allow automatic identifier sharing outside parser-backed modes when `enabled` is also on.                                            |
| `excludedPaths`         | `[]`      | Block literal file or folder segments anywhere, ignoring case. For example, `["private", "src/billing", "client.ts"]`. No wildcards. |
| `languages`             | Unset     | Source build only. Restrict to exact VS Code language IDs. An empty or invalid list disables both modes.                             |
| `hoverDelay`            | `60`      | Additional wait in ms for uncached automatic requests, from 0 to 3,000.                                                              |
| `detailLevel`           | `concise` | Choose `concise`, `balanced` or `detailed`.                                                                                          |
| `preferredModel`        | Empty     | Choose when multiple Copilot models are available or set an exact model ID. Authorize again after changing this.                     |
| `cacheSize`             | `300`     | Up to 2,000 answers in memory. Zero disables answer caching.                                                                         |
| `cacheExpiration`       | `30`      | Lifetime in minutes, from 1 to 1,440.                                                                                                |
| `rateLimit`             | `10`      | Per window per rolling minute. One slot is reserved for selection. A limit of 1 disables new automatic requests.                     |
| `maxContextSize`        | `2000`    | Serialized code context in characters, from 300 to 8,000. Prompt instructions are additional.                                        |
| `walkthroughView`       | `panel`   | Use `text` for the plain-text walkthrough.                                                                                           |
| `requestTimeout`        | `15000`   | Model timeout in ms, from 1,000 to 60,000.                                                                                           |
| `includeKeywords`       | `true`    | Allow language keywords.                                                                                                             |
| `includeComments`       | `false`   | Allow a small comment excerpt when hovering a word inside it.                                                                        |
| `includeStringLiterals` | `false`   | Allow a fragment when hovering text inside a literal.                                                                                |

## Upgrade and rollback

Upgrading from a private preview? Disable automatic hovers and use **Forget Authorization** in that build first. Revoke obsolete keys at their issuer. The new version leaves previous connections and usage records untouched and requires fresh Copilot authorization. Existing user settings, including automatic hovers, persist.

Keep the prior VSIX. Install the new file in the same profile and reload the window. Verify **HoverLearn: Diagnostics**. Before downgrading, disable automatic hovers, run **Forget Authorization**, install the prior reviewed VSIX in the same profile and reload. Older builds may lack provider support or privacy fixes. Native shortcut overrides remain in the profile.

## Troubleshooting

- **Copilot access** — Verify GitHub sign-in and model access, then run **HoverLearn: Authorize GitHub Copilot**.

- **Protected target** — Check exclusions and the file type. Try a complete expression away from credentials. Masked literals alone cannot be explained. If unrelated syntax breaks recovery, finish open strings or blocks. Large selections must fit alongside context. Reduce the selection before raising the limit.

- **Legacy hover after an upgrade** — Run **HoverLearn: Diagnostics** in the affected window. Check the running version and formatter against the expected build. This build uses `structured-v4`. The Extensions view is profile-specific. For a named profile, use `code --profile "PROFILE_NAME" --install-extension ./hoverlearn-1.3.0.vsix --force` with the exact existing profile name, then run **Developer: Reload Window**. An unqualified CLI version check may report a different profile. If Diagnostics is missing, check the profile's installed version first.

- **No AI section** — check the language status indicator, authorization for this window, automatic hover setting, language filter, workspace trust, and VS Code's own `editor.hover.enabled`. Regular IntelliSense remains available independently.
- **No matching model** — clear `preferredModel`, check that Copilot is available to your account and organization, and authorize again. An unavailable preferred model never silently falls back.
- **Some symbols have no answer** — the parser skips unsafe context, incomplete syntax it cannot parse, oversized selections, files over 262,144 UTF-16 code units, and files over 12,000 lines. Start with a single complete expression. For short explicit answers, keep VS Code hovers enabled.
- **Slow or intermittent answers** — check **Output → HoverLearn**. Automatic failures stay quiet. Network and timeout failures trigger a short pause. A blocked model pauses new requests for a minute. Run **HoverLearn: Diagnostics** after a hover to see extraction, AI request, formatting and total time. A cache hit skips the AI request and the extra dwell. Debug logging records elapsed handler time. VS Code's initial hover delay, other providers and network time can all affect perceived latency.

## Build and test from source

Start from `main` for development. CI uses Node.js 24. Install npm, Git, desktop VS Code and Python 3.9+ for archive verification.

```sh
npm ci
npm run check
npm test
npm run package
npm run test:vsix
```

The check script compiles strict TypeScript, runs ESLint and checks Prettier formatting. Tests run in an isolated Extension Development Host with simulated models. The runner uses the standard VS Code installation on macOS, accepts `VSCODE_EXECUTABLE_PATH`, or downloads a test build. The package command creates the VSIX locally. The final command installs it into a temporary VS Code profile and checks activation, commands and the bundled parser.

Press F5 to launch **Run HoverLearn**. For optional manual Copilot verification, authorize and enable automatic hovers in that window, open the Mongoose example above, then compare `trim: true` with `' hello '.trim()`. Check that ordinary IntelliSense still appears, the explanation distinguishes a schema setter from a string method, and a repeated hover is fast. Try an Express route, a TypeScript declaration and selected code. Disable automatic explanations and confirm only standard hovers remain. Use synthetic examples.

The [evaluation dataset](evaluation/cases.json) contains 66 synthetic cases. See the [scoring guide](evaluation/README.md) for the separate, user-initiated live review. The dataset lives in the source repository.

See [Architecture and testing](ARCHITECTURE.md), [Privacy](PRIVACY.md) and the [Changelog](CHANGELOG.md).

## Contribute

For development, fork the repository and branch from `main`. The installation commands above check out the release tag. Try a [starter task](CONTRIBUTING.md#starter-tasks), read the [code of conduct](CODE_OF_CONDUCT.md) or [report a vulnerability privately](SECURITY.md).

## Credits and license

Created by Shivam Rawat with AI-assisted development by **OpenAI Codex**. Distributed under the [MIT License](LICENSE). The included Babel parser carries its own MIT license.
