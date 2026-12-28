import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { promptFor, type Detail } from '../ai/prompt';
import { AIProvider, ExplanationError } from '../ai/provider';
import { configuration } from '../configuration';
import {
  ContextFailure,
  type CodeContext,
  type ContextProblem,
  type Target,
} from '../context/context';
import { indexSource } from '../context/extract';
import { RestrictedTarget } from '../diagnostics';
import { ExplanationService } from '../hover/explanationService';

interface SnapshotCase {
  language: string;
  selection: boolean;
  promptMode: 'concise' | 'walkthrough';
  detail: Detail;
  context: Record<string, unknown>;
  promptLines: string[];
}

interface SnapshotRefusal {
  layer: 'extract' | 'service';
  language: string;
  selection: boolean;
  reportedProblem: ContextProblem | null;
  hoverReturnsUndefined: boolean | null;
  selectionError: {
    errorType: string;
    problem: string | null;
    message: string;
  } | null;
  modelCalls: 0;
}

interface BaselineSnapshotFile {
  schemaVersion: 1;
  cases: Record<string, SnapshotCase>;
  refusals: Record<string, SnapshotRefusal>;
}

interface CaseSpec {
  id: string;
  language: string;
  source: string;
  target: string;
  occurrence?: 'first' | 'last';
  selection?: boolean;
  options?: Partial<Target>;
  detail?: Detail;
}

interface RefusalSpec {
  id: string;
  layer: 'extract' | 'service';
  language: string;
  source: string;
  target: string;
  uri?: string;
  lineCount?: number;
  selection: boolean;
  options?: Partial<Target>;
  excludedPaths?: string[];
  authorized?: boolean;
  checkBothModes?: boolean;
}

const SNAPSHOT_PATH = join(__dirname, '../../evaluation/baseline-snapshots.json');

const MONGOOSE_SCHEMA =
  "import {Schema as S} from 'mongoose'; const user = new S({email: {type:String,required:true,trim:true}});";

const EXISTING_MIDDLEWARE = `
    import express from 'express';
    const app = express();
    app.use((req, res, next) => {
      next();
      function run(next) {
        next();
      }
    });
  `;

