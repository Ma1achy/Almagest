import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveWgslImports } from '../../../../src/engine/render/gpu/wgsl-imports.mjs';

export function planetShaders(root) {
  const folder = join(root, 'src/kinds/land/planet/shaders');
  const files = readdirSync(folder, { recursive: true }).filter(file => file.endsWith('.wgsl'));
  return Object.fromEntries(files.map(file => [file.replaceAll('\\', '/'), resolveWgslImports(join(folder, file), path => readFileSync(path, 'utf8'))]));
}
