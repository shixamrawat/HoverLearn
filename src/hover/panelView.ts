import { presentation } from './languagePresentation';
import { randomBytes } from 'node:crypto';
import type { Explanation } from '../ai/response';

function escape(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
function prose(value: string) {
  return escape(value).replace(/`([^`]+)`/g, '<code>$1</code>');
}
// Highlight bounded JS/TS fragments without loading another parser in the panel.
function highlight(line: string) {
  const tokens = /\/\/.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|[\w$]+|[^\w$]/gu;
  return (line.match(tokens) ?? [])
    .map((word, i, all) => {
      const kind = word.startsWith('//')
        ? 'comment'
        : /^["'`]/.test(word)
          ? 'literal'
          : /^(function|return|let|const|var|class|new|async|await|throw|if|else|for|of|in|while|export|import|interface|type|extends|switch|case|try|catch|this|yield)$/.test(
                word,
              )
            ? 'keyword'
            : /^(true|false|null|undefined|\d+)$/.test(word)
              ? 'literal'
              : all[i + 1] === '(' && /^[\w$]/.test(word)
                ? 'call'
                : '';
      return kind ? '<span class="' + kind + '">' + escape(word) + '</span>' : escape(word);
    })
    .join('');
}

const style = /* CSS */ `
* {
  box-sizing: border-box;
}
body {
  margin: 0 auto;
  padding: 18px clamp(14px, 4vw, 32px) 32px;
  max-width: 790px;
  background: var(--vscode-editor-background);
  color: var(--vscode-editor-foreground);
  font: var(--vscode-font-size)/1.55 var(--vscode-font-family);
  overflow-wrap: anywhere;
}
header,
.row,
nav {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
header,
.row {
  justify-content: space-between;
}
header nav {
  max-width: 100%;
}
.tools{margin-top:10px}.tools button{overflow-wrap:anywhere;background:transparent;color:var(--vscode-textLink-foreground);padding:2px 4px}.tools button:hover{text-decoration:underline}
h1 {
  font-size: 1.32em;
  letter-spacing: -0.02em;
  margin: 0;
  font-weight: 600;
}
small {
  font-size: 0.95em;
}
small,
footer,
.line {
  color: var(--vscode-descriptionForeground);
}
button,
select {
  max-width: 100%;
  font: inherit;
  color: var(--vscode-button-secondaryForeground);
  background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-contrastBorder, transparent);
  border-radius: 4px;
  padding: 3px 9px;
  cursor: pointer;
  min-height: 28px;
}
button:hover {
  background: var(--vscode-button-secondaryHoverBackground);
}
select {
  color: var(--vscode-dropdown-foreground);
  background: var(--vscode-dropdown-background);
  border-color: var(--vscode-contrastBorder, var(--vscode-dropdown-border));
}
@media (max-width: 10em) {
  body {
    /* Leave room for the focus outline and its offset on both sides. */
    padding-inline: 6px;
  }
  button,
  select {
    padding-inline: 4px;
  }
}
:focus-visible {
  outline: 2px solid var(--vscode-focusBorder);
  outline-offset: 3px;
}
summary {
  cursor: pointer;
  list-style-position: inside;
  font-size: 1.06em;
  font-weight: 600;
  padding: 8px 0;
}
summary span {
  margin-left: 5px;
}
summary::marker {
  color: var(--vscode-descriptionForeground);
  font-size: 0.85em;
}
details {
  border-top: 1px solid var(--vscode-contrastBorder, var(--vscode-panel-border));
}
details[open] {
  padding-bottom: 10px;
}
p {
  margin: 0;
}
.overview {
  margin: 9px 0 14px;
  font-size: 1.08em;
}
.row {
  margin: 0 0 7px;
}
code,
pre {
  font: var(--vscode-editor-font-size)/1.55 var(--vscode-editor-font-family);
  tab-size: 2;
}
code {
  color: var(--vscode-textPreformat-foreground);
}
pre {
  padding: 11px 12px;
  margin: 0;
  background: var(--vscode-textCodeBlock-background);
  border: 1px solid var(--vscode-contrastBorder, var(--vscode-panel-border));
  border-radius: 5px;
  overflow: auto;
  max-height: 36vh;
}
.line {
  display: inline-block;
  text-align: right;
  min-width: 3ch;
  margin-right: 1.3em;
  user-select: none;
}
.keyword {
  color: var(--vscode-textLink-foreground);
}
.call {
  color: var(--vscode-symbolIcon-functionForeground);
}
.literal {
  color: var(--vscode-symbolIcon-stringForeground);
}
.comment {
  color: var(--vscode-descriptionForeground);
}
.vscode-high-contrast pre span,
.vscode-high-contrast-light pre span {
  color: inherit;
}
.keyword {
  font-weight: 600;
}
ol {
  margin: 0;
  padding: 0;
  list-style: none;
  counter-reset: step;
}
li {
  counter-increment: step;
  position: relative;
  padding: 1px 0 11px 36px;
}
li:last-child {
  padding-bottom: 3px;
}
li::before {
  content: counter(step);
  position: absolute;
  left: 0;
  top: 0;
  text-align: center;
  line-height: 22px;
  width: 22px;
  border-radius: 50%;
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border: 1px solid var(--vscode-contrastBorder, transparent);
  font-weight: 600;
}
li:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 11px;
  top: 25px;
  bottom: 1px;
  border-left: 1px solid var(--vscode-focusBorder);
}
dt {
  font-weight: 600;
  margin: 6px 0 2px;
}
dd,
dl {
  margin: 0;
}
footer {
  margin-top: 15px;
  font-size: 0.93em;
}
[role='status']:not(:empty) {
  padding: 8px 0;
  color: var(--vscode-textLink-foreground);
}
`;
const script = /* JavaScript */ `
const api = acquireVsCodeApi();
let id = document.body.dataset.id;
const depth = document.querySelector('select');
function setDepth(section) {
  section.open = Number(section.dataset.level) <= Number(depth.value);
}
function apply() {
  for (const section of document.querySelectorAll('details')) setDepth(section);
  api.setState({ depth: depth.value });
}
depth.value = api.getState()?.depth ?? '2';
apply();
depth.addEventListener('change', apply);
document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button) api.postMessage({ id, action: button.dataset.action });
});
function updateAnswer(answer) {
  // Only parse fragments from the same escaping renderer as the initial document.
  const parser = new DOMParser();
  for (const slot of document.querySelectorAll('[data-part]')) {
    const part = slot.dataset.part;
    const fresh = parser.parseFromString(answer[part], 'text/html').body;
    const current = slot.querySelector('details');
    const next = fresh.querySelector('details');
    if (!current || !next) {
      if (next) setDepth(next);
      slot.replaceChildren(...fresh.children);
    } else if (part === 'example') {
      // The copy button or the scrollable code itself may have focus.
      current.querySelector('small').replaceWith(next.querySelector('small'));
      current.querySelector('pre').replaceChildren(...next.querySelector('pre').childNodes);
    } else {
      // Keep the summary and the user's open/closed state.
      current.lastElementChild.replaceWith(next.lastElementChild);
    }
  }
}
window.addEventListener('message', ({ data }) => {
  if (data?.id !== id) return;
  if (data.answer) {
    updateAnswer(data.answer);
    id = document.body.dataset.id = data.nextId;
  }
  document.querySelector('[role=status]').textContent = data.text;
  const button = document.querySelector('#retry');
  if (!button) return;
  button.dataset.action = data.busy ? 'cancel' : 'retry';
  button.textContent = data.busy ? 'Cancel' : 'Retry';
  button.title = data.busy
    ? 'Cancel the current request'
    : 'Request a fresh answer from Copilot';
});
`;

