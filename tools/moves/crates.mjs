import { dirname, join, relative } from 'node:path';

export function crateOf(files, file) {
  for (let dir = dirname(file); dir !== '.'; dir = dirname(dir)) {
    const manifest = join(dir, 'Cargo.toml');
    if (files.has(manifest)) return manifest;
  }
}

export function crateFaults(files, moves) {
  const next = file => moves.get(file) ?? file;
  const after = new Set([...files].map(next));
  const errors = [];
  for (const file of files) {
    const manifest = crateOf(files, file);
    const target = next(file);
    if (manifest && target !== join(dirname(next(manifest)), relative(dirname(manifest), file)))
      errors.push('Move the whole crate and keep the path below ' + manifest + ' for ' + file);
    if (!manifest && crateOf(after, target)) errors.push('Keep files from outside a crate out of it: ' + target);
  }
  return errors;
}
