/**
 * How large a shader is once every function stands where it is called, which is what a driver compiles: words of the text, each function's counted again at each of its calls.
 * The text itself says little: one more call of a function that calls others may add a whole world to it.
 */
export interface Inlined { bodies: Map<string, string>; words: number; calls: Map<string, number>; own: Map<string, number>; /** Names of the bindings that some function it reaches reads: those a layout made from the text has. */ bindings: string[] }
export function inlined(code: string, entry: string): Inlined {
  const text = code.replace(/\/\/.*$/gm, ''), bodies = new Map<string, string>();
  for (const m of text.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    let i = text.indexOf('{', m.index), deep = 0; const from = i;
    do { if (text[i] === '{') deep++; else if (text[i] === '}') deep--; i++; } while (deep);
    bodies.set(m[1]!, text.slice(from, i));
  }
  const words = new Map<string, number>(), called = new Map<string, Map<string, number>>(), sum = new Map<string, number>();
  for (const [name, body] of bodies) {
    words.set(name, body.match(/\w+|[^\s\w]/g)!.length);
    const to = new Map<string, number>(); for (const [, f] of body.matchAll(/\b(\w+)\s*\(/g)) if (bodies.has(f!)) to.set(f!, (to.get(f!) ?? 0) + 1);
    called.set(name, to);
  }
  const size = (f: string): number => { let s = sum.get(f); if (s === undefined) { s = words.get(f)!; for (const [g, n] of called.get(f)!) s += n * size(g); sum.set(f, s); } return s; };
  const calls = new Map([[entry, 1]]), order: string[] = [], seen = new Set<string>(), walk = (f: string) => { if (seen.has(f)) return; seen.add(f); for (const g of called.get(f)!.keys()) walk(g); order.unshift(f); };
  walk(entry); for (const f of order) for (const [g, n] of called.get(f)!) calls.set(g, (calls.get(g) ?? 0) + n * calls.get(f)!);
  const bound = [...text.matchAll(/@group\(\d+\)\s*@binding\(\d+\)\s*var(?:<[^>]*>)?\s+(\w+)\s*:/g)].map(m => m[1]!), read = new Set(order.flatMap(f => bodies.get(f)!.match(/\b[a-zA-Z_]\w*\b/g) ?? []));
  return { bodies, words: size(entry), calls, own: words, bindings: bound.filter(n => read.has(n)).sort() };
}
