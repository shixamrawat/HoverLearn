// Display metadata only. A known label never grants permission to send code.
const labels = new Map(
  Object.entries({
    javascript: 'JavaScript',
    javascriptreact: 'JavaScript React',
    typescript: 'TypeScript',
    typescriptreact: 'TypeScript React',
    python: 'Python',
    rust: 'Rust',
    c: 'C',
    cpp: 'C++',
    csharp: 'C#',
    java: 'Java',
    kotlin: 'Kotlin',
    swift: 'Swift',
    go: 'Go',
    php: 'PHP',
    ruby: 'Ruby',
    sql: 'SQL',
    html: 'HTML',
    css: 'CSS',
    shellscript: 'Shell',
  }),
);

export function presentation(id: string) {
  const label = labels.get(id);
  const js = ['javascript', 'javascriptreact', 'typescript', 'typescriptreact'].includes(id);
  return {
    js,
    label: label ?? (/^[a-zA-Z0-9_+.-]{1,48}$/.test(id) ? id : 'Code'),
    fence: label ? id : '',
  };
}