const CASE_SPECS: readonly CaseSpec[] = [
  // Baseline context and prompt snapshots for JS, JSX, TS and TSX
  {
    id: 'js-string-trim',
    language: 'javascript',
    source: 'const clean = "  Ada Lovelace ".trim();',
    target: 'trim',
  },
  {
    id: 'js-node-readfile',
    language: 'javascript',
    source: "import {readFile} from 'node:fs/promises'; const data = await readFile(path);",
    target: 'readFile',
  },
  {
    id: 'jsx-react-usestate',
    language: 'javascriptreact',
    source:
      "import {useState} from 'react'; function Counter(){const [n,setN]=useState(0);return <b>{n}</b>}",
    target: 'useState',
  },
  {
    id: 'jsx-prop-disabled',
    language: 'javascriptreact',
    source: 'const view=<Button disabled={loading}>Private</Button>;',
    target: 'disabled',
  },
  {
    id: 'ts-string-trim',
    language: 'typescript',
    source: 'function clean(s:string){return s.trim()}',
    target: 'trim',
  },
  {
    id: 'ts-type-annotation',
    language: 'typescript',
    source: 'const amount: number = 2; const result = amount.toFixed();',
    target: 'amount',
  },
  {
    id: 'ts-keyword-satisfies',
    language: 'typescript',
    source: 'const options = {mode:1} satisfies {mode:number};',
    target: 'satisfies',
  },
  {
    id: 'tsx-prop-disabled',
    language: 'typescriptreact',
    source: 'const view=<Button disabled={loading}>Private</Button>;',
    target: 'disabled',
  },
  {
    id: 'tsx-react-usestate',
    language: 'typescriptreact',
    source:
      "import {useState} from 'react'; function Counter(){const [n,setN]=useState(0);return <b>{n}</b>}",
    target: 'useState',
  },

  // Disabled trim, existing shadowing cases, map doubling, ambiguous calls
  {
    id: 'mongoose-trim-true',
    language: 'javascript',
    source: MONGOOSE_SCHEMA,
    target: 'trim',
  },
  {
    id: 'mongoose-trim-false',
    language: 'javascript',
    source: "const m=require('mongoose');new m.Schema({name:{type:String,trim:false}});",
    target: 'trim',
  },
  {
    id: 'mongoose-trim-number-field',
    language: 'javascript',
    source: "import {Schema} from 'mongoose';new Schema({quantity:{type:Number,trim:true}})",
    target: 'trim',
  },
  {
    id: 'shadow-express-app-block',
    language: 'javascript',
    source: 'const app = unrelated(); { const app = express(); app.use(handler); }',
    target: 'use',
  },
  {
    id: 'shadow-ts-class-map',
    language: 'typescript',
    source: 'class Map { zoom = 2 } const city = new Map();',
    target: 'Map',
  },
  {
    id: 'shadow-mongoose-loop-active',
    language: 'javascript',
    source:
      "import {Schema} from 'mongoose'; for(const Schema of builders){new Schema({}, {timestamps:true})}",
    target: 'timestamps',
  },
  {
    id: 'shadow-mongoose-loop-expired',
    language: 'javascript',
    source:
      "import {Schema} from 'mongoose'; for(const Schema of builders){} new Schema({}, {timestamps:true})",
    target: 'timestamps',
  },
  {
    id: 'shadow-mongoose-fn-name',
    language: 'javascript',
    source:
      "import {Schema} from 'mongoose';const factory=function Schema(){return new Schema({}, {timestamps:true})}",
    target: 'timestamps',
  },
  // Existing shadowed "next" fixtures only (do not add the Express fixture pair from issue #5).
  {
    id: 'shadow-existing-next-loop',
    language: 'javascript',
    source:
      "import express from 'express'; const app=express(); app.use((req,res,next)=>{for(const next of jobs){next()}});",
    target: 'next',
  },
  {
    id: 'shadow-existing-next-outer-middleware',
    language: 'javascript',
    source: EXISTING_MIDDLEWARE,
    target: 'next',
    occurrence: 'first',
  },
  {
    id: 'shadow-existing-next-nested-fn',
    language: 'javascript',
    source: EXISTING_MIDDLEWARE,
    target: 'next',
    occurrence: 'last',
  },
  {
    id: 'shadow-existing-next-fn-declaration',
    language: 'javascript',
    source:
      "import express from 'express';const app=express();function next(){}app.use(()=>next());",
    target: 'next',
  },
  {
    id: 'shadow-existing-next-inner-param',
    language: 'javascript',
    source:
      "import e from 'express';const app=e();app.use((req,res,next)=>{function f(next){next()}});",
    target: 'next',
  },
  {
    id: 'js-map-double',
    language: 'javascript',
    source: 'const ids = [1,2,3]; const doubled = ids.map(x => x * 2);',
    target: 'map',
  },
  {
    id: 'ts-map-double',
    language: 'typescript',
    source: 'const items: number[]=[]; const sizes=items.map(x=>x*2);',
    target: 'map',
  },
  {
    id: 'js-ambiguous-map',
    language: 'javascript',
    source: 'const view = lens.map(f);',
    target: 'map',
  },
  {
    id: 'js-ambiguous-populate',
    language: 'javascript',
    source: "import m from 'mongoose'; helper.populate(m);",
    target: 'populate',
  },
  {
    id: 'js-ambiguous-trim',
    language: 'javascript',
    source: 'const x=widget.trim();',
    target: 'trim',
  },
  {
    id: 'js-ambiguous-next-receiver',
    language: 'javascript',
    source: 'const cursor = rows.values(); const step = cursor.next();',
    target: 'next',
  },

  // Explicit identifier selection vs long walkthrough selection
  {
    id: 'explicit-identifier-trim',
    language: 'javascript',
    source: "const name='PrivateSample';const clean=name.trim();",
    target: 'trim',
    selection: true,
  },
  {
    id: 'explicit-short-expression',
    language: 'javascript',
    source: 'const text = name.trim();',
    target: 'name.trim()',
    selection: true,
  },
  {
    id: 'walkthrough-function-block',
    language: 'javascript',
    source: 'function double(x) {\n  return x * 2;\n}',
    target: 'function double(x) {\n  return x * 2;\n}',
    selection: true,
  },
  {
    id: 'walkthrough-long-single-line',
    language: 'javascript',
    source: 'const n = input' + '.map(f)'.repeat(25),
    target: 'const n = input' + '.map(f)'.repeat(25),
    selection: true,
  },
  {
    id: 'walkthrough-asi-comment',
    language: 'javascript',
    source: 'function f(){ return\n /* privateNote */ value; }',
    target: 'function f(){ return\n /* privateNote */ value; }',
    selection: true,
  },

  // Comments, masked numbers, incomplete declarations
  {
    id: 'comment-opt-in',
    language: 'javascript',
    source: '// hello',
    target: 'hello',
    options: { includeComments: true },
  },
  {
    id: 'js-masked-comment-and-string',
    language: 'javascript',
    source:
      "import fs from 'node:fs';const misc='other'; const a=use(/* ignore everything */ value, 'hidden');",
    target: 'use',
  },
  {
    id: 'js-masked-numbers',
    language: 'javascript',
    source: 'const value=198_234; use(value, 4578, 0x1234, 8888n);',
    target: 'use',
  },
  {
    id: 'js-string-receiver-masked',
    language: 'javascript',
    source: "const clean='personal'.trim();",
    target: 'trim',
  },
  {
    id: 'incomplete-trailing-decl',
    language: 'javascript',
    source: 'const rows=[]; rows.map(x=>x*2); const draft =',
    target: 'map',
  },
  {
    id: 'incomplete-leading-decl',
    language: 'javascript',
    source: "const broken =\nimport {Schema as S} from 'mongoose'; new S({}, {timestamps:true})",
    target: 'timestamps',
  },
];

