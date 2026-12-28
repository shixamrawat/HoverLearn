import { MarkdownString } from 'vscode';
import * as assert from 'node:assert/strict';
import { parseResponse } from '../ai/response';
import { formatExplanation } from '../hover/markdownFormatter';
import { extract, mongoose } from './context.test';

suite('Native hover presentation', () => {
  const schema = extract(mongoose, 'trim')!;
  const method = extract('const value = input.trim();', 'trim', {}, 'typescript')!;
  const valid = {
    library: 'mongoose',
    context: 'Schema option',
    explanation: 'Removes whitespace when `email` is assigned.',
    example: '" Shivam " → "Shivam"',
  };
  const render = (data: unknown, source = schema) =>
    formatExplanation(source, parseResponse(JSON.stringify(data), source), 'Copilot');
  test('orders native sections and preserves code spacing without styling a theme', () => {
    const md = render(valid);
    assert.equal(md.isTrusted, false);
    assert.equal(md.supportHtml, false);
    assert.match(
      md.value,
      /^`trim: boolean` · Mongoose · Schema option\n\nRemoves whitespace when `email` is assigned\./,
    );
    assert.ok(md.value.includes('```javascript\n" Shivam " → "Shivam"\n```'));
    assert.ok(md.value.endsWith('*HoverLearn · Copilot*'));
    assert.ok(!md.value.includes('&nbsp;'));
  });
  test('uses only local symbols, ignores guessed type and library and keeps TypeScript highlighting', () => {
    const md = render(
      {
        ...valid,
        symbol: 'spoof',
        type: 'boolean',
        context: 'String method',
        example: '" x ".trim() → "x"',
      },
      method,
    );
    assert.match(md.value, /^`trim` · TypeScript · Method or function call/);
    assert.match(md.value, /```typescript/);
    assert.doesNotMatch(md.value, /spoof|boolean|mongoose/i);
  });
  test('accepts fenced JSON, normalizes filler and removes unmatched ticks', () => {
    const answer = parseResponse(
      '```json\n' +
        JSON.stringify({
          ...valid,
          explanation: 'Sure! Explanation: Trims `strings` here.`',
          example: '`" a "` → `"a"`',
        }) +
        '\n```',
      schema,
    );
    const md = formatExplanation(schema, answer, 'Copilot');
    assert.ok(md.value.includes('Trims `strings` here.\n'));
    assert.ok(md.value.includes('" a " → "a"'));
    assert.doesNotMatch(md.value, /Sure|Explanation:|\\`/);
  });
  test('drops copied, overly wide and unsafe examples independently', () => {
    for (const example of [
      schema.snippet,
      'trim: true',
      'a'.repeat(55),
      'a\nb\nc\nd',
      '```\ncode\n```\n[run](command:evil)',
      '<img src=x>',
      42,
    ]) {
      const md = render({ ...valid, example });
      assert.doesNotMatch(md.value, /Example|command:|<img/);
      assert.match(md.value, /Removes whitespace/);
    }
  });
  test('rejects invalid, dangerous or oversized responses', () => {
    for (const raw of [
      'invalid',
      'null',
      '[]',
      '{}',
      '{"explanation":1}',
      ...[
        '',
        '[run](command:evil)',
        '![a](https://example.org)',
        '<b>unsafe</b>',
        'x'.repeat(65),
        'text '.repeat(110),
      ].map((explanation) => JSON.stringify({ explanation })),
    ]) {
      assert.throws(() => parseResponse(raw, schema), /invalid/);
    }
  });
  test('handles explicit selections without claiming a signature', () => {
    const md = render(
      { explanation: 'Returns a trimmed string.' },
      { ...method, role: 'selected code', symbol: 'selection' },
    );
    assert.match(md.value, /^`Selection`/);
    assert.doesNotMatch(md.value, /Example/);
  });
});

suite('Adaptive examples', () => {
  const schema = extract(mongoose, 'trim')!;
  const render = (example: unknown, source = schema) => {
    const answer = parseResponse(
      JSON.stringify({ explanation: 'Shows the effect here.', example }),
      source,
    );
    return formatExplanation(source, answer, 'Copilot').value;
  };
  test('quotes and meaningful whitespace survive an input/output pair', () => {
    const text = render({ kind: 'io', input: '"  A B  "', output: '"A B"' });
    assert.ok(text.includes('```javascript\n"  A B  " → "A B"\n```'));
  });
  test('validates Mongoose trim output while preserving unquoted padding and internal spaces', () => {
    assert.ok(
      render({ kind: 'io', input: ' Shivam Rawat ', output: 'Shivam Rawat' }).includes(
        '" Shivam Rawat " → "Shivam Rawat"',
      ),
    );
    assert.doesNotMatch(render({ kind: 'io', input: ' A B ', output: 'AB' }), /Example/);
  });
  test('before and after shows a populated reference in the returned object', () => {
    const query = extract(
      "import mongoose from 'mongoose'; const Book=mongoose.model('Book'); Book.find().populate('author');",
      'populate',
    )!;
    const text = render(
      {
        kind: 'beforeAfter',
        before: 'book.author // "u1"',
        after: 'book.author // { _id: "u1", name: "Mia" }',
      },
      query,
    );
    assert.ok(
      text.includes(
        '```javascript\n// Before\nbook.author // "u1"\n// After\nbook.author // { _id: "u1", name: "Mia" }\n```',
      ),
    );
  });
  test('longer pairs use separate lines without splitting values', () => {
    const text = render({
      kind: 'io',
      input: '"   a longer string with spaces   "',
      output: '"a longer string with spaces"',
    });
    assert.match(text, /\/\/ Input\n.*\n\/\/ Output\n/);
  });
  test('optional null or absent examples leave no empty example section', () => {
    const keyword = extract('const items = [];', 'const')!;
    for (const example of [null, undefined, '']) {
      const text = render(example, keyword);
      assert.doesNotMatch(text, /Example|```/);
      assert.match(text, /Shows the effect here\.\n\n\*HoverLearn · Copilot\*/);
    }
  });
  test('the document owns the highlighting language for typed snippets', () => {
    const ts = extract('const x: number = 1;', 'const', {}, 'typescript')!;
    const code =
      'const tags: string[] = [];\ntags.push("a"); // OK\n// tags = []; // Cannot reassign';
    const text = render({ kind: 'code', language: 'python', code }, ts);
    assert.ok(text.includes('```typescript\n' + code + '\n```'));
    assert.doesNotMatch(text, /python/);
  });
  test('allows five lines and a bounded extension for longer examples', () => {
    const js = extract('const data = {};', 'const')!;
    for (const count of [5, 6, 7, 8]) {
      const code = Array.from({ length: count }, (_, i) => 'items.push(' + i + ');').join('\n');
      assert.equal(render({ kind: 'code', code }, js).includes('**Example**'), count <= 7);
    }
  });
  test('bad optional fields, imports, schema echoes and unsafe payloads do not erase the explanation', () => {
    for (const example of [
      { kind: 'code', code: 'email: { type: String, trim: true }' },
      { kind: 'code', code: 'import m from "mongoose";' },
      { kind: 'beforeAfter', before: 'same', after: 'same' },
      { kind: 'io', input: '"abc"' },
      { kind: 'io', input: 'a', output: '[run](command:bad)' },
      { kind: 'code', code: '```\n<img src=x>\n```' },
      { kind: 'unknown', code: 'anything()' },
    ]) {
      const text = render(example);
      assert.match(text, /Shows the effect/);
      assert.doesNotMatch(text, /Example|command:|<img/);
    }
  });
});

suite('Compact, grounded hover', () => {
  test('ambiguous calls and ordinary keys resist unrelated framework labels', () => {
    for (const [source, word, library, context] of [
      ["import m from 'mongoose'; helper.populate(m);", 'populate', 'mongoose', 'Query method'],
      [
        "import m from 'mongoose'; const opts={timestamps:true,owner:m};",
        'timestamps',
        'mongoose',
        'Schema option',
      ],
      ["import express from 'express';next(express);", 'next', 'express', 'Middleware'],
    ] as const) {
      const ctx = extract(source, word)!;
      const answer = parseResponse(
        JSON.stringify({ library, context, explanation: 'The effect is unclear.' }),
        ctx,
      );
      const md = formatExplanation(ctx, answer, 'Copilot').value;
      assert.doesNotMatch(md, /Mongoose|Express|Schema option|Query method|Middleware/i);
      assert.doesNotMatch(md, /---|\n\n\n/);
    }
  });
  test('removes adjacent duplicate sentences and retains a distinct caveat', () => {
    const ctx = extract(mongoose, 'trim')!;
    const result = parseResponse(
      JSON.stringify({ explanation: 'Trims the value. Trims the value. Interior spaces stay.' }),
      ctx,
    );
    assert.equal(result.explanation, 'Trims the value. Interior spaces stay.');
  });
  test('preserves whitespace and rejects wrong string trim results', () => {
    const ctx = extract("const name=' x '.trim();", 'trim')!;
    const answer = (output: string) =>
      parseResponse(
        JSON.stringify({
          explanation: 'Returns a trimmed string.',
          example: { kind: 'io', input: ' A B ', output },
        }),
        ctx,
      );
    assert.equal(answer('AB').example, '');
    assert.equal(answer('A B').example, '" A B " → "A B"');
  });
});

suite('Disabled schema transformations', () => {
  test('a disabled setter cannot display an example of automatic trimming', () => {
    const ctx = extract(mongoose.replace('trim:true', 'trim:false'), 'trim')!;
    const response = parseResponse(
      JSON.stringify({
        explanation: 'Leaves surrounding spaces alone.',
        example: { kind: 'io', input: '" A "', output: '"A"' },
      }),
      ctx,
    );
    assert.equal(response.example, '');
    assert.equal(response.explanation, 'Leaves surrounding spaces alone.');
  });
});

suite('Release safeguards', () => {
  test('invalid trim results cannot bypass validation via other example shapes', () => {
    const ctx = extract(mongoose, 'trim')!;
    for (const example of [
      '" a b " → "ab"',
      { kind: 'beforeAfter', before: '" a b "', after: '"ab"' },
      { kind: 'code', code: '" a b ".trim() // "ab"' },
    ])
      assert.equal(
        parseResponse(JSON.stringify({ explanation: 'Trims.', example }), ctx).example,
        '',
      );
  });
  test('map preserves array length and simple doubling results', () => {
    const ctx = extract('const xs=[1,2]; xs.map(x => x * 2)', 'map')!;
    for (const output of ['[2]', '[1,2]', '[2,4]']) {
      const answer = parseResponse(
        JSON.stringify({
          explanation: 'Doubles.',
          example: { kind: 'io', input: '[1,2]', output },
        }),
        ctx,
      );
      assert.equal(Boolean(answer.example), output === '[2,4]');
    }
  });
  test('rejects sensitive model output', () =>
    assert.throws(() =>
      parseResponse('{"explanation":"Contact sample@example.org"}', extract(mongoose, 'trim')!),
    ));
});

suite('Language-neutral native rendering', () => {
  for (const [language, label, fence] of [
    ['python', 'Python', 'python'],
    ['rust', 'Rust', 'rust'],
    ['custom-id', 'custom-id', ''],
    ['javascript', 'JavaScript', 'javascript'],
    ['typescript', 'TypeScript', 'typescript'],
    ['javascriptreact', 'JavaScript', 'javascriptreact'],
    ['typescriptreact', 'TypeScript', 'typescriptreact'],
  ] as const) {
    test(language + ' labels and fences', () => {
      const source = {
        language,
        role: 'selected code',
        symbol: 'selection',
        evidence: [],
        enclosing: [],
        snippet: 'foo()',
      };
      const answer = parseResponse(
        JSON.stringify({
          explanation: 'Changes a value.',
          example: { kind: 'beforeAfter', before: 'value = 1', after: 'value = 2' },
        }),
        source,
      );
      const md = formatExplanation(source, answer, 'Demo');
      assert.ok(
        md.value.includes(' · ' + new MarkdownString().appendText(label).value + ' · '),
        md.value,
      );
      assert.ok(md.value.includes('```' + fence + '\n'));
      assert.equal(answer.example.startsWith('// Before'), /^(java|type)script/.test(language));
      assert.equal(md.isTrusted, false);
      assert.equal(md.supportHtml, false);
    });
  }
  test('untrusted language IDs, symbols and nested fences stay inert', () => {
    const md = formatExplanation(
      {
        language: 'x\n```<img>',
        role: 'identifier',
        symbol: 'x`[run](command:bad)',
        snippet: '',
        evidence: [],
        enclosing: [],
      },
      { library: '', context: '', explanation: 'Example.', example: '<b>text</b>\n```\nmore' },
      'Demo',
    );
    assert.match(md.value, /^`Selection` · Code/);
    assert.doesNotMatch(md.value, /command:|<img>/);
    assert.ok(md.value.includes('````\n<b>text</b>\n```\nmore\n````'));
  });
});
