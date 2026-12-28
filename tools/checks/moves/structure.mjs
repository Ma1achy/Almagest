import { posix } from 'node:path';
import { runtimeGraph } from '../architecture/triage.mjs';
import { crateOf } from './crates.mjs';

const wholeNames = new Set(['src/kinds/life/habitat-objects', 'src/makers/life/alien/island-ecology']);

export const STRUCTURE_SAYS = {
  'no-src-imports-tools': 'Keep tools out of the page. Put shared code under src and import it from the tool.',
  'crate-folder-size': 'More than twelve files share a crate folder. Group the sources by subject and update their module paths.',
  'rust-dir-pure': 'Keep code and Cargo files in rust. Put the data beside the crate and update the paths that read it.',
  'single-child-dir': 'This folder only wraps another folder. Lift the child and update its readers.',
  'folder-name-budget': 'Choose a shorter name for this subject. Keep it under fourteen characters and at most two words.',
};

export function structurePlaces(paths) {
  const folders = new Map(), out = [];
  const report = (rule, file, what) => out.push({ rule, file, key: file, line: 1, what });
  for (const file of paths) {
    if (/(?:^|\/)rust\//.test(file) && !/(?:\.rs|\/Cargo\.(?:toml|lock)|\/\.cargo\/config\.toml)$/.test(file))
      report('rust-dir-pure', file, 'Data inside a Rust folder');
    if (!/^(src|tools)\//.test(file)) continue;
    for (let part = file; part.includes('/'); part = posix.dirname(part)) {
      const dir = posix.dirname(part);
      if (!folders.has(dir)) folders.set(dir, new Set());
      const children = folders.get(dir);
      if (children.has(part)) break;
      children.add(part);
    }
  }
  for (const [dir, children] of folders) {
    if (!dir.includes('/')) continue;
    const written = [...children].filter(path => !folders.has(path) && !/\.(gen|twin)\.\w+$|\.d\.mts$/.test(path));
    if (written.length > 12 && crateOf(paths, written[0]))
      report('crate-folder-size', dir, 'Crowded crate folder ' + dir);
    const name = posix.basename(dir);
    if (!wholeNames.has(dir) && (name.length >= 14 || name.split('-').length >= 3))
      report('folder-name-budget', dir, 'Long folder name ' + name);
    if (children.size === 1 && folders.has(children.values().next().value))
      report('single-child-dir', dir, 'Only one child folder');
  }
  return out;
}

export function toolImports(files, available = files) {
  const out = [];
  const { lines } = runtimeGraph(files, true, available);
  for (const [from, links] of lines) {
    if (!from.startsWith('src/')) continue;
    for (const [file, line] of links) {
      if (file.startsWith('tools/')) {
        out.push({ rule: 'no-src-imports-tools', file: from, line, what: 'Imports ' + file, key: from + ' -> ' + file });
      }
    }
  }
  return out;
}
