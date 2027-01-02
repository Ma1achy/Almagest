import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function wasmInventory(root, files) {
  const exports = new Map(), faults = [];
  for (const file of files.keys()) if (file.endsWith('.wasm')) {
    try {
      const module = new WebAssembly.Module(readFileSync(join(root, file)));
      exports.set(file, WebAssembly.Module.exports(module));
    } catch (error) {
      faults.push({ kind: 'wasm-unreadable', file, reason: String(error), next: 'npm run dead -- --joined --full' });
    }
  }
  return { exports, faults };
}

const stateOf = row => row.who.includes('page') ? 'page'
  : row.who.some(root => root.startsWith('worker:')) ? 'worker'
  : row.who.includes('study') ? 'study'
  : row.who.includes('tools') ? 'tool'
  : row.who.includes('tests') ? 'test'
  : row.who.includes('rust') ? 'declared in Rust'
  : row.who.includes('types') ? 'type only' : 'unreached';

export function joinedReport(rows, { match, full, faults = [] } = {}) {
  const entries = rows.filter(row => !match || row.id.includes(match)).map(row => ({ ...row, state: stateOf(row) }));
  const totals = {};
  for (const { state } of entries) totals[state] = (totals[state] ?? 0) + 1;
  const next = match ? `npm run dead -- --joined --match=${match} --full` : 'npm run dead -- --joined --full';
  const findings = entries.filter(row => !['page', 'worker', 'type only', 'declared in Rust'].includes(row.state));
  return {
    summary: { entries: entries.length, reachability: totals, unreadWasmFiles: faults.length },
    units: { entries: 'count', reachability: 'count', unreadWasmFiles: 'count', line: 'source line' },
    faults, rows: (full ? entries : findings.slice(0, 10)).map(row => ({ ...row, next })), next,
    method: 'Static source and Wasm export evidence. A reader is a source reference. This report cannot prove a generated record was drawn.',
  };
}