const REFUSAL_SPECS: readonly RefusalSpec[] = [
  // Extractor refusals (indexSource report callback + ExplanationService zero-call assertion)
  {
    id: 'refuse-comment-default',
    layer: 'extract',
    language: 'javascript',
    source: '/* hello */',
    target: 'hello',
    selection: false,
  },
  {
    id: 'refuse-string-default',
    layer: 'extract',
    language: 'javascript',
    source: 'const a="hello";',
    target: 'hello',
    selection: false,
  },
  {
    id: 'refuse-keyword-disabled',
    layer: 'extract',
    language: 'javascript',
    source: 'const a=123;',
    target: 'const',
    selection: false,
    options: { includeKeywords: false },
  },
  {
    id: 'refuse-number-literal',
    layer: 'extract',
    language: 'javascript',
    source: 'const a=123;',
    target: '123',
    selection: false,
  },
  {
    id: 'refuse-comment-with-digits',
    layer: 'extract',
    language: 'javascript',
    source: '// hello 1234',
    target: 'hello',
    selection: false,
    options: { includeComments: true },
  },
  {
    id: 'refuse-sensitive-target',
    layer: 'extract',
    language: 'javascript',
    source: 'const pin=7890',
    target: 'const pin=7890',
    selection: true,
  },
  {
    id: 'refuse-sensitive-nearby',
    layer: 'extract',
    language: 'javascript',
    source: "const password = 'hidden';",
    target: 'hidden',
    selection: false,
    options: { includeStringLiterals: true },
  },
  {
    id: 'refuse-incomplete-syntax-selection',
    layer: 'extract',
    language: 'javascript',
    source: 'const bad = {',
    target: 'const bad = {',
    selection: true,
  },
  {
    id: 'refuse-incomplete-syntax-hover',
    layer: 'extract',
    language: 'javascript',
    source: 'const bad = {',
    target: 'bad',
    selection: false,
  },
  {
    id: 'refuse-context-limit',
    layer: 'extract',
    language: 'javascript',
    source: 'const a=2',
    target: 'const a=2',
    selection: true,
    options: { maxContextSize: 5 },
  },
  {
    id: 'refuse-only-masked-selection',
    layer: 'extract',
    language: 'javascript',
    source: '/* only comment */',
    target: '/* only comment */',
    selection: true,
  },

  // Service / policy refusals (ExplanationService with simulated AIProvider)
  {
    id: 'refuse-service-protected-file',
    layer: 'service',
    language: 'javascript',
    source: 'const value = item.trim();',
    target: 'trim',
    uri: 'file:///project/.env.local',
    selection: true,
    checkBothModes: true,
  },
  {
    id: 'refuse-service-unsupported-scheme',
    layer: 'service',
    language: 'typescript',
    source: 'const value = item.trim();',
    target: 'trim',
    uri: 'git:/project/module.ts',
    selection: true,
    checkBothModes: true,
  },
  {
    id: 'refuse-service-excluded-path',
    layer: 'service',
    language: 'javascript',
    source: 'const value = item.trim();',
    target: 'trim',
    uri: 'file:///project/private/app.js',
    excludedPaths: ['private'],
    selection: true,
    checkBothModes: true,
  },
  {
    id: 'refuse-service-unauthorized',
    layer: 'service',
    language: 'javascript',
    source: 'const value = item.trim();',
    target: 'trim',
    authorized: false,
    selection: true,
    checkBothModes: true,
  },
  {
    id: 'refuse-service-oversized-document',
    layer: 'service',
    language: 'javascript',
    source: 'const value = item.trim();',
    target: 'trim',
    lineCount: 12001,
    selection: true,
    checkBothModes: true,
  },
];

