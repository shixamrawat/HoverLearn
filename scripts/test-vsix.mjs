import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  writeFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  downloadAndUnzipVSCode,
  resolveCliPathFromVSCodeExecutablePath,
  runTests,
} from '@vscode/test-electron';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const local = '/Applications/Visual Studio Code.app/Contents/MacOS/Code';
const version = process.env.VSCODE_TEST_VERSION;
const executable =
  process.env.VSCODE_EXECUTABLE_PATH ||
  (!version && existsSync(local) ? local : await downloadAndUnzipVSCode(version || 'stable'));
const cli = resolveCliPathFromVSCodeExecutablePath(executable);
const temp = mkdtempSync(join(tmpdir(), 'hoverlearn-vsix-'));
const extensions = join(temp, 'extensions');
const args = [
  '--user-data-dir=' + join(temp, 'user'),
  '--extensions-dir=' + extensions,
  '--disable-telemetry',
];
try {
  const vsix = resolve(process.argv[2] ?? pkg.name + '-' + pkg.version + '.vsix');
  execFileSync(cli, [...args, '--install-extension', vsix], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  const id = pkg.publisher + '.' + pkg.name;
  const installed = readdirSync(extensions).find((entry) => entry === id + '-' + pkg.version);
  if (!installed) throw new Error('VSIX missing from isolated installation');
  const path = join(extensions, installed);
  // Register an unfamiliar language with no grammar, server or executable.
  const fixture = join(temp, 'language-fixture');
  mkdirSync(fixture);
  writeFileSync(
    join(fixture, 'package.json'),
    JSON.stringify({
      name: 'language-fixture',
      publisher: 'fixture',
      version: '0.0.1',
      engines: { vscode: '^1.110.0' },
      contributes: { languages: [{ id: 'fixture-pipe', aliases: ['Fixture Pipe'] }] },
    }),
  );
  await runTests({
    vscodeExecutablePath: executable,
    extensionDevelopmentPath: [path, fixture],
    extensionTestsPath: resolve('out/test/installed.js'),
    extensionTestsEnv: { HOVERLEARN_INSTALLED: path },
    launchArgs: args,
  });
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
