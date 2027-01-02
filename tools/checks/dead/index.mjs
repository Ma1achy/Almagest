import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { category, graph, inventory } from './files.mjs';
import { shaderUses } from './shaders.mjs';
import { rustUses } from './rust.mjs';
import { joinedReport, wasmInventory } from './joined.mjs';

const runtime = root => root === 'page' || root.startsWith('worker:');
function symbols(nodes) {
  const result = [], declarations = new Map(), settings = new Map();
  for (const [file, node] of nodes) {
    if (!node.declarations || !file.startsWith('src/')) continue;
    const names = new Map();
    declarations.set(file, names);
    for (const { name, line, kind, own } of node.declarations) {
      const item = { file, name, line, kind, from: new Set(), who: new Set() };
      if (kind === 'setting') {
        if (!settings.has(own)) settings.set(own, []);
        settings.get(own).push(item);
      } else {
        if (names.has(name)) continue;
        names.set(name, item);
        if (!node.forward.has(name) && node.local.has(own)) item.internal = true;
      }
      result.push(item);
    }
  }
  function use(item, file, who) {
    item.from.add(file);
    for (const root of who) item.who.add(root);
  }
  function take(file, name, by, who, seen) {
    const node = nodes.get(file), names = declarations.get(file);
    if (!names || seen.has(file + '#' + name)) return;
    seen.add(file + '#' + name);
    if (name === '*') for (const key of names.keys()) take(file, key, by, who, seen);
    if (names.has(name)) {
      use(names.get(name), by, who);
      const next = node.forward.get(name);
      if (next) take(next.to, next.from, by, who, seen);
    } else for (const next of node.stars) take(next, name, by, who, seen);
  }
  for (const [file, node] of nodes) {
    if (!node.who.size) continue;
    for (const edge of node.edges) {
      if (edge.mode === 'scan' || edge.mode === 'worker') continue;
      const who = edge.mode === 'type' ? ['types'] : node.who;
      for (const name of edge.names) take(edge.to, name, file, who, new Set());
    }
    for (const key of node.reads ?? []) for (const item of settings.get(key) ?? []) {
      if (file === 'src/engine/render/camera/defaults.ts' || file === 'src/engine/render/frame/export.ts') continue;
      use(item, file, node.who);
    }
  }
  for (const item of result) if (item.internal) use(item, item.file, nodes.get(item.file).who);
  return result;
}

export function reach(files, wasmExports) {
  const nodes = graph(files, Boolean(wasmExports)), rows = [];
  function record({ file, kind, name, line = 1, who, from, internal, stage, symbolType }) {
    const id = kind + ' ' + file + (name ? '#' + name : '');
    const host = nodes.get(file);
    const live = [...host.who].some(runtime);
    let dead = !who.size;
    if (kind === 'setting' && live) dead = ![...who].some(runtime);
    if (kind === 'worker') dead = !who.has('worker:' + file);
    const launchedBy = kind === 'worker' ? [...host.launches].sort() : undefined;
    rows.push({ id, file, kind, name, line, who: [...who].sort(), from: [...from].sort(), internal, launchedBy, dead,
      ...wasmExports && (stage || symbolType) && { stage, symbolType } });
  }
  for (const [file, node] of nodes) if (/^(src|assets|public|data)\//.test(file)) {
    record({ file, kind: node.worker ? 'worker' : category(file), ...node });
  }
  for (const item of [...symbols(nodes), ...shaderUses(files, nodes)]) record(item);
  if (wasmExports) for (const item of rustUses(files, nodes, wasmExports)) record(item);
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}

export function against(waiting, rows) {
  const reasons = new Map(), errors = [];
  for (const { reason, items } of waiting) {
    if (!Array.isArray(items) || !items.length) {
      errors.push('Remove the empty group or list each waiting design by its exact identifier.');
      continue;
    }
    for (const key of items) {
      if (typeof reason !== 'string' || !reason.trim() || reasons.has(key)) errors.push('Give one reason and a next use for ' + key);
      reasons.set(key, reason);
    }
  }
  const fresh = [];
  for (const row of rows) if (row.dead) {
    if (!reasons.has(row.id)) fresh.push(row);
    else { row.waiting = reasons.get(row.id); reasons.delete(row.id); }
  }
  return { fresh, mended: [...reasons.keys()], errors };
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const files = inventory(root), args = process.argv.slice(2);
  if (args.includes('--joined')) {
    const wasm = wasmInventory(root, files);
    const match = args.find(arg => arg.startsWith('--match='))?.slice('--match='.length);
    console.log(JSON.stringify(joinedReport(reach(files, wasm.exports), { match, full: args.includes('--full'), faults: wasm.faults })));
    return;
  }
  const path = join(root, 'tools/checks/dead/dead.json');
  const waiting = JSON.parse(readFileSync(path, 'utf8')), rows = reach(files);
  const { fresh, mended, errors } = against(waiting, rows);
  const less = process.argv.includes('--less');
  if (less && !errors.length) {
    const kept = waiting.map(group => ({ ...group, items: group.items.filter(id => !mended.includes(id)) })).filter(g => g.items.length);
    writeFileSync(path, JSON.stringify(kept, null, 2) + '\n');
  }
  if (process.argv.includes('--json')) console.log(JSON.stringify({ rows, fresh, mended, errors }));
  else {
    for (const { file, line, id } of fresh) console.error(file + ':' + line + ' Unreached ' + id + '. Connect it, remove it or list the waiting design and its next use in tools/checks/dead/dead.json.');
    if (!less) for (const name of mended) console.error('Remove the resolved entry with npm run dead -- --less. ' + name);
    for (const message of errors) console.error(message);
    for (const [kind, items] of Object.entries(Object.groupBy(rows, row => row.kind))) {
      const count = root => items.filter(row => (row.launchedBy ?? row.who).some(root)).length;
      console.log(kind + 's  ' + items.length + ' total, ' + count(x => x === 'page') + ' page, '
        + count(x => x.startsWith('worker:')) + ' worker, '
        + count(x => x === 'tools') + ' tools, ' + count(x => x === 'tests') + ' tests');
    }
    console.log(rows.length + ' checked, ' + rows.filter(r => r.waiting).length + ' waiting, ' + fresh.length + ' new.');
  }
  process.exitCode = fresh.length || errors.length || !less && mended.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
