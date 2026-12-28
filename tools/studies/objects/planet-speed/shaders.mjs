import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function planetShaders(root) {
  const folder = join(root, 'src/kinds/land/planet/shaders');
  const files = readdirSync(folder, { recursive: true }).filter(file => file.endsWith('.wgsl'));
  return Object.fromEntries(files.map(file => [file.replaceAll('\\', '/'), readFileSync(join(folder, file), 'utf8')]));
}
