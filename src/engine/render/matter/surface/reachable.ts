import { broken } from '../../../../core/result';

// a function is reached where it is called, and not where a field or a value has its name
const named = (text: string) => Array.from(text.matchAll(/(\w+)\s*(\()?/g)).flatMap(([, word, calls]) => calls ? [word!, word! + '('] : [word!]);

export function reachableShader(code: string, roots?: readonly string[]): string {
  const declarations = new Map<string, { start: number; end: number; references: string[] }>();
  const source = code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, text => ' '.repeat(text.length));
  const reachable = new Set(roots?.flatMap(name => [name, name + '(']));
  const definition = roots
    ? /^(?:@\w+(?:\([^)]*\))?\s+)*(fn|struct|const|override|var<[^>]*>)\s+(\w+)\b/gm
    : /^(fn|struct|const|var<private>)\s+(\w+)\b/gm;
  let cursor = 0;
  for (const match of source.matchAll(definition)) {
    const start = match.index;
    if (start < cursor) continue;
    const name = match[2]! + (match[1] === 'fn' ? '(' : '');
    if (declarations.has(name)) broken('Give each surface shader declaration a unique name');
    const outside = source.slice(cursor, start);
    for (const word of named(outside)) reachable.add(word);
    if (/@(?:fragment|vertex|compute)\b[^;{}]*$/.test(outside)) reachable.add(name);
    let end = start, depth = 0;
    do {
      const token = source[end++];
      if (token === '{') depth++;
      if (token === '}' && --depth === 0) break;
      if (token === ';' && depth === 0) break;
    } while (end < source.length);
    if (depth) broken('Close the surface shader declaration ' + match[2]);
    const references = named(source.slice(start + match[0].length, end));
    const leading = outside.trim() ? start : cursor;
    declarations.set(name, { start: leading, end, references });
    cursor = end;
  }
  for (const word of named(source.slice(cursor))) reachable.add(word);
  for (const name of roots ?? []) {
    if (!declarations.has(name) && !declarations.has(name + '(')) broken('Export the requested shader declaration ' + name);
  }
  for (const name of reachable) {
    const declaration = declarations.get(name);
    if (declaration) for (const word of declaration.references) reachable.add(word);
  }
  const retained = roots ? code : source;
  let result = '';
  cursor = 0;
  for (const [name, { start, end }] of declarations) {
    if (reachable.has(name)) continue;
    result += retained.slice(cursor, start);
    cursor = end;
  }
  return (result + retained.slice(cursor)).replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n');
}

// a value kept outside every function that one shader writes and never reads is left out with what writes it, unless the writing calls a function of the shader
export function withoutUnread(code: string): string {
  const called = new Set(Array.from(code.matchAll(/\bfn (\w+)/g), ([, name]) => name!));
  for (let text = code; ;) {
    const uses = new Map<string, number>(), writes = new Map<string, number>();
    for (const [word] of text.matchAll(/\b[A-Za-z_]\w*/g)) uses.set(word, (uses.get(word) ?? 0) + 1);
    for (const [, name, value] of text.matchAll(/^ *(\w+) = ([^;]*);$/gm)) {
      const words: string[] = value!.match(/\b[A-Za-z_]\w*/g) ?? [];
      if (!words.includes(name!) && !words.some(word => called.has(word))) writes.set(name!, (writes.get(name!) ?? 0) + 1);
    }
    const unread = new Set(Array.from(text.matchAll(/^var<private> (\w+)/gm), ([, name]) => name!).filter(name => uses.get(name) === 1 + (writes.get(name) ?? 0)));
    if (!unread.size) return text;
    text = text.replace(/^(?:var<private> (\w+)\b[^;]*| *(\w+) = [^;]*);\n/gm, (line, held, written) => unread.has(held ?? written) ? '' : line);
  }
}
