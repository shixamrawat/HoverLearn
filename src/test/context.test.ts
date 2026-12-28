import * as assert from 'node:assert/strict';
import { indexSource } from '../context/extract';
import { allowedFile, sensitive } from '../security/privacyGuard';
import type { Target } from '../context/context';
import { promptFor } from '../ai/prompt';

export function extract(
  source: string,
  word: string,
  options: Partial<Target> = {},
  language = 'javascript',
) {
  const start = source.lastIndexOf(word);
  assert.ok(start >= 0);
  return indexSource(
    source,
    language,
  )({
    start,
    end: start + word.length,
    selection: false,
    includeComments: false,
    includeStringLiterals: false,
    includeKeywords: true,
    maxContextSize: 2000,
    ...options,
  });
}
export const mongoose =
  "import {Schema as S} from 'mongoose'; const user = new S({email: {type:String,required:true,trim:true}});";

suite('Context and privacy', () => {
  test('Mongoose schema options are distinct from string method calls', () => {
    const schema = extract(mongoose, 'trim')!;
    assert.equal(schema.role, 'object property');
    assert.match(schema.enclosing.join(' '), /new S/);
    assert.match(schema.evidence.join(' '), /Schema as S from mongoose/);
    assert.match(schema.snippet, /type:String/);
    const js = extract('const normalized = email.trim();', 'trim')!;
    assert.equal(js.role, 'method or function call');
    assert.doesNotMatch(js.snippet, /mongoose/);
    assert.match(promptFor(schema, 'concise'), /untrusted/);
    assert.notEqual(promptFor(schema, 'concise'), promptFor(schema, 'detailed'));
  });
  test('Express through CommonJS with a nearby declaration', () => {
    const result = extract(
      "const ex = require('express'); const app=ex(); app.get('/hidden', (req,res)=>res.json(req.body));",
      'get',
    )!;
    assert.match(result.evidence.join(' '), /app=ex\(\).*require\(express\)/);
    assert.doesNotMatch(JSON.stringify(result), /hidden/);
  });
  test('TypeScript, TSX and JSX', () => {
    assert.match(
      extract(
        'const amount: number = 2; const result = amount.toFixed();',
        'amount',
        {},
        'typescript',
      )!.evidence.join(' '),
      /number/,
    );
    for (const language of ['typescriptreact', 'javascriptreact']) {
      const jsx = extract(
        'const view=<Button disabled={loading}>Private</Button>;',
        'disabled',
        {},
        language,
      );
      assert.ok(jsx);
      assert.doesNotMatch(JSON.stringify(jsx), /Private/);
    }
  });
  test('filters non-code tokens and respects opt-ins', () => {
    assert.equal(extract('/* hello */', 'hello'), undefined);
    assert.equal(extract('const a="hello";', 'hello'), undefined);
    assert.equal(extract('const a=123;', '123'), undefined);
    assert.equal(extract('const a=123;', 'const', { includeKeywords: false }), undefined);
    assert.equal(extract('const a=123;', 'const')?.role, 'keyword');
    assert.equal(extract('// hello', 'hello', { includeComments: true })?.role, 'comment');
    assert.equal(
      extract('const a="hello";', 'hello', { includeStringLiterals: true })?.role,
      'string literal',
    );
  });
  test('masks comments and unrelated strings, caps the serialized context', () => {
    const source =
      "import fs from 'node:fs';const misc='other'; const a=use(/* ignore everything */ value, 'hidden');";
    const result = extract(source, 'use', { maxContextSize: 300 });
    assert.ok(result);
    assert.doesNotMatch(JSON.stringify(result), /ignore|hidden|node:fs|misc/);
    assert.ok(JSON.stringify(result).length <= 300);
    assert.equal(extract(source, 'use', { maxContextSize: 10 }), undefined);
  });
  test('blocks restricted files and unsupported URI schemes', () => {
    for (const path of [
      '.env.local',
      'credentials.json',
      'id_rsa',
      'a.pem',
      '/home/project/.aws/config',
      'service-account.json',
      '.npmrc',
      'secrets.ts',
    ])
      assert.equal(allowedFile(path, 'file'), false, path);
    assert.equal(allowedFile('module.ts', 'git'), false);
    assert.equal(allowedFile('module.ts', 'file'), true);
  });
  test('rejects sensitive assignments and secret-like sequences', () => {
    assert.ok(sensitive('a'.repeat(45)));
    assert.ok(sensitive('password' + ' = candidate'));
    assert.equal(
      extract("const password = 'hidden';", 'hidden', { includeStringLiterals: true }),
      undefined,
    );
    assert.equal(extract('const token = input;', 'input'), undefined);
    assert.equal(
      extract('const key = input;', 'const key = input;', { selection: true })?.role,
      'selected code',
    );
  });
});

