/**
 * An entry point with its work taken out: every type and constant of the module, the resources the entry really uses
 * (followed through its calls) and an empty body that names them. A pipeline made from it is checked against its layout, bind groups
 * and dispatches exactly as the real one is, but compiles at once. Plain function: it also runs inside the page.
 */
export function wgslSkeleton(source, entry) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  // Top-level pieces: up to a ';' or a closing brace outside every bracket.
  const parts = []; let depth = 0, from = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '{') depth++; else if (c === '}') { if (--depth === 0) { parts.push(code.slice(from, i + 1)); from = i + 1; } } else if (c === ';' && depth === 0) { parts.push(code.slice(from, i + 1)); from = i + 1; }
  }
  const keep = [], fns = new Map(), vars = new Map();
  for (const p of parts) {
    const fn = /(?:^|\s)fn\s+(\w+)\s*\(/.exec(p), res = /@binding[\s\S]*?\bvar\s*(<[^>]*>)?\s*(\w+)\s*:/.exec(p);
    if (fn && p.includes('{')) fns.set(fn[1], p); else if (res) vars.set(res[2], { text: p, buffer: !!res[1] }); else keep.push(p);
  }
  if (entry === undefined) return { fns, vars };
  if (!fns.has(entry)) return null;
  const seen = new Set([entry]), used = new Set(), todo = [entry];
  while (todo.length) {
    const text = fns.get(todo.pop());
    // A parameter or a local of a resource's name is not the resource, nor is a member.
    const own = new Set([...text.matchAll(/\b(?:let|var|const)\s*(?:<[^>]*>)?\s*(\w+)|(\w+)\s*:/g)].map(m => m[1] ?? m[2]));
    for (const [w] of text.matchAll(/(?<!\.\s*)\b[A-Za-z_]\w*\b/g)) {
      if (own.has(w)) continue;
      if (vars.has(w)) used.add(w);
      if (fns.has(w) && !seen.has(w)) { seen.add(w); todo.push(w); }
    }
  }
  const size = /@workgroup_size\s*\([^)]*\)/.exec(fns.get(entry))?.[0] ?? '@workgroup_size(1)';
  return { calls: [...seen].reduce((a, f) => a + fns.get(f).length, 0),
    code: `${keep.join('\n')}\n${[...used].map(v => vars.get(v).text).join('\n')}\n@compute ${size} fn ${entry}() {\n${[...used].map(v => vars.get(v).buffer ? `_ = &${v};` : `_ = ${v};`).join('\n')}\n}` };
}
