// Build a Chrome Web Store upload zip containing only runtime files.
// Usage: npm run package  ->  dist/taskflow-<version>.zip
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url)));

// Whitelist of paths the extension actually loads at runtime.
const INCLUDE = ['manifest.json', 'background.js', 'sidepanel.html', 'js', 'css', 'assets', 'icons'];

const missing = INCLUDE.filter(p => !existsSync(new URL(`../${p}`, import.meta.url)));
if (missing.length) {
  console.error('Cannot package — missing runtime paths:', missing.join(', '));
  process.exit(1);
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

const out = `dist/taskflow-${version}.zip`;
// -r recurse, -X strip extra file attributes, -q quiet. Excludes OS cruft.
execFileSync('zip', ['-r', '-X', '-q', out, ...INCLUDE, '-x', '*.DS_Store'], { stdio: 'inherit' });

console.log(`Packaged ${out}`);
