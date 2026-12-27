import ts from 'typescript';

const timers: Record<string, Record<string, string>> = {
  'living/relief.ts': { livingSheet: 'ground', livingPlaces: 'ground' },
  'fields/near.ts': { worldFor: 'map' },
  'living/causes.ts': { read: 'climate', making: 'climate' },
  'sites/grown.ts': { mixing: 'wood', thrive: 'herbs', loadAt: 'herbs' },
  'sites/canopy.ts': { canopyOf: 'wood' },
  'sites/borne.ts': { onTree: 'borne', freeing: 'stones' },
  'tree/form.ts': { formOf: 'form' },
  'tree/parts.ts': { wholeOf: 'form' },
};

export function timed(path: string, source: string): string {
  const names = timers[path.split('/').slice(-2).join('/')];
  if (!names) return source;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const edits: { start: number; end: number; part: string }[] = [];
  function visit(node: ts.Node) {
    if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name && node.body) {
      const part = names?.[node.name.getText(file)];
      if (part) edits.push({ start: node.body.getStart(file) + 1, end: node.body.end - 1, part });
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  if (edits.length !== Object.keys(names).length) throw Error('Update the placement timers for ' + path);
  for (const { start, end, part } of edits.reverse()) {
    source = source.slice(0, start) + `
      const was = globalThis.spent, then = performance.now();
      try { ${source.slice(start, end)} } finally {
        const ms = performance.now() - then - (globalThis.spent - was);
        globalThis.spent += ms;
        const stats = globalThis.parts;
        stats.${part} = (stats.${part} ?? 0) + ms;
        stats.${part}N = (stats.${part}N ?? 0) + 1;
      }` + source.slice(end);
  }
  return source;
}
