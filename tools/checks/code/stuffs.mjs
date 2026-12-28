// What a stuff is stands in one table, src/core/physics/matter/substances. Read by the syntax tree, for tools/checks/rules.mjs.
import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const STUFF_SAYS = {
  stuff: 'What a stuff weighs, how stiff it is and how it holds and leads heat stand once, in src/core/physics/matter/substances. Read them from there (SUBSTANCES, stuffById), or add the stuff to that table.',
};
const HOME = 'src/core/physics/matter/substances/';
const PROPERTIES = new Set(['densityKgM3', 'youngPa', 'poisson', 'lossFactor', 'heatHeldJKgK', 'heatLedWMK', 'heldJKgK', 'ledWMK', 'expansionPerK', 'inertiaJm2Ks05']);
const OF_A_FLUID = 'soundMps';
const isNumber = n => ts.isNumericLiteral(n) && Number(n.text) !== 0 || ts.isPrefixUnaryExpression(n) && ts.isNumericLiteral(n.operand);

export function stuffPlaces(files) {
  const out = [];
  for (const [file, text] of files) {
    if (!/^src\/.*\.ts$/.test(file) || file.endsWith('.d.ts') || file.startsWith(HOME)) continue;
    const tree = treeOf(file, text);
    const named = p => p.name && (ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name)) ? p.name.text : null, fluid = n => n.parent.properties.some(p => named(p) === OF_A_FLUID);
    const visit = n => {
      if (ts.isPropertyAssignment(n) && PROPERTIES.has(named(n)) && isNumber(n.initializer) && !fluid(n)) {
        const what = `${n.name.text}: ${n.initializer.getText(tree)}`;
        out.push({ rule: 'stuff', file, line: tree.getLineAndCharacterOfPosition(n.getStart(tree)).line + 1, key: `${file.split('/').slice(-2).join('/')}: ${what}`, what });
      }
      ts.forEachChild(n, visit);
    };
    visit(tree);
  }
  return out;
}
