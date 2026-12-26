/**
 * Include-once `// #import` resolution for WGSL split across modules. The semantics match
 * tools/validate-wgsl.mjs, so the source the device compiles is the source the validator checked:
 * an import line is replaced depth-first by the imported file, paths resolve relative to the
 * importing file, and a file already included anywhere in the module resolves to nothing.
 */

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

/**
 * Resolves `entry` against `sources`, a map from slash-separated paths (all relative to one root)
 * to WGSL text. Throws on an import that is not in the map, so a missing module fails loudly at
 * pipeline creation rather than as a WGSL compile error.
 */
export function resolveWgslModule(entry: string, sources: Readonly<Record<string, string>>): string {
  const seen = new Set<string>();
  const visit = (path: string): string => {
    if (seen.has(path)) return '';
    seen.add(path);
    const src = sources[path];
    if (src === undefined) throw new Error(`WGSL import not found: ${path}`);
    return src.replace(/^\/\/\s*#import\s+(.+)$/gm, (_line, rel: string) =>
      visit(normalisePath(`${dirname(path)}/${rel.trim()}`)),
    );
  };
  return visit(normalisePath(entry));
}

/**
 * Named parts of a shader, for the passes that are put together from pieces of it:
 *
 *   // #part NAME … // #end NAME    lines that another shader takes by this name; parts may stand in one another
 *   // #count NAME                  a line where a counting replay puts its statements
 *
 * The device never sees these lines: `plainWgsl` takes them out.
 */
function linesOf(code: string, mark: string): { start: number; end: number } {
  const found = [...code.matchAll(new RegExp(`^[ \\t]*// #${mark}\\n`, 'gm'))];
  if (found.length !== 1) throw new Error(`The shader has ${found.length} lines "#${mark}"`);
  return { start: found[0]!.index, end: found[0]!.index + found[0]![0].length };
}

/** The lines of the part, with the marks that stand in it. */
export function wgslPart(code: string, name: string): string {
  const start = linesOf(code, `part ${name}`), end = linesOf(code, `end ${name}`);
  if (end.start < start.end) throw new Error(`The part "${name}" ends before it begins`);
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
