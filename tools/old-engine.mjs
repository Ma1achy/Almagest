import { readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { OLD_ENTRIES, runtimeGraph } from './rules-triage.mjs';

const list = new URL('./old-engine.json', import.meta.url);
const oldFiles = () => Object.entries(JSON.parse(readFileSync(list, 'utf8')))
  .flatMap(([folder, names]) => names.map(name => folder + '/' + name));

function write(files) {
  const groups = new Map();
  for (const file of files.sort()) {
    const folder = posix.dirname(file);
    if (!groups.has(folder)) groups.set(folder, []);
    groups.get(folder).push(posix.basename(file));
  }
  const rows = [...groups].map(([folder, names]) => '  ' + JSON.stringify(folder) + ': ' + JSON.stringify(names));
  writeFileSync(list, '{\n' + rows.join(',\n') + '\n}\n');
}

export function shrinkOld(files) {
  write(oldFiles().filter(file => files.has(file)));
}

export function oldImports(files, names = oldFiles()) {
  const old = new Set(names.filter(file => files.has(file)));
  if (!old.size) return [];
  const graph = runtimeGraph(files, true);
  const kept = graph.reachFrom(['src/app/bare.ts']);
  const faults = [];
  for (const [file, imports] of graph.edges) {
    if (old.has(file)) continue;
    for (const target of imports) {
      if (!old.has(target)) continue;
      const what = (kept.has(file) ? 'Bare page' : 'Shared code') + ' imports old engine file ' + target;
      const line = graph.lines.get(file).get(target);
      faults.push({ rule: 'old-engine', file, line, what, key: file + ': ' + what });
    }
  }
  return faults;
}

export function oldSources(files, table) {
  const rows = table.trimEnd().split(/\r?\n/).slice(1);
  const classes = new Map(rows.map(row => row.split('\t').slice(0, 2)));
  const graph = runtimeGraph(files, true);
  const detached = new Set();
  const shared = ['src/app/bare.ts'];
  for (const [file, kind] of classes) {
    if (kind === 'old') detached.add(file);
    else if (kind === 'new' || kind === 'law') shared.push(file);
  }
  for (const [file, imports] of graph.edges) {
    if (classes.get(file) === 'old') for (const target of imports) detached.delete(target);
  }
  const old = graph.reachFrom([...OLD_ENTRIES, ...detached]);
  for (const file of graph.reachFrom(shared)) old.delete(file);
  const snapshot = [...old].filter(file => classes.get(file) === 'old');
  const missing = [...classes.keys()].filter(file => classes.get(file) === 'old' && !old.has(file));
  return { snapshot, missing };
}

export function listOld(files, table) {
  const { snapshot, missing } = oldSources(files, table);
  if (!missing.length) write(snapshot);
  return missing;
}
