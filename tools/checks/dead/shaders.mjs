import { wgslSkeleton } from './wgsl-skeleton.mjs';

export function shaderUses(files, nodes) {
  const definitions = new Map(), symbols = [], work = [];
  const names = new Map(), stages = new Map(), wraps = new Set();
  for (const [file, node] of nodes) {
    if (!file.startsWith('src/') || !file.endsWith('.wgsl')) continue;
    const text = files.get(file).replace(/^(\s*)\/\/ #(?:sky|flow) /gm, '$1');
    for (const m of text.matchAll(/^\s*\/\/ #wraps (\w+)/gm)) wraps.add(m[1]);
    const { fns, vars } = wgslSkeleton(text);
    const defs = new Map(), entries = new Map();
    definitions.set(file, defs);
    function define(kind, name, code) {
      const prefix = kind === 'function' ? 'fn\\s+' : 'var\\s*(?:<[^>]+>\\s*)?';
      const line = text.slice(0, text.search(new RegExp('\\b' + prefix + name + '\\b'))).split('\n').length;
      const symbol = { file, kind, name, line, who: new Set(), from: new Set() };
      defs.set(name, { symbol, code });
      if (!names.has(name)) names.set(name, []);
      names.get(name).push(file);
      symbols.push(symbol);
      const stage = /@(compute|vertex|fragment)\b/.exec(code)?.[1];
      if (stage) {
        symbol.stage = stage;
        if (!stages.has(name)) stages.set(name, []);
        stages.get(name).push(symbol);
        if (!entries.has(stage)) entries.set(stage, []);
        entries.get(stage).push(symbol);
      }
    }
    for (const [name, part] of fns) define('function', name, part);
    for (const [name, part] of vars) define('binding', name, part.text);
    for (const stage of entries.values()) if (stage.length === 1) work.push([stage[0], node.who, file]);
  }
  const scope = new Map();
  function together(group) {
    for (const f of group) for (const { to } of nodes.get(f).edges) if (definitions.has(to)) group.add(to);
    for (const f of group) {
      if (!scope.has(f)) scope.set(f, new Set());
      for (const source of group) scope.get(f).add(source);
    }
  }
  for (const file of definitions.keys()) together(new Set([file]));
  for (const node of nodes.values()) if (node.strings && node.who.size) {
    const modules = node.edges.filter(e => e.mode !== 'scan' && definitions.has(e.to)).map(e => e.to);
    if (modules.length > 1) together(new Set(modules));
  }
  for (const [file, node] of nodes) {
    if (!node.strings || !node.who.size) continue;
    const modules = node.edges.filter(e => e.mode !== 'scan' && definitions.has(e.to)).map(e => e.to);
    const drawsKind = node.edges.some(e => e.mode === 'import' && e.names.includes('drawnKind'));
    for (const mod of modules) {
      if (!nodes.get(mod).from.has(file)) continue;
      const defs = definitions.get(mod);
      for (const [name, { symbol }] of defs) {
        const prefix = /^(vs_|fs_|cs_)/.exec(name)?.[0];
        if (node.strings.has(name) || prefix && node.strings.has(prefix) && node.strings.has(name.slice(prefix.length))) {
          work.push([symbol, node.who, file]);
        }
        const matter = drawsKind && name.endsWith('_pose') && defs.get(name.slice(0, -5) + '_matter');
        if (matter) work.push([symbol, node.who, file], [matter.symbol, node.who, file]);
      }
    }
    for (const text of node.strings) {
      const replaced = /^fn\s+(\w+)\(/.exec(text);
      if (replaced) for (const mod of modules) {
        const part = definitions.get(mod).get(replaced[1]);
        if (part) work.push([part.symbol, node.who, file]);
      }
      for (const entry of stages.get(text) ?? []) {
        if (!modules.length || modules.some(mod => scope.get(mod).has(entry.file))) work.push([entry, node.who, file]);
      }
      const only = names.get(text);
      if (only?.length === 1 && /[a-z][A-Z]|_/.test(text)) {
        const { symbol } = definitions.get(only[0]).get(text);
        if (symbol.kind === 'function') work.push([symbol, node.who, file]);
      }
      if (!text.includes('(')) continue;
      const body = text.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, '');
      if (/\b(?:fn\s+\w+|texture\w+\s*\()/.test(body)) {
        for (const word of new Set(body.match(/\b\w+\b/g))) {
          const found = names.get(word);
          if (!found || found.length !== 1 && !modules.length) continue;
          for (const mod of found) {
            if (found.length > 1 && !modules.includes(mod)) continue;
            const { symbol } = definitions.get(mod).get(word);
            if (symbol.kind === 'binding') work.push([symbol, node.who, file]);
          }
        }
      }
      for (const call of body.matchAll(/(?<!fn )\b(\w+)\s*\(/g)) {
        const found = names.get(call[1]);
        if (!found) continue;
        for (const mod of found) if (modules.includes(mod) || found.length === 1 && (call[1].includes('_') || body.includes('fn '))) {
          work.push([definitions.get(mod).get(call[1]).symbol, node.who, file]);
        }
      }
    }
  }
  for (const [file, defs] of definitions) {
    for (const [name, { symbol }] of defs) {
      if (wraps.has(name) || wraps.has('gas') && name === 'vt_gas_direct_with_heights') work.push([symbol, nodes.get(file).who, file]);
    }
  }
  for (const [symbol, who, from] of work) {
    const { file, name } = symbol;
    const matched = [...who].filter(x => x !== 'types' && nodes.get(file).who.has(x));
    const incoming = matched.filter(x => !symbol.who.has(x));
    if (matched.length) symbol.from.add(from);
    if (!incoming.length) continue;
    for (const root of incoming) symbol.who.add(root);
    if (symbol.kind === 'binding') continue;
    const part = definitions.get(file).get(name).code;
    const locals = new Set([...part.matchAll(/\b(?:let|var|const)\s*(?:<[^>]*>)?\s*(\w+)|(\w+)\s*:/g)].map(m => m[1] ?? m[2]));
    const body = part.slice(part.indexOf('{'));
    for (const word of new Set(body.match(/(?<!\.\s*)\b[A-Za-z_]\w*\b/g))) {
      if (locals.has(word) || !names.has(word)) continue;
      const targets = names.get(word);
      const visible = targets.filter(f => scope.get(file).has(f));
      const own = definitions.get(file).has(word);
      const candidates = own ? [file] : visible.length ? visible : targets;
      for (const target of candidates) {
        const ref = definitions.get(target).get(word).symbol;
        if (ref.kind === 'function' && !new RegExp('\\b' + word + '\\s*\\(').test(body)) continue;
        work.push([ref, new Set(incoming), file + '#' + name]);
      }
    }
  }
  return symbols;
}
