import { dirname } from 'node:path';

const erase = text => text.replace(/[^\n]/g, ' ');
const rustText = text => text.replace(/\/\/[^\n]*|\/\*[^]*?\*\/|\b(?:br|r)(#*)"[^]*?"\1|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\\n])'/g, part => erase(part));
const id = fn => `${fn.file}#${fn.name}`;

function functions(file, text) {
  const code = rustText(text), rows = [];
  const brackets = { '{': [], '[': [], '(': [] }, closes = { '}': '{', ']': '[', ')': '(' }, endOf = new Map();
  for (const match of code.matchAll(/[{}()[\]]/g)) {
    const token = match[0], opened = brackets[token];
    if (opened) opened.push(match.index);
    else if (brackets[closes[token]].length) endOf.set(brackets[closes[token]].pop(), match.index);
  }
  const testBlocks = [...code.matchAll(/#\s*\[\s*cfg\s*\(\s*test\s*\)\s*\]\s*mod\s+\w+\s*\{/g)];
  const implementations = [...code.matchAll(/\bimpl\s+(?:<[^;{}]*?>\s*)?(?:[\w:<>]+\s+for\s+)?(\w+)[^;{}]*\{/g)];
  for (const match of code.matchAll(/((?:#\s*\[[^\n]*\]\s*)*)(?:(?:pub(?:\([^)]*\))?|unsafe|async|extern|const)\s+)*\bfn\s+(\w+)\s*(?:<[^{};]*?>\s*)?\(/g)) {
    const parametersEnd = endOf.get(match.index + match[0].length - 1);
    if (parametersEnd === undefined) continue;
    let open = parametersEnd + 1;
    while (open < code.length && code[open] !== '{' && code[open] !== ';') open = (endOf.get(open) ?? open) + 1;
    const end = endOf.get(open);
    if (end === undefined) continue;
    const encloses = block => block.index < open && open < endOf.get(block.index + block[0].length - 1);
    const name = match[2], declaration = code.indexOf('fn ' + name, match.index);
    const owner = implementations.findLast(encloses)?.[1];
    const line = code.slice(0, declaration === -1 ? match.index : declaration).split('\n').length;
    const attrs = text.slice(match.index, match.index + match[1].length);
    const exportName = /\bexport_name\s*=\s*"([^"]+)"/.exec(attrs)?.[1] ?? (/\bno_mangle\b/.test(attrs) ? name : undefined);
    const test = /#\s*\[\s*(?:test|cfg\s*\(\s*test\s*\))\s*\]/.test(attrs) || testBlocks.some(encloses);
    rows.push({ file, kind: 'rust-function', name: owner ? `${owner}::${name}` : name,
      simple: name, owner, line, exportName, test, body: code.slice(open + 1, end), who: new Set(), from: new Set() });
  }
  return rows;
}

function crateOf(files, file) {
  for (let dir = dirname(file); dir !== '.'; dir = dirname(dir)) {
    const manifest = dir + '/Cargo.toml';
    if (files.has(manifest)) return manifest;
  }
}

function modName(file) {
  return file.replace(/\/mod\.rs$/, '').replace(/\.rs$/, '').split('/').at(-1);
}

function candidates(caller, scope, simple, prefix) {
  const names = scope.get(simple) ?? [];
  if (prefix === 'Self' && caller.owner) return names.filter(fn => fn.file === caller.file && fn.owner === caller.owner);
  if (prefix && prefix !== 'self' && prefix !== 'super') return names.filter(fn => fn.owner === prefix || modName(fn.file) === prefix);
  const local = names.filter(fn => fn.file === caller.file && !fn.owner);
  if (local.length) return local;
  const other = names.filter(fn => !fn.owner);
  return other.length === 1 ? other : [];
}

export function rustUses(files, nodes, wasmExports) {
  const crates = new Map(), exported = new Map(), rows = [], queue = [];
  for (const [file, exports] of wasmExports) {
    const readers = [...nodes].filter(([, node]) => node.edges.some(edge => edge.to === file && edge.mode !== 'scan'));
    const symbols = exports.map(({ name, kind }) => {
      const symbol = { file, kind: 'wasm-export', name, symbolType: kind, line: 1, who: new Set(), from: new Set() };
      for (const [reader, node] of readers) if (node.reads?.has(name)) for (const root of node.who) {
        if (root === 'types') continue;
        symbol.who.add(root);
        symbol.from.add(reader);
      }
      return symbol;
    });
    exported.set(file, symbols);
    rows.push(...symbols);
  }
  for (const [file, source] of files) {
    if (!file.startsWith('src/') || !file.endsWith('.rs')) continue;
    const crate = crateOf(files, file);
    if (!crate) continue;
    if (!crates.has(crate)) crates.set(crate, []);
    crates.get(crate).push(...functions(file, source));
  }
  function mark(row, root, from) {
    row.from.add(from);
    if (row.who.has(root)) return;
    row.who.add(root);
    queue.push([row, root]);
  }
  for (const [manifest, fns] of crates) {
    const folder = dirname(dirname(manifest)), ownExports = fns.filter(fn => fn.exportName);
    const binaries = [...exported].filter(([file]) => dirname(file) === folder);
    for (const [, symbols] of binaries) for (const symbol of symbols) {
      const own = ownExports.find(fn => fn.exportName === symbol.name);
      if (own) for (const root of symbol.who) mark(own, root, id(symbol));
    }
    const scope = Map.groupBy(fns, fn => fn.simple);
    for (const fn of fns) {
      if (fn.test) mark(fn, 'tests', fn.file);
      fn.calls = new Set();
      for (const match of fn.body.matchAll(/(?<![.\w])(?:(\w+)::)*\b(\w+)(?:::\s*<[^;{}]*?>)?\s*\(/g)) {
        const [, prefix, simple] = match;
        for (const called of candidates(fn, scope, simple, prefix)) fn.calls.add(called);
      }
    }
    rows.push(...fns);
  }
  for (const [fn, root] of queue) for (const called of fn.calls) if (!called.test || root === 'tests') mark(called, root, id(fn));
  const byFile = Map.groupBy(rows.filter(row => row.kind === 'rust-function'), row => row.file);
  for (const [file, fns] of byFile) rows.push({ file, kind: 'rust-source', who: new Set(fns.flatMap(fn => [...fn.who])),
    from: new Set(fns.flatMap(fn => [...fn.from].filter(from => !from.startsWith(file + '#')))) });
  return rows;
}
