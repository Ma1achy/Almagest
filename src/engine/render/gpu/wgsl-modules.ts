import { broken } from '../../../core/result';
import { resolveWgslImports } from './wgsl-imports.mjs';

export function resolveWgslModule(entry: string, sources: Readonly<Record<string, string>>): string {
  return resolveWgslImports(entry, (path) => {
    const src = sources[path];
    if (src === undefined) broken(`WGSL import not found: ${path}`);
    return src;
  });
}

function linesOf(code: string, mark: string): { start: number; end: number } {
  const found = [...code.matchAll(new RegExp(`^[ \\t]*// #${mark}\\n`, 'gm'))];
  if (found.length !== 1) broken(`The shader has ${found.length} lines "#${mark}"`);
  return { start: found[0]!.index, end: found[0]!.index + found[0]![0].length };
}

export function wgslPart(code: string, name: string): string {
  const start = linesOf(code, `part ${name}`), end = linesOf(code, `end ${name}`);
  if (end.start < start.end) broken(`The part "${name}" ends before it begins`);
  return code.slice(start.end, end.start);
}

export function withWgslPart(code: string, name: string, change: (lines: string) => string): string {
  const lines = wgslPart(code, name), { end } = linesOf(code, `part ${name}`);
  return code.slice(0, end) + change(lines) + code.slice(end + lines.length);
}

export function withWgslCount(code: string, name: string, statements: string): string {
  const { start, end } = linesOf(code, `count ${name}`);
  return `${code.slice(0, start)}${statements}\n${code.slice(end)}`;
}

export const plainWgsl = (code: string): string => code.replace(/^[ \t]*\/\/ #(?:part|end|count) \w+\n/gm, '');

export function withoutBlocks(code: string, ...names: string[]) {
  for (const name of names) {
    const before = code.split('// #place ' + name + '-begin');
    const after = before[1]?.split('// #place ' + name + '-end');
    if (before.length !== 2 || after?.length !== 2) broken('Mark one optional shader block for ' + name);
    code = before[0]! + after[1]!;
  }
  return code;
}
