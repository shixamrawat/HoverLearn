import { basename } from 'node:path';

export function allowedFile(path: string, scheme: string): boolean {
  if (!['file', 'untitled', 'vscode-remote'].includes(scheme)) return false;
  const file = basename(path.replaceAll('\\', '/')).toLowerCase();
  return (
    !/(?:^|[._-])(?:env|credentials?|secrets?|passwords?|private[_-]?keys?|service[-_]?account|id_(?:rsa|ed25519|ecdsa)|npmrc|netrc|pem|pfx|p12|key|keystore)(?:[._-]|$)/i.test(
      file,
    ) &&
    !/(?:^|[/\\])\.(?:ssh|aws|gnupg|kube|azure|docker|git|npm|config[/\\]gcloud)(?:[/\\]|$)/i.test(
      path,
    )
  );
}

// Fail closed. This filter supplements literal masking and never logs a match.
const patterns = [
  /(?:pin|otp|passcode|cvv|ssn|verification[_-]?code|credit[_-]?card|phone(?:number)?)\b["']?\s*[:=]\s*[^\s,}]/i,
  /\b\d{3}-\d{2}-\d{4}\b/,
  /(?:\+?\d{1,3}[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/,
  /[A-Za-z0-9_+/=-]{36,}/,
  /-----BEGIN [\w ]*PRIVATE KEY-----/i,
  /(?:password|passwd|passphrase|secret|api[-_]?key|auth(?:orization)?|access[-_]?token|token|private[-_]?key|client[-_]?secret)\b["']?\s*[:=]\s*[^\s,}]/i,
  /(?:[a-z][\w+.-]{0,30}:\/\/[^\s/]+:[^\s/]*@|\bbearer\s+\S+)/i,
  /(?:gh[pousr]_|github_pat_|sk-[a-z0-9_-]{8}|xox[baprs]-|AIza[\w-]{20}|(?:AKIA|ASIA)[A-Z0-9]{16}|eyJ[\w-]+\.[\w-]+\.)/i,
  /(?:\/Users\/|\/home\/|[a-z]:\\Users\\)/i,
  /[\w.+-]{1,64}@[\w.-]{1,255}\.[a-z]{2,}/i,
];
export function sensitive(value: string): boolean {
  return patterns.some((pattern) => pattern.test(value));
}

export function excludedPath(path: string, rules: string[]) {
  const normalize = (value: string) =>
    '/' +
    value
      .replaceAll('\\', '/')
      .toLowerCase()
      .split('/')
      .filter((part) => part && part !== '.')
      .join('/') +
    '/';
  const actual = normalize(path);
  return rules.some((rule) => actual.includes(normalize(rule.trim())));
}
