import ts from 'typescript';

type Stages = Record<string, Record<string, string>>;

const counts: Stages = {
  'planet-sites/land/ground/relief.ts': { world: 'world', sheetPlaces: 'sheet' },
  'planet-sites/living/ground/relief.ts': { fill: 'point', livingSheet: 'outside', livingPlaces: 'causePoint' },
  'fields/near.ts': { groundPage: 'page' },
};

const timers: Stages = {
  'planet-sites/living/ground/relief.ts': { livingSheet: 'ground', livingPlaces: 'ground' },
  'fields/near.ts': { worldFor: 'map' },
  'planet-sites/living/ground/causes.ts': { read: 'climate', making: 'climate' },
  'sites/grown.ts': { mixing: 'wood', thrive: 'herbs', loadAt: 'herbs' },
  'sites/wood/canopy.ts': { canopyOf: 'wood' },
  'sites/borne.ts': { onTree: 'borne', freeing: 'stones' },
  'tree/form.ts': { formOf: 'form' },
  'tree/parts.ts': { wholeOf: 'form' },
};

/** What a stage was asked for, in the names of its own arguments: parts.groundOf holds each tile once, however many blocks of it are made. */
const asked: Record<string, string> = { livingPlaces: '`${face},${page.x0},${page.y0}`' };

/** How much a call counts for, one where nothing is said. Of the places of living ground those of the causes count, by their points: their pages have a border of twelve cells. */
const counted: Record<string, string> = { livingPlaces: '(page.nx === 89 ? nx * ny : 0)' };

export function stagesOf(countOnly: boolean): string[] { return Object.keys(countOnly ? counts : timers); }

export function timed(path: string, source: string, countOnly = false, met?: Set<string>): string {
  const stage = stagesOf(countOnly).find(end => path.endsWith('/' + end));
  if (!stage) return source;
  met?.add(stage);
  const names = (countOnly ? counts : timers)[stage]!;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const edits: { start: number; end: number; part: string; of?: string; by?: string }[] = [];
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isArrowFunction(node.initializer)) {
      const part = names?.[node.name.getText(file)], body = node.initializer.body;
      if (part && ts.isBlock(body)) edits.push({ start: body.getStart(file) + 1, end: body.end - 1, part });
    } else if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name && node.body) {
      const part = names?.[node.name.getText(file)];
      if (part) edits.push({ start: node.body.getStart(file) + 1, end: node.body.end - 1, part, of: asked[node.name.getText(file)], by: counted[node.name.getText(file)] });
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  if (edits.length !== Object.keys(names).length) throw Error('Update the placement timers for ' + path);
  for (const { start, end, part, of, by } of edits.reverse()) {
    if (countOnly) {
      const counter = 'globalThis.parts.' + part + 'N';
      source = source.slice(0, start) + `${counter} = (${counter} ?? 0) + ${by ?? 1};` + source.slice(start);
      continue;
    }
    source = source.slice(0, start) + `
      const was = globalThis.spent, then = performance.now();
      try { ${source.slice(start, end)} } finally {
        const ms = performance.now() - then - (globalThis.spent - was);
        globalThis.spent += ms;
        const stats = globalThis.parts;
        stats.${part} = (stats.${part} ?? 0) + ms;
        stats.${part}N = (stats.${part}N ?? 0) + 1;${of ? `
        (stats.${part}Of ??= {})[${of}] = true;` : ''}
      }` + source.slice(end);
  }
  return source;
}
