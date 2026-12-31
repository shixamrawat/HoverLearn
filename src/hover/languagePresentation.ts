import * as vscode from 'vscode';
import { supportsBabel, validLanguageId } from '../context/language';

// Display names are local UI metadata. Only the document ID goes to the model.
let labels: Map<string, string> | undefined;
export function resetLanguageLabels() {
  labels = undefined;
}

function languageLabels() {
  if (labels) return labels;
  labels = new Map();
  for (const extension of vscode.extensions.all) {
    const languages = extension.packageJSON?.contributes?.languages;
    if (!Array.isArray(languages)) continue;
    for (const language of languages) {
      const id = language?.id;
      if (!validLanguageId(id) || labels.has(id)) continue;
      const alias = Array.isArray(language.aliases) && language.aliases[0];
      labels.set(
        id,
        typeof alias === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} ._+#()-]{0,63}$/u.test(alias)
          ? alias
          : id,
      );
    }
  }
  return labels;
}

export function presentation(id: string) {
  const label = languageLabels().get(id);
  return {
    js: supportsBabel(id),
    label: label ?? (validLanguageId(id) ? id : 'Code'),
    fence: label ? id : '',
  };
}
