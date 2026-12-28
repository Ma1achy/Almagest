import { broken } from '../../../core/result';

function normalisePath(path: string): string {
  const out: string[] = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0 || out[out.length - 1] === '..') out.push('..');
      else out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

export function resolveWgslModule(entry: string, sources: Readonly<Record<string, string>>): string {
  const seen = new Set<string>();
  const visit = (path: string): string => {
    if (seen.has(path)) return '';
    seen.add(path);
    const src = sources[path];
    if (src === undefined) broken(`WGSL import not found: ${path}`);
    return src.replace(/^\/\/\s*#import\s+(.+)$/gm, (_line, rel: string) =>
      visit(normalisePath(`${dirname(path)}/${rel.trim()}`)),
    );
  };
  return visit(normalisePath(entry));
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
