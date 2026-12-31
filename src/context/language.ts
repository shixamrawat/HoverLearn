// This identifies a parser capability, never the set of eligible languages.
export function supportsBabel(id: string) {
  return ['javascript', 'javascriptreact', 'typescript', 'typescriptreact'].includes(id);
}

export function validLanguageId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z0-9_+.-]{1,64}$/i.test(id);
}
