import { broken } from '../../../../core/result';

export function reachableShader(code: string, roots?: readonly string[]): string {
  const declarations = new Map<string, { start: number; end: number; references: string[] }>();
  const source = code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, text => ' '.repeat(text.length));
  const reachable = new Set(roots);
  const definition = roots
    ? /^(?:@\w+(?:\([^)]*\))?\s+)*(?:fn|struct|const|override|var<[^>]*>)\s+(\w+)\b/gm
    : /^(?:fn|struct|const|var<private>)\s+(\w+)\b/gm;
  let cursor = 0;
  for (const match of source.matchAll(definition)) {
    const start = match.index;
    if (start < cursor) continue;
    const name = match[1]!;
    if (declarations.has(name)) broken('Give each surface shader declaration a unique name');
    const outside = source.slice(cursor, start);
    for (const word of outside.match(/\w+/g) ?? []) reachable.add(word);
    if (/@(?:fragment|vertex|compute)\b[^;{}]*$/.test(outside)) reachable.add(name);
    let end = start, depth = 0;
    do {
      const token = source[end++];
      if (token === '{') depth++;
      if (token === '}' && --depth === 0) break;
      if (token === ';' && depth === 0) break;
    } while (end < source.length);
    if (depth) broken('Close the surface shader declaration ' + name);
    const references = source.slice(start + match[0].length, end).match(/\w+/g) ?? [];
    const leading = outside.trim() ? start : cursor;
    declarations.set(name, { start: leading, end, references });
    cursor = end;
  }
  for (const word of source.slice(cursor).match(/\w+/g) ?? []) reachable.add(word);
  for (const name of roots ?? []) {
    if (!declarations.has(name)) broken('Export the requested shader declaration ' + name);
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
