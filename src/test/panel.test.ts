import * as assert from 'node:assert/strict';
import { renderPanel } from '../hover/panelView';
import { parseResponse } from '../ai/response';
import { extract } from './context.test';

suite('Interactive panel rendering', () => {
  const source = 'function total(x){\n return x;\n}';
  const context = extract(source, source, { selection: true })!;
  const fields = {
    explanation: 'Returns the argument.',
    flow: 'Read the value. Return it.',
    syntax: 'Uses `return`.',
    inputs: 'A number.',
    effects: 'None.',
  };
  const render = () =>
    renderPanel(
      'id',
      source,
      17,
      'typescript',
      parseResponse(JSON.stringify(fields), context),
      'Demo',
    );
  test('semantic controls, theme colors and line numbers are present without an empty example', () => {
    const html = render();
    for (const part of [
      '<details',
      '<summary><span>Execution flow',
      '<ol role="list">',
      'aria-label="Explanation depth"',
      'role="status"',
      ':focus-visible',
      '--vscode-editor-background',
      '--vscode-contrastBorder',
      'Lines 17–19',
      'class="keyword"',
      '<code>return</code>',
      'data-action="retry"',
      'copyCode',
      'copyAnswer',
    ])
      assert.ok(html.includes(part), part);
    assert.doesNotMatch(html, /copyExample/);
  });
  test('escapes all dynamic content and isolates the trusted script with a fresh nonce', () => {
    const bad = '</script><img src=x onerror=alert(1)>';
    const html = renderPanel(
      bad,
      bad,
      1,
      bad,
      {
        library: '',
        context: '',
        explanation: bad,
        example: bad,
        sections: { ...fields, flow: bad, syntax: bad, inputs: bad, effects: bad },
      },
      bad,
    );
    assert.doesNotMatch(html, /<img|unsafe-inline|unsafe-eval|innerHTML|fetch\(/);
    assert.equal(html.match(/<script /g)?.length, 1);
    assert.match(html, /default-src 'none'/);
    const nonce = html.match(/script-src 'nonce-([^']+)/)![1]!;
    assert.ok(html.includes('<script nonce="' + nonce + '">'));
    assert.ok(!render().includes(nonce));
    for (const key of Object.keys(fields))
      assert.throws(() => parseResponse(JSON.stringify({ ...fields, [key]: bad }), context));
  });
  test('narrow walkthroughs leave room for focus and keep scrolling inside code', () => {
    const model = 'SyntheticModel'.repeat(6);
    const html = renderPanel(
      'id',
      source,
      17,
      'typescript',
      parseResponse(JSON.stringify(fields), context),
      'Demo',
      model,
    );
    assert.ok(html.includes(model));
    assert.match(html, /header nav\s*\{[^}]*max-width:\s*100%/);
    assert.match(html, /button,\s*select\s*\{[^}]*max-width:\s*100%/);
    assert.match(html, /@media\s*\(max-width:[^)]+\)\s*\{\s*body\s*\{[^}]*padding-inline:\s*6px/);
    assert.match(html, /pre\s*\{[^}]*overflow:\s*auto/);
  });
  test('single operations stay compact', () => {
    const html = renderPanel(
      'x',
      source,
      1,
      'javascript',
      parseResponse(JSON.stringify({ ...fields, flow: 'Return x.' }), context),
      'Demo',
    );
    assert.doesNotMatch(html, /<ol /);
  });
});

suite('Beta walkthrough compatibility', () => {
  const src = 'function add(a,b){return a+b}';
  const ctx = extract(src, src, { selection: true })!;
  test('recovers organized response variants without another request', () => {
    const raw = JSON.stringify({
      overview: 'Adds values.',
      steps: ['Read operands.', 'Return the sum.'],
      syntax: 'Uses +.\nReturns a value.',
      inputs: 'Two numbers.',
      sideEffects: 'None.',
    });
    const result = parseResponse('Here is the answer:\n```json\n' + raw + '\n```', ctx);
    assert.equal(result.sections?.flow, 'Read operands. Return the sum.');
    assert.equal(result.sections?.effects, 'None.');
  });
  test('accepts a safe flow and summary without fabricating missing fields', () => {
    const result = parseResponse('{"explanation":"Adds.","flow":"Return the sum."}', ctx);
    assert.equal(result.sections?.inputs, '');
    const html = renderPanel('id', src, 1, 'javascript', result, 'Demo');
    assert.doesNotMatch(html, /Syntax and concepts|Data and side effects/);
    assert.match(html, /selectModel/);
    assert.doesNotMatch(html, /selectProvider|data-action="usage"/);
  });
  test('keeps unsafe and truncated content out', () => {
    for (const raw of [
      '{"explanation":"Adds.",',
      '{"overview":"bad","steps":["command:evil"]}',
      '{"overview":"bad","flow":["ok",3]}',
    ])
      assert.throws(() => parseResponse(raw, ctx));
  });
});

suite('Language-neutral walkthrough', () => {
  test('escapes source and example without applying JS tokens or changing depth controls', () => {
    for (const language of ['html', 'python', 'rust', 'unlisted']) {
      const html = renderPanel(
        'id',
        'return <b>\nconst x',
        42,
        language,
        {
          library: '',
          context: '',
          explanation: 'Read it.',
          example: 'Before\n<b>text</b>\nAfter\nreturn x',
          sections: { flow: 'Read.', inputs: '', syntax: '', effects: '' },
        },
        'Demo',
      );
      assert.match(html, /Lines 42–43/);
      assert.match(html, /&lt;b&gt;text&lt;\/b&gt;/);
      assert.match(html, /Before → After/);
      assert.doesNotMatch(html, /<b>|class="keyword"|class="call"/);
      assert.match(html, /<select aria-label="Explanation depth".*Overview.*Guided.*Detailed/);
      assert.ok(html.includes("depth.addEventListener('change', apply)"));
    }
  });
});