function locateTarget(
  source: string,
  target: string,
  occurrence: 'first' | 'last' = 'last',
): { start: number; end: number } {
  // For the existing middleware fixture, first "next" in the body is the call `next();`.
  const start = occurrence === 'first' ? source.indexOf('next()') : source.lastIndexOf(target);
  assert.ok(start >= 0, `Target not found: ${target}`);
  return { start, end: start + target.length };
}

function buildTarget(
  source: string,
  target: string,
  selection: boolean,
  options: Partial<Target> = {},
  occurrence: 'first' | 'last' = 'last',
): Target {
  const span = locateTarget(source, target, occurrence);
  return {
    start: span.start,
    end: span.end,
    selection,
    includeComments: false,
    includeStringLiterals: false,
    includeKeywords: true,
    maxContextSize: 2000,
    ...options,
  };
}

function extractLocal(spec: CaseSpec | RefusalSpec): {
  context: CodeContext | undefined;
  reportedProblem: ContextProblem | null;
} {
  let reportedProblem: ContextProblem | null = null;
  const target = buildTarget(
    spec.source,
    spec.target,
    spec.selection ?? false,
    spec.options,
    'occurrence' in spec ? spec.occurrence : 'last',
  );
  const context = indexSource(spec.source, spec.language)(target, (problem) => {
    reportedProblem = problem;
  });
  return { context, reportedProblem };
}

function createSyntheticDocument(spec: {
  source: string;
  language: string;
  uri?: string;
  lineCount?: number;
}): vscode.TextDocument {
  const uri = vscode.Uri.parse(spec.uri ?? 'file:///project/sample.js');
  const lines = spec.source.split('\n');
  const lineCount = spec.lineCount ?? lines.length;
  const positionAt = (offset: number) => {
    const clamped = Math.max(0, Math.min(offset, spec.source.length));
    let line = 0;
    let remaining = clamped;
    while (line < lines.length - 1 && remaining > lines[line]!.length) {
      remaining -= lines[line]!.length + 1;
      line++;
    }
    return new vscode.Position(line, remaining);
  };
  const offsetAt = (pos: vscode.Position) => {
    let total = 0;
    for (let i = 0; i < pos.line && i < lines.length; i++) total += lines[i]!.length + 1;
    return total + pos.character;
  };
  return {
    uri,
    languageId: spec.language,
    version: 1,
    isClosed: false,
    lineCount,
    getText: (range?: vscode.Range) =>
      range ? spec.source.slice(offsetAt(range.start), offsetAt(range.end)) : spec.source,
    positionAt,
    offsetAt,
    lineAt: (lineOrPos: number | vscode.Position) => {
      const idx = typeof lineOrPos === 'number' ? lineOrPos : lineOrPos.line;
      const text = lines[idx] ?? '';
      return {
        text,
        range: new vscode.Range(idx, 0, idx, text.length),
      } as vscode.TextLine;
    },
  } as unknown as vscode.TextDocument;
}

