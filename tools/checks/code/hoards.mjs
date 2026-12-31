import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const HOARD_SAYS = {
  hoard: 'A map at the top of a file that only grows fills the 4 GB that a page shares with its workers. Keep it with ledger.map or BoundedMap, or fill it from a list that is written down.',
};
const GROWS = new Set(['set', 'add']), LETS_GO = new Set(['delete', 'clear']);

/** Maps and sets at the top of a maker or a kind to which a function adds and from which nothing is ever taken. */
export function hoardPlaces(files) {
  const out = [];
  for (const [file, text] of files) {
    if (!/^src\/(makers|kinds)\/.*\.ts$/.test(file) || !/new (Map|Set)\b/.test(text)) continue;
    const tree = treeOf(file, text), tops = new Map();
    for (const statement of tree.statements) if (ts.isVariableStatement(statement)) for (const { name, initializer } of statement.declarationList.declarations)
      if (ts.isIdentifier(name) && initializer && ts.isNewExpression(initializer) && ['Map', 'Set'].includes(initializer.expression.getText(tree)) && !initializer.arguments?.length) tops.set(name.text, { at: name, grows: false, bound: false });
    if (!tops.size) continue;
    (function walk(node, inFunction) {
      const inside = inFunction || ts.isFunctionLike(node);
      if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && tops.has(node.expression.text) && ts.isCallExpression(node.parent) && node.parent.expression === node) {
        const map = tops.get(node.expression.text);
        if (inside && GROWS.has(node.name.text)) map.grows = true;
        if (LETS_GO.has(node.name.text)) map.bound = true;
      }
      if (ts.isIdentifier(node) && tops.has(node.text) && ts.isCallExpression(node.parent) && node.parent.arguments.includes(node)) tops.get(node.text).bound = true;
      ts.forEachChild(node, child => walk(child, inside));
    })(tree, false);
    for (const [name, { at, grows, bound }] of tops) if (grows && !bound)
      out.push({ rule: 'hoard', file, line: tree.getLineAndCharacterOfPosition(at.getStart(tree)).line + 1, key: `${file}: ${name}`, what: `lets ${name} only grow` });
  }
  return out;
}