const section = (title: string, content: string, level = 1) =>
  '<details data-level="' +
  level +
  '"><summary><span>' +
  title +
  '</span></summary>' +
  content +
  '</details>';

export function renderAnswer(answer: Explanation, language: string) {
  const renderLine = presentation(language).js ? highlight : escape;
  const parts = answer.sections!;
  const steps = parts.flow.split(/(?<=[.!?])\s+(?=[A-Z])/);
  const flow =
    steps.length > 1
      ? '<ol role="list">' + steps.map((s) => '<li>' + prose(s) + '</li>').join('') + '</ol>'
      : '<p>' + prose(parts.flow) + '</p>';
  const example = answer.example
    ? section(
        'Example',
        '<div class="row"><small>' +
          (answer.example.includes(' → ') || /^(?:\/\/ )?Input\n/.test(answer.example)
            ? 'Input → Output'
            : /^(?:\/\/ )?Before\n/.test(answer.example)
              ? 'Before → After'
              : 'Code') +
          '</small><button data-action="copyExample">Copy example</button></div><pre tabindex="0" aria-label="Example">' +
          answer.example.split('\n').map(renderLine).join('\n') +
          '</pre>',
      )
    : '';
  return {
    overview: '<p class="overview">' + prose(answer.explanation) + '</p>',
    flow: section('Execution flow', flow),
    syntax: parts.syntax && section('Syntax and concepts', '<p>' + prose(parts.syntax) + '</p>', 2),
    example,
    data:
      (parts.inputs || parts.effects) &&
      section(
        'Data and side effects',
        '<dl>' +
          (parts.inputs ? '<dt>Inputs and outputs</dt><dd>' + prose(parts.inputs) + '</dd>' : '') +
          (parts.effects ? '<dt>Side effects</dt><dd>' + prose(parts.effects) + '</dd>' : '') +
          '</dl>',
        2,
      ),
  };
}