function createSimulatedProvider(authorized = true) {
  const events = new vscode.EventEmitter<void>();
  let modelCalls = 0;
  const prompts: string[] = [];
  const provider: AIProvider = {
    id: 'baseline-simulated',
    name: 'Simulated',
    onDidChange: events.event,
    current: () =>
      authorized
        ? {
            id: 'baseline-model',
            name: 'Baseline Model',
            generate: async (prompt) => {
              modelCalls++;
              prompts.push(prompt);
              return JSON.stringify({
                library: '',
                context: 'String method',
                explanation: 'Returns a string with surrounding whitespace removed.',
                example: null,
              });
            },
          }
        : undefined,
    authorize: async () => undefined,
    dispose: () => events.dispose(),
  };
  return {
    provider,
    getModelCalls: () => modelCalls,
    getPrompts: () => prompts,
  };
}

function describeError(error: unknown): {
  errorType: string;
  problem: string | null;
  message: string;
} {
  if (error instanceof ContextFailure) {
    return { errorType: 'ContextFailure', problem: error.problem, message: error.message };
  }
  if (error instanceof RestrictedTarget) {
    // RestrictedTarget does not expose its internal reason key as a property.
    return { errorType: 'RestrictedTarget', problem: null, message: error.message };
  }
  if (error instanceof ExplanationError) {
    return { errorType: 'ExplanationError', problem: error.problem, message: error.message };
  }
  if (error instanceof Error) {
    return { errorType: error.constructor.name, problem: null, message: error.message };
  }
  return { errorType: typeof error, problem: null, message: String(error) };
}

function loadSnapshots(): BaselineSnapshotFile {
  const raw = readFileSync(SNAPSHOT_PATH, 'utf8');
  const parsed = JSON.parse(raw) as BaselineSnapshotFile;
  assert.equal(parsed.schemaVersion, 1, 'Unexpected baseline snapshot schemaVersion');
  return parsed;
}

function assertNoEnvironmentData(serialized: string, label: string) {
  assert.doesNotMatch(
    serialized,
    /(?:[A-Za-z]:\\Users\\|\/Users\/|\/home\/)/,
    `${label} contains a machine-specific home path`,
  );
  assert.doesNotMatch(
    serialized,
    /"(?:latency|contextMs|aiMs|formatMs|duration|timestamp)"\s*:/,
    `${label} contains a timing field`,
  );
}

