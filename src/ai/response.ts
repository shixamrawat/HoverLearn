import { presentation } from '../context/language';
import { sensitive } from '../security/privacyGuard';
import type { CodeContext } from '../context/context';
import { ExplanationError } from './provider';

export interface Explanation {
  library: string;
  context: string;
  explanation: string;
  example: string;
  sections?: { flow: string; syntax: string; inputs: string; effects: string };
}

const unsafeCode =
  /(?:[\p{Cc}\p{Cf}]|(?:https?|command|javascript|file|vscode):|data:(?:text|image|application)\/|\]\s*\(|www\.)/iu;
const unsafe =
  /(?:[\p{Cc}\p{Cf}]|<\/?[a-z][^>]*>|(?:https?|command|javascript|file|vscode):|data:(?:text|image|application)\/|\]\s*\(|www\.)/iu;
function unfence(text: string) {
  return text
    .trim()
    .replace(/^```(?:json|js|ts|javascript|typescript|jsx|tsx)?\s*\n([\s\S]*?)\n```$/i, '$1')
    .trim();
}

function fragment(value: unknown): string {
  if (typeof value !== 'string') return '';
  return unfence(value)
    .replace(/^Example:\s*/i, '')
    .replace(/^`([^`\n]+)`$/, '$1')
    .trim();
}

// Some models supply the JSON string value directly instead of a quoted code literal.
function stringValue(value: unknown) {
  if (typeof value !== 'string') return;
  const literal = value.trim();
  if (literal.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(literal);
      return typeof parsed === 'string' ? parsed : undefined;
    } catch {
      return;
    }
  }
  if (/^'[^']*'$/.test(literal)) return literal.slice(1, -1);
  return value;
}

// Compare literal data only. Never run a callback or model-provided expression.
function validMap(input: string, output: string, doubles: boolean) {
  try {
    const values: unknown = JSON.parse(input);
    const results: unknown = JSON.parse(output);
    if (!Array.isArray(values) || !Array.isArray(results) || values.length !== results.length)
      return false;
    return (
      !doubles ||
      values.every(
        (n, i) => typeof n === 'number' && Number.isFinite(n * 2) && results[i] === n * 2,
      )
    );
  } catch {
    return false;
  }
}

// Normalize the optional example before caching without evaluating generated code.
function exampleFor(value: unknown, source: CodeContext) {
  if (source.trimEnabled === false) return '';
  const trims = source.trimEnabled === true || source.meaning === 'string trim';
  const maps = source.meaning === 'array map';
  if (trims || maps) {
    if (typeof value === 'string') {
      const match = fragment(value).match(/^`?(.+?)`?\s*(?:→|->)\s*`?(.+?)`?$/);
      if (!match) return '';
      value = { kind: 'io', input: match[1]!.replace(/\.trim\(\)$/, ''), output: match[2] };
    }
    if (!value || typeof value !== 'object' || !('kind' in value) || value.kind !== 'io') return '';
  }
  let example = '';
  let pair = false;
  if (typeof value === 'string') {
    // Some models still return the original single-string form.
    example = fragment(value).replace(/^`([^`]+)`\s*(?:→|->)\s*`([^`]+)`$/, '$1 → $2');
  } else if (value && typeof value === 'object' && 'kind' in value) {
    if (value.kind === 'code' && 'code' in value) {
      const code = value.code;
      example = fragment(
        !presentation(source.language).js && typeof code === 'string'
          ? code.trim().replace(/^```[\w.+-]{1,64}[ \t]*\r?\n([\s\S]*?)\r?\n```$/, '$1')
          : code,
      );
    } else {
      let before: string;
      let after: string;
      if (value.kind === 'io' && 'input' in value && 'output' in value) {
        if (trims) {
          const input = stringValue(value.input);
          const output = stringValue(value.output);
          if (input === undefined || input.trim() !== output || unsafe.test(input)) return '';
          before = JSON.stringify(input);
          after = JSON.stringify(output);
        } else {
          before = fragment(value.input);
          after = fragment(value.output);
          if (maps && !validMap(before, after, !!source.mapDoubles)) return '';
        }
      } else if (value.kind === 'beforeAfter' && 'before' in value && 'after' in value) {
        before = fragment(value.before);
        after = fragment(value.after);
      } else return '';
      if (!before || !after || before === after) return '';
      pair = true;
      const io = value.kind === 'io';
      const prefix = presentation(source.language).js ? '// ' : '';
      const inline = before + ' → ' + after;
      if (io && inline.length <= 54 && !inline.includes('\n')) example = inline;
      else
        example = [
          prefix + (io ? 'Input' : 'Before'),
          before,
          prefix + (io ? 'Output' : 'After'),
          after,
        ].join('\n');
    }
  }
  if (!example || sensitive(example)) return '';
  const js = presentation(source.language).js;
  const lines = example.split(/\r?\n/);
  if (
    lines.length > 7 ||
    lines.some(
      (line) =>
        line.length > 54 ||
        (js ? unsafe : unsafeCode).test(line) ||
        /```|~~~/.test(line) ||
        (js && /^\s*(?:import\b|export\s+default\b)|\brequire\s*\(/.test(line)),
    )
  )
    return '';
  const normalize = (s: string) => s.replace(/[\s;]+/g, '');
  const code = normalize(example);
  const snippet = normalize(source.snippet);
  if (!code || snippet.includes(code) || (snippet.length >= 10 && code.includes(snippet)))
    return '';
  if (!pair && lines.every((line) => /^\s*(?:[\w$]+|\/\/.*)?\s*$/.test(line))) return '';
  if (source.role === 'object property' && !pair && !/→|\/\/|->/.test(example)) {
    // Re-declaring an option under another field name doesn't demonstrate its effect.
    if (/\bnew\s+(?:\w+\.)?Schema\s*\(/.test(example) || code.includes(source.symbol + ':'))
      return '';
  }
  return lines.join('\n');
}

