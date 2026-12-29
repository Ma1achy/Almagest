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
