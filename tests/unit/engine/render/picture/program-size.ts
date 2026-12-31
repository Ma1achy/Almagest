const CALL = /(\w+)\s*\(/g, BRANCH = /\b(if|for|while|loop|switch|select)\b/g;

function bodyFrom(code: string, start: number): string {
  let at = code.indexOf('{', start), deep = 0;
  do { deep += code[at] === '{' ? 1 : code[at] === '}' ? -1 : 0; at++; } while (deep);
  return code.slice(start, at);
}

export function storeReads(code: string, entry: string): number {
  const bare = code.replace(/\/\/[^\n]*/g, ''), stores = [...bare.matchAll(/var<storage[^>]*>\s*(\w+)/g)].map(([, name]) => name!);
  const read = new RegExp(`\\b(?:${stores.join('|')})\\s*\\[`, 'g'), bodies = new Map<string, string>(), whole = new Map<string, number>();
  for (const { index, 1: name } of bare.matchAll(/^(?:@\w+(?:\([^)]*\))?\s*)*fn (\w+)/gm)) bodies.set(name!, bodyFrom(bare, index));
  const walk = (name: string): number => {
    const known = whole.get(name), body = bodies.get(name)!;
    if (known !== undefined) return known;
    const all = [...body.matchAll(CALL)].reduce((sum, [, word]) => sum + (word !== name && bodies.has(word!) ? walk(word!) : 0), body.match(read)?.length ?? 0);
    whole.set(name, all);
    return all;
  };
  return walk(entry);
}

export function programSize(code: string, entry: string): { readonly lines: number; readonly branches: number; readonly inlined: number } {
  const bare = code.replace(/\/\/[^\n]*/g, ''), bodies = new Map<string, string>();
  for (const { index, 1: name } of bare.matchAll(/^(?:@\w+(?:\([^)]*\))?\s*)*fn (\w+)/gm)) bodies.set(name!, bodyFrom(bare, index));
  const calls = new Map([...bodies].map(([name, body]) => [name, [...body.matchAll(CALL)].map(([, word]) => word!).filter(word => word !== name && bodies.has(word))]));
  const reached = new Set<string>(), whole = new Map<string, number>();
  const linesOf = (name: string) => bodies.get(name)!.split('\n').filter(line => line.trim()).length;
  const walk = (name: string): number => {
    const known = whole.get(name);
    if (known !== undefined) return known;
    reached.add(name);
    const all = calls.get(name)!.reduce((sum, call) => sum + walk(call), linesOf(name));
    whole.set(name, all);
    return all;
  };
  const inlined = walk(entry);
  return { lines: [...reached].reduce((sum, name) => sum + linesOf(name), 0), branches: [...reached].reduce((sum, name) => sum + (bodies.get(name)!.match(BRANCH)?.length ?? 0), 0), inlined };
}
