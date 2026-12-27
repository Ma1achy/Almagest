import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const NEW_FILES_IN = ['src', 'tests', 'tools', 'data', 'docs', 'public', 'site'];
const PICTURE = /\.(?:png|jpe?g|gif|webp|avif|mp4|webm|woff2?|ico|gz|bin|f16|f32|exr|ktx2?)$/i;

export function trackedFiles(root, wanted = name => !PICTURE.test(name)) {
  const list = (...args) => execFileSync('git', ['ls-files', '-z', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0');
  const names = [...list('--cached'), ...list('--others', '--exclude-standard', '--', ...NEW_FILES_IN)];
  const files = new Map();
  for (const name of new Set(names)) {
    if (!name || !wanted(name) || !statSync(join(root, name), { throwIfNoEntry: false })?.isFile()) continue;
    files.set(name, readFileSync(join(root, name), /\.wasm$/.test(name) ? 'latin1' : 'utf8'));
  }
  return files;
}
