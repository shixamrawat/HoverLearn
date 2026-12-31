import { isIdentifier } from '../security/finalize';
import { presentation } from './languagePresentation';
import * as vscode from 'vscode';
import type { CodeContext } from '../context/context';
import type { Explanation } from '../ai/response';

export const formatterVersion = 'structured-v4';
const titles: Record<string, string> = { mongoose: 'Mongoose', express: 'Express', react: 'React' };
function heading(source: CodeContext, answer: Explanation) {
  const { label, js } = presentation(source.language);
  const language = js ? label.replace(/ (React|JSX)$/, '') : label;
  let library = Object.hasOwn(titles, answer.library)
    ? titles[answer.library]
    : answer.library || language;
  let role = answer.context || source.role;
  if (js && source.meaning) {
    library = language;
    role = source.role;
    switch (source.meaning) {
      case 'schema option':
      case 'schema field':
        library = 'Mongoose';
        role = source.meaning;
        break;
      case 'express next':
        library = 'Express';
        role = 'Middleware';
        break;
      case 'mongoose populate':
        library = 'Mongoose';
        role = 'Population';
        break;
      case 'array map':
        role = 'Array method';
        break;
      case 'string trim':
        role = 'String method';
        break;
      case 'map constructor':
      case 'constructor':
        role = 'Constructor';
        break;
    }
  }
  if (!js) library = language;
  const known = js && source.trimEnabled !== undefined;
  return {
    symbol:
      source.role === 'selected code' || !isIdentifier(source.symbol)
        ? 'Selection'
        : source.symbol + (known ? ': boolean' : ''),
    context: library + ' · ' + role.charAt(0).toUpperCase() + role.slice(1),
  };
}

function prose(md: vscode.MarkdownString, text: string) {
  // Only balanced short spans get inline code. No arbitrary model Markdown is interpreted.
  const parts = text.split(/`([^`\n]{1,42})`/g);
  parts.forEach((part, index) => {
    if (index % 2 === 1 && part.trim()) md.appendMarkdown('`' + part.trim() + '`');
    else md.appendText(part.replaceAll('`', ''));
  });
  md.value = md.value.replaceAll('&nbsp;', ' ');
}

export function formatExplanation(source: CodeContext, answer: Explanation, provider: string) {
  const md = new vscode.MarkdownString();
  md.isTrusted = false;
  md.supportHtml = false;
  const title = heading(source, answer);
  md.appendMarkdown('`' + title.symbol + '` · ');
  md.appendText(title.context);
  md.appendMarkdown('\n\n');
  prose(md, answer.explanation);
  if (answer.example) {
    md.appendMarkdown('\n\n**Example**\n');
    const fence = presentation(source.language).fence;
    const ticks = answer.example.match(/`+/g) ?? [];
    const delimiter = '`'.repeat(Math.max(3, ...ticks.map((run) => run.length + 1)));
    md.appendMarkdown('\n' + delimiter + fence + '\n' + answer.example + '\n' + delimiter + '\n');
  }
  md.appendMarkdown((answer.example ? '\n' : '\n\n') + '*HoverLearn · ');
  md.appendText(provider);
  md.appendMarkdown('*');
  return md;
}