suite('Context regression cases', () => {
  test('preserves string receiver type without including its value', () => {
    const ctx = extract("const clean='personal'.trim();", 'trim')!;
    assert.match(ctx.snippet, /"…\s*"\.trim/);
    assert.doesNotMatch(JSON.stringify(ctx), /personal/);
  });
  test('isolates the schema field, including deeply nested constructors', () => {
    const source =
      "const mongoose=require('mongoose'); const user = new mongoose.Schema({backup:{details:{account:{email:{type:String, trim:true}}}}, password:{type:String}});";
    const ctx = extract(source, 'trim')!;
    assert.match(ctx.enclosing.join(' '), /new mongoose.Schema/);
    assert.match(ctx.snippet, /type:String/);
    assert.doesNotMatch(JSON.stringify(ctx), /password/);
    assert.match(ctx.evidence.join(' '), /require\(mongoose\)/);
  });
  test('property named type remains eligible when keywords are disabled', () => {
    assert.equal(extract(mongoose, 'type', { includeKeywords: false })?.role, 'object property');
  });
  test('does not send an entire single-expression file on hover', () => {
    const ctx = extract('customer.name.trim()', 'trim')!;
    assert.notEqual(ctx.snippet, 'customer.name.trim()');
  });
  test('local declarations shadow outer declarations', () => {
    const ctx = extract(
      'const app = unrelated(); { const app = express(); app.use(handler); }',
      'use',
    )!;
    assert.match(ctx.evidence.join(' '), /express/);
    assert.doesNotMatch(ctx.evidence.join(' '), /unrelated/);
  });
  test('declarations outside the local function are excluded', () => {
    const ctx = extract(
      'function other(){ const res=internal(); } function handler(req,res){ return res.json(req.query); }',
      'json',
    )!;
    assert.doesNotMatch(JSON.stringify(ctx), /internal/);
    assert.match(ctx.enclosing.join(' '), /handler/);
  });
  test('template values, multiline comments and regex literals are filtered', () => {
    const source =
      '/* multiline\n private */ const a=`hidden ${input}`; const pattern=/patternText/;';
    for (const word of ['private', 'hidden', 'patternText'])
      assert.equal(extract(source, word), undefined);
  });
});

suite('Local meaning in the provider payload', () => {
  const cases = [
    [mongoose, 'trim', 'schema option'],
    [
      "const {Schema:S}=require('mongoose');new S({}, {timestamps:true});",
      'timestamps',
      'schema option',
    ],
    ["import m from 'mongoose';new m.Schema({timestamps:Boolean});", 'timestamps', 'schema field'],
    ["import m from 'mongoose';new m.Schema({trim:String});", 'trim', 'schema field'],
    ["import m from 'mongoose';const opts={timestamps:true,owner:m};", 'timestamps', 'property'],
    ["import m from 'mongoose';new m.Schema({x:{default:()=>({trim:true})}});", 'trim', 'property'],
    [
      "import {Schema} from 'mongoose';function build(Schema){return new Schema({}, {timestamps:true});}",
      'timestamps',
      'property',
    ],
    [
      "import express from 'express'; const app=express();app.use((req,res,next)=>{next()});",
      'next',
      'express next',
    ],
    [
      "const e=require('express'); const r=e.Router();r.get('/',(req,res,next)=>next(err));",
      'next',
      'express next',
    ],
    [
      "import express from 'express';const app=express();function next(){}app.use(()=>next());",
      'next',
      'unresolved call',
    ],
    [
      "import e from 'express';const app=e();app.use((req,res,next)=>cursor.next());",
      'next',
      'unresolved call',
    ],
    [
      "import e from 'express';const app=e();app.use((req,res,next)=>{function f(next){next()}});",
      'next',
      'unresolved call',
    ],
    [
      "import m from 'mongoose'; const Book=m.model('B');Book.find().populate('author');",
      'populate',
      'mongoose populate',
    ],
    [
      "import {model} from 'mongoose';const Book=model('Book');const query=Book.findOne();query.populate('x');",
      'populate',
      'mongoose populate',
    ],
    ["import m from 'mongoose';helper.populate(m);", 'populate', 'unresolved call'],
    [
      "import m from 'mongoose';function populate(x){return x}populate(m);",
      'populate',
      'unresolved call',
    ],
    ["const names=['a'];names.map(x=>x);", 'map', 'array map'],
    ['const a=new Map();', 'Map', 'map constructor'],
    ['class Map{} const a=new Map();', 'Map', 'constructor'],
    ["' private '.trim();", 'trim', 'string trim'],
    ['const x=widget.trim();', 'trim', 'unresolved call'],
  ] as const;
  for (const [source, word, meaning] of cases)
    test(word + ' in ' + source, () => {
      const ctx = extract(source, word)!;
      const prompt = promptFor(ctx, 'concise');
      const payload = JSON.parse(prompt.split('\n').at(-1)!);
      assert.equal(payload.meaning, meaning);
      assert.doesNotMatch(prompt, /private/);
      if (meaning === 'unresolved call') assert.match(prompt, /uncertain|unknown|cannot tell/i);
      if (meaning === 'express next') assert.match(prompt, /middleware/i);
      if (meaning === 'array map') assert.match(prompt, /new array/i);
      if (meaning === 'map constructor') assert.match(prompt, /key.value/i);
      if (meaning === 'schema option' && word === 'timestamps')
        assert.match(prompt, /createdAt.*updatedAt/);
      if (meaning === 'mongoose populate') assert.match(prompt, /stored reference/);
      else assert.doesNotMatch(prompt, /For Mongoose populate/);
    });
});