export function renderPanel(
  id: string,
  code: string,
  start: number,
  language: string,
  answer: Explanation,
  provider: string,
  model = '',
  demo = false,
) {
  const nonce = randomBytes(18).toString('base64');
  const lines = code.replace(/\r?\n$/, '').split(/\r?\n/);
  const { js, label: languageLabel } = presentation(language);
  const renderLine = js ? highlight : escape;
  const selected = lines
    .map(
      (line, i) =>
        '<span class="line" aria-hidden="true">' + (start + i) + '</span>' + renderLine(line),
    )
    .join('\n');
  const label =
    lines.length === 1 ? 'Line ' + start : 'Lines ' + start + '–' + (start + lines.length - 1);
  const content = renderAnswer(answer, language);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>HoverLearn</title><style nonce="${nonce}">${style}</style></head>
 <body data-id="${escape(id)}"><header><h1>Walkthrough</h1><nav aria-label="Explanation controls">
 <select aria-label="Explanation depth" title="Change visible sections without a new request"><option value="0">Overview</option><option value="1">Guided</option><option value="2">Detailed</option></select>
 <button data-action="copyAnswer">Copy answer</button>${demo ? '' : '<button id="retry" title="Request a fresh answer from Copilot" data-action="retry">Retry</button>'}</nav></header>
 ${demo ? '<nav class="tools" aria-label="Demo"><strong>Offline demo</strong><button data-action="getStarted">Continue setup</button></nav>' : ` <nav class="tools" aria-label="AI settings"><button data-action="selectModel">Copilot model · ${escape(model || 'Choose')}</button></nav>`}
 <div role="status"  aria-live="polite"></div><div data-part="overview">${content.overview}</div>
 ${section('Selected code', '<div class="row"><small>' + escape(languageLabel) + ' · ' + label + '</small><button data-action="copyCode">Copy code</button></div><pre tabindex="0" aria-label="Selected code, ' + label + '">' + selected + '</pre>')}
 <div data-part="flow">${content.flow}</div>
 <div data-part="syntax">${content.syntax}</div>
 <div data-part="example">${content.example}</div>
 <div data-part="data">${content.data}</div>
 <footer>HoverLearn · ${escape(provider)} · ${demo ? 'Sample answer. No model request.' : 'Check AI explanations against your code.'}</footer>
 <script nonce="${nonce}">${script}</script></body></html>`;
}