// Validate before the response can enter the shared cache. Optional fields fail independently.
export function parseResponse(raw: string, source: CodeContext): Explanation {
  if (raw.length > 2000) throw new ExplanationError('invalid');
  let data: unknown;
  try {
    const fenced = raw.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/im);
    data = JSON.parse(fenced?.[1] ?? unfence(raw));
    if (source.mode === 'walkthrough' && data && typeof data === 'object') {
      const fields = data as Record<string, unknown>;
      fields.explanation ??= fields.overview ?? fields.summary;
    }
  } catch {
    throw new ExplanationError('invalid');
  }
  if (
    !data ||
    typeof data !== 'object' ||
    !('explanation' in data) ||
    typeof data.explanation !== 'string'
  )
    throw new ExplanationError('invalid');
  const explanation = data.explanation
    .replace(/`{3}(?:typescript|javascript|ts|js)?\s*([^`]+?)\s*`{3}/gi, '`$1`')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /^(?:sure[!,.]?\s+|here(?:'s| is) (?:a |the )?(?:brief |short )?explanation:\s*|explanation:\s*)+/i,
      '',
    )
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .split(/(?<=[.!?]) /)
    .filter((sentence, i, all) => sentence !== all[i - 1])
    .join(' ')
    .trim();
  if (
    !explanation ||
    explanation.length > 500 ||
    unsafe.test(explanation) ||
    sensitive(explanation) ||
    /\S{65}/u.test(explanation)
  )
    throw new ExplanationError('invalid');
  function section(value: unknown, optional = false) {
    if (optional && (value === undefined || value === null || value === '')) return '';
    if (Array.isArray(value) && value.every((line) => typeof line === 'string'))
      value = value.join(' ');
    if (typeof value === 'string') value = value.replace(/[\r\n\t]+/g, ' ');
    if (
      typeof value !== 'string' ||
      !value.trim() ||
      value.length > 300 ||
      unsafe.test(value) ||
      sensitive(value) ||
      /\S{65}/u.test(value)
    )
      throw new ExplanationError('invalid');
    return value.trim();
  }
  let sections: Explanation['sections'];
  if (source.mode === 'walkthrough') {
    const fields = data as Record<string, unknown>;
    sections = {
      flow: section(fields.flow ?? fields.steps ?? fields.executionFlow),
      syntax: section(fields.syntax ?? fields.concepts, true),
      inputs: section(fields.inputs ?? fields.inputsAndOutputs, true),
      effects: section(fields.effects ?? fields.sideEffects, true),
    };
  }
  const name = 'library' in data && typeof data.library === 'string' ? data.library.trim() : '';
  const library =
    presentation(source.language).js &&
    /^@?[\w./-]{1,30}$/.test(name) &&
    source.evidence.some(
      (line) => line.endsWith(' from ' + name) || line.endsWith('require(' + name + ')'),
    )
      ? name
      : '';
  const context =
    'context' in data &&
    typeof data.context === 'string' &&
    /^[a-z][a-z -]{1,30}$/i.test(data.context)
      ? data.context.trim()
      : '';
  return {
    library,
    sections,
    context,
    explanation,
    example: exampleFor('example' in data ? data.example : null, source),
  };
}