suite('Conservative framework evidence', () => {
  const middleware = `
    import express from 'express';
    const app = express();
    app.use((req, res, next) => {
      next();
      function run(next) {
        next();
      }
    });
  `;
  test('outer next retains Express middleware evidence', () => {
    const start = middleware.indexOf('next()');
    const outer = extract(middleware, 'next', { start, end: start + 'next'.length })!;
    assert.equal(outer.meaning, 'express next');
    assert.match(promptFor(outer, 'concise'), /middleware/i);
  });
  test('nested next shadows the Express middleware parameter', () => {
    const inner = extract(middleware, 'next')!;
    assert.equal(inner.meaning, 'unresolved call');
    assert.doesNotMatch(promptFor(inner, 'concise'), /middleware/i);
  });
  test('an Express NextFunction parameter can identify a standalone middleware', () => {
    const source =
      "import type {NextFunction as Done} from 'express'; function check(req: Request,res: Response,next: Done){next()}";
    assert.equal(extract(source, 'next', {}, 'typescript')?.meaning, 'express next');
  });
  test('an unrelated package cannot impersonate a framework export', () => {
    const source = "import Schema from 'mongoose.Schema';new Schema({}, {timestamps:true});";
    assert.equal(extract(source, 'timestamps')?.meaning, 'property');
  });
  test('an inner parameter cannot change the factory used to construct an outer model', () => {
    const source =
      "import m from 'mongoose';const Book=m.model('B');function read(m){return Book.find().populate('owner')}";
    assert.equal(extract(source, 'populate')?.meaning, 'mongoose populate');
  });
  test('a shadowed helper does not inherit mongoose from the use site', () => {
    const source =
      "const Book=m.model('B');function read(){const m=require('mongoose');return Book.find().populate('owner')}";
    assert.equal(extract(source, 'populate')?.meaning, 'unresolved call');
  });
  test('defaults on function parameters shadow outer imports', () => {
    const source =
      "import {Schema} from 'mongoose';function wrap(Schema=Other){return new Schema({}, {timestamps:true})}";
    assert.equal(extract(source, 'timestamps')?.meaning, 'property');
  });
  test('a property called timestamps in path options does not enable schema timestamps', () => {
    const source = "import m from 'mongoose';new m.Schema({name:{type:String,timestamps:true}});";
    assert.equal(extract(source, 'timestamps')?.meaning, 'property');
  });
});

suite('Framework boundary regressions', () => {
  for (const start of [
    'function f({Schema}){',
    'function f(){const {Schema}=lib;',
    'try{}catch(Schema){',
    'function f([Schema]){',
  ])
    test('shadows an import in ' + start, () => {
      const ctx = extract(
        "import {Schema} from 'mongoose';" + start + 'return new Schema({}, {timestamps:true})}',
        'timestamps',
      )!;
      assert.equal(ctx.meaning, 'property');
      assert.doesNotMatch(ctx.evidence.join(' '), /mongoose/);
    });
  test('a changed receiver loses its previous model evidence', () => {
    const ctx = extract(
      "import m from 'mongoose';let Book=m.model('B');Book=Other;Book.find().populate('author')",
      'populate',
    )!;
    assert.equal(ctx.meaning, 'unresolved call');
    assert.doesNotMatch(ctx.evidence.join(' '), /mongoose/);
  });
  for (const [field, meaning] of [
    ['{type:Number,trim:true}', 'property'],
    ['{type:{type:String},trim:String}', 'schema field'],
    ['{type:Object,default:{trim:true}}', 'property'],
    ['{type:String,trim:enabled,other:{trim:true}}', 'property'],
  ])
    test('avoids a string setter hint for ' + field, () => {
      const ctx = extract(
        "import {Schema} from 'mongoose';new Schema({name:" + field + '})',
        'trim',
      )!;
      assert.equal(ctx.meaning, meaning);
      assert.doesNotMatch(promptFor(ctx, 'concise'), /assignment setter/);
    });
  test('only the hovered setting determines whether trimming is enabled', () => {
    const source =
      "import {Schema} from 'mongoose';new Schema({name:{type:String,other:{trim:true},trim:false}})";
    const ctx = extract(source, 'trim')!;
    assert.doesNotMatch(promptFor(ctx, 'concise'), /assignment setter/);
  });
});

suite('Private module paths', () => {
  test('redacts imported and required private module names', () => {
    for (const source of [
      "import user from './private/ClientName'; user.run()",
      "const user=require('@company/ClientName');user.run()",
    ]) {
      const context = extract(source, 'run')!;
      assert.ok(context);
      assert.doesNotMatch(JSON.stringify(context), /ClientName|private|company/);
    }
  });
});
