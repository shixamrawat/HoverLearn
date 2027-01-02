import * as vscode from 'vscode';
import type { Explanation } from '../ai/response';
import { formatExplanation } from './markdownFormatter';
import { WalkthroughPanel } from './panel';

const uri = vscode.Uri.from({ scheme: 'hoverlearn-demo', path: '/Bonus scores.js' });
const selector = { scheme: uri.scheme };
export const defaultShortcut = vscode.env.remoteName
  ? 'Control+Period on Mac or Ctrl+K then Shift+H on Windows/Linux'
  : process.platform === 'darwin'
    ? 'Control+Period'
    : 'Ctrl+K then Shift+H';

const intro = [
  '// HoverLearn  /  Offline demo',
  '// 1. Hover over filter and map to see how the scores change.',
  '// 2. Press your Explain Selection shortcut anywhere in this tab.',
  '//    Default: ' + defaultShortcut + '  (or right-click → Explain Selection)',
  '',
];
const code = [
  'const scores = [4, 7, 10];',
  'const bonus = scores',
  '  .filter(score => score >= 7)',
  '  .map(score => score + 1);',
];
const sample = [
  ...intro,
  ...code,
  '',
  '// What does bonus contain? Open the walkthrough to check.',
  '// To change your shortcut, run HoverLearn: Get Started.',
].join('\n');
const answer: Explanation = {
  library: '',
  context: '',
  explanation: 'The result is `[8, 11]`. Only scores of seven or more earn a bonus point.',
  sections: {
    flow: 'Start with 4, 7 and 10. Discard 4 because it is below 7. Add one point to each remaining score.',
    syntax: '`filter` chooses which scores to keep. `map` turns each kept score into a new value.',
    inputs:
      'The original scores are [4, 7, 10]. The intermediate array is [7, 10]. The final array is [8, 11].',
    effects: 'Both methods create new arrays. The original scores stay unchanged.',
  },
  example: '[6, 7, 8]\n  .filter(n => n >= 7)\n  .map(n => n + 1); // [8, 9]',
};

export function isDemo(doc: vscode.TextDocument | undefined) {
  return doc?.uri.toString() === uri.toString();
}

// This editor has no model or access to the source editor. Its command uses
// the same keyboard binding, formatter and walkthrough controls as real code.
export class OfflineDemo {
  private readonly panel = new WalkthroughPanel();
  private readonly registrations = vscode.Disposable.from(
    vscode.commands.registerCommand('hoverlearn.openSampleWalkthrough', async () => {
      this.explain(await vscode.workspace.openTextDocument(uri));
    }),
    vscode.workspace.registerTextDocumentContentProvider(uri.scheme, {
      provideTextDocumentContent: (resource) =>
        resource.toString() === uri.toString() ? sample : undefined,
    }),
    vscode.languages.registerCodeLensProvider(selector, {
      provideCodeLenses(doc) {
        if (!isDemo(doc)) return [];
        const range = doc.lineAt(intro.length).range;
        return [
          new vscode.CodeLens(range, {
            title: 'Open walkthrough',
            command: 'hoverlearn.openSampleWalkthrough',
          }),
          new vscode.CodeLens(range, { title: 'Continue setup', command: 'hoverlearn.getStarted' }),
        ];
      },
    }),
    vscode.languages.registerHoverProvider(selector, {
      provideHover(doc, pos) {
        if (!isDemo(doc) || pos.line < intro.length || pos.line >= intro.length + code.length)
          return;
        const range = doc.getWordRangeAtPosition(pos);
        if (!range || !pos.isBefore(range.end)) return;
        const symbol = doc.getText(range);
        if (symbol !== 'filter' && symbol !== 'map') return;
        const filter = symbol === 'filter';
        const text = formatExplanation(
          {
            language: 'javascript',
            symbol,
            role: 'Array method',
            snippet: symbol,
            enclosing: [],
            evidence: [],
          },
          {
            library: '',
            context: 'Array method',
            explanation: filter
              ? 'Keeps scores of 7 or more. The next step receives only 7 and 10.'
              : 'Adds one bonus point to each remaining score, creating a new array.',
            example: filter ? '[4, 7, 10] → [7, 10]' : '[7, 10] → [8, 11]',
          },
          'Offline demo',
        );
        return new vscode.Hover(text, range);
      },
    }),
  );
  explain(doc: vscode.TextDocument) {
    if (!isDemo(doc)) return;
    const range = new vscode.Range(
      doc.lineAt(intro.length).range.start,
      doc.lineAt(intro.length + code.length - 1).range.end,
    );
    this.panel.show(undefined, doc, range, answer);
  }
  dispose() {
    this.panel.dispose();
    this.registrations.dispose();
  }
}

export async function openDemo(showHint = true) {
  const doc = await vscode.workspace.openTextDocument(uri);
  const line = intro.length + 2;
  const position = new vscode.Position(line, doc.lineAt(line).text.indexOf('filter') + 1);
  const editor = await vscode.window.showTextDocument(doc, {
    preview: false,
    selection: new vscode.Range(position, position),
  });
  if (showHint && editor === vscode.window.activeTextEditor)
    await vscode.commands.executeCommand('editor.action.showHover');
}
