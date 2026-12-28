import { dirname, join, relative } from 'node:path';
import { patternOf } from '../../../cli/twin/file-patterns.mjs';

export function buildPaths(file, text, { files, moves, dirs, record, fail }) {
  if (file.endsWith('.ts') || file.endsWith('Cargo.toml')) {
    for (const match of text.matchAll(/\b(copy|hashes of) ([\w-]+\.wasm)( here| beside [\w-]+\.ts)?/g)) {
      const [, action, name, place] = match;
      if (action === 'copy' && !place) continue;
      const base = dirname(file), folder = place?.startsWith(' beside') ? dirname(base) : base;
      const target = moves.get(join(folder, name));
      if (!target) continue;
      const path = relative(dirname(moves.get(file) ?? file), target);
      const end = match.index + match[0].length;
      if (place) record(end - place.length, end, ' to ' + path);
      else record(end - name.length, end, path);
    }
  }
  if (file.endsWith('.sh')) {
    const cd = /\bcd\s+["']?(?:\$\(dirname "\$0"\)\/)?((?:\.\.\/)*src\/[\w./$-]+)/.exec(text);
    if (!cd) return;
    const base = cd[1].startsWith('src/') ? cd[1] : join(dirname(file), cd[1]);
    const path = base + (/\bcd "\$d\/core"/.test(text) ? '/core' : '');
    const pattern = patternOf(path.replace('$n', '*') + '/Cargo.toml');
    const crates = [...files].filter(f => pattern.test(f));
    for (const m of text.matchAll(/(?:^|[\s"'])((?:\.\.\/)+[\w./$-]+\.(?:wasm|ts))(?=[\s"';]|$)/gm)) {
      const outputs = new Set(), spec = m[1], start = m.index + m[0].length - spec.length;
      for (const manifest of crates) {
        const dir = dirname(manifest), name = dir.split('/')[path.split('/').indexOf('$n')];
        const original = join(dir, spec.replace('$n', name)), target = moves.get(original) ?? original;
        const next = dirname(moves.get(manifest) ?? manifest);
        if (join(next, spec.replace('$n', name)) === target) outputs.add(spec);
        else outputs.add(relative(next, target));
      }
      if (outputs.size > 1) fail(start, 'Keep one output pattern for the crates built here: ' + spec);
      if (outputs.size === 1) record(start, start + spec.length, [...outputs][0]);
    }
  }
  if (/^tsconfig.*\.json$|^\.github\/workflows\//.test(file)) {
    for (const m of text.matchAll(/(?:^|[\s'"!])((?:\.\/)?(?:src|tests|tools)\/[\w./*{}-]*\*[\w./*{}-]*)/gm)) {
      const glob = m[1].replace(/^\.\//, ''), dir = glob.split('*')[0].replace(/\/[^/]*$/, '');
      const before = patternOf(glob), after = patternOf(join(dirs.get(dir) ?? dir, glob.slice(dir.length)));
      if ([...moves].some(([a, b]) => before.test(a) !== after.test(b)))
        fail(m.index + m[0].length - m[1].length, 'Keep the same files under the build pattern ' + glob);
    }
  }
}