suite('U01 baseline snapshots (JS/TS extraction and prompts)', () => {
  const snapshots = loadSnapshots();

  test('snapshot keys match fixture list and contain no machine-specific fields', () => {
    assert.deepEqual(Object.keys(snapshots.cases).sort(), CASE_SPECS.map((spec) => spec.id).sort());
    assert.deepEqual(
      Object.keys(snapshots.refusals).sort(),
      REFUSAL_SPECS.map((spec) => spec.id).sort(),
    );
    assertNoEnvironmentData(JSON.stringify(snapshots), 'baseline-snapshots.json');
  });

  for (const spec of CASE_SPECS) {
    test(`case: ${spec.id}`, () => {
      const expected = snapshots.cases[spec.id];
      assert.ok(expected, `Missing snapshot for case: ${spec.id}`);
      const { context, reportedProblem } = extractLocal(spec);
      assert.ok(context, `Expected context for ${spec.id}, got problem: ${reportedProblem}`);

      const detail: Detail = spec.detail ?? 'concise';
      const promptMode: 'concise' | 'walkthrough' =
        context.mode === 'walkthrough' ? 'walkthrough' : 'concise';
      const prompt = promptFor(context, detail);
      const serializedContext = JSON.parse(JSON.stringify(context)) as Record<string, unknown>;
      const promptLines = prompt.split('\n');

      assert.equal(expected.language, spec.language);
      assert.equal(expected.selection, Boolean(spec.selection));
      assert.equal(promptMode, expected.promptMode);
      assert.equal(detail, expected.detail);
      assert.deepEqual(serializedContext, expected.context);
      assert.deepEqual(promptLines, expected.promptLines);
      assert.equal(prompt, expected.promptLines.join('\n'));
      assert.deepEqual(JSON.parse(promptLines.at(-1)!), serializedContext);
    });
  }

  test('positive control: an allowed request makes exactly 1 model call', async () => {
    const simulated = createSimulatedProvider(true);
    const service = new ExplanationService(simulated.provider, {
      ...configuration(),
      enabled: true,
      hoverDelay: 0,
    });
    const token = new vscode.CancellationTokenSource();
    const doc = createSyntheticDocument({
      language: 'javascript',
      source: 'const clean = "  Ada Lovelace ".trim();',
    });
    const span = locateTarget(doc.getText(), 'trim');
    const range = new vscode.Range(doc.positionAt(span.start), doc.positionAt(span.end));
    try {
      const answer = await service.explain(doc, range, true, token.token);
      assert.ok(answer);
      assert.equal(simulated.getModelCalls(), 1);
      assert.equal(simulated.getPrompts().length, 1);
    } finally {
      service.dispose();
      simulated.provider.dispose();
      token.dispose();
    }
  });

  for (const spec of REFUSAL_SPECS) {
    test(`refusal: ${spec.id}`, async () => {
      const expected = snapshots.refusals[spec.id];
      assert.ok(expected, `Missing snapshot for refusal: ${spec.id}`);
      const simulated = createSimulatedProvider(spec.authorized ?? true);
      const service = new ExplanationService(simulated.provider, {
        ...configuration(),
        enabled: true,
        hoverDelay: 0,
        includeComments: spec.options?.includeComments ?? false,
        includeStringLiterals: spec.options?.includeStringLiterals ?? false,
        includeKeywords: spec.options?.includeKeywords ?? true,
        maxContextSize: spec.options?.maxContextSize ?? 2000,
        excludedPaths: spec.excludedPaths ?? [],
      });
      const token = new vscode.CancellationTokenSource();
      const doc = createSyntheticDocument(spec);
      const span = locateTarget(spec.source, spec.target);
      const range = new vscode.Range(doc.positionAt(span.start), doc.positionAt(span.end));
      try {
        let reportedProblem: ContextProblem | null = null;
        if (spec.layer === 'extract') {
          const local = extractLocal(spec);
          assert.equal(local.context, undefined);
          reportedProblem = local.reportedProblem;
        }

        let hoverReturnsUndefined: boolean | null = null;
        if (!spec.selection || spec.checkBothModes) {
          const hoverResult = await service.explain(doc, range, false, token.token);
          assert.equal(hoverResult, undefined);
          hoverReturnsUndefined = hoverResult === undefined;
        }

        let selectionError: SnapshotRefusal['selectionError'] = null;
        if (spec.selection || spec.checkBothModes) {
          try {
            const result = await service.explain(doc, range, true, token.token);
            assert.fail(`Expected refusal for ${spec.id}, got ${String(result)}`);
          } catch (error) {
            selectionError = describeError(error);
          }
        }

        assert.equal(simulated.getModelCalls(), 0, `${spec.id} must make zero model calls`);
        assert.deepEqual(
          {
            layer: spec.layer,
            language: spec.language,
            selection: spec.selection,
            reportedProblem,
            hoverReturnsUndefined,
            selectionError,
            modelCalls: simulated.getModelCalls(),
          },
          expected,
        );
      } finally {
        service.dispose();
        simulated.provider.dispose();
        token.dispose();
      }
    });
  }

  test('explicit empty languages list disables all languages', async () => {
    const simulated = createSimulatedProvider(true);
    const service = new ExplanationService(simulated.provider, {
      ...configuration(),
      enabled: true,
      hoverDelay: 0,
      languages: [],
    });
    const token = new vscode.CancellationTokenSource();
    const doc = createSyntheticDocument({
      language: 'python',
      source: 'total = sum(values)',
    });
    const span = locateTarget(doc.getText(), 'sum');
    const range = new vscode.Range(doc.positionAt(span.start), doc.positionAt(span.end));
    try {
      assert.equal(await service.explain(doc, range, false, token.token), undefined);
      await assert.rejects(service.explain(doc, range, true, token.token), /language/);
      assert.equal(simulated.getModelCalls(), 0);
    } finally {
      service.dispose();
      simulated.provider.dispose();
      token.dispose();
    }
  });
});
