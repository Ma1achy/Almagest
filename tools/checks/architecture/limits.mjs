import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const LIMIT_SAYS = {
  'own-limit': 'A time limit of its own fails a test on a slow machine. Leave it out: the suite allows every test ten minutes.',
};
const SUITE_LIMIT_MS = 600000;
const TESTS = new Set(['it', 'test', 'beforeAll', 'afterAll', 'beforeEach', 'afterEach']);
const rootOf = node => ts.isIdentifier(node) ? node.text
  : ts.isPropertyAccessExpression(node) || ts.isCallExpression(node) ? rootOf(node.expression)
    : ts.isTaggedTemplateExpression(node) ? rootOf(node.tag) : '';

export function limitPlaces(files) {
  const out = [];
  for (const [file, text] of files) {
    if (!/^(tests\/unit|tools)\/.*\.(ts|mjs)$/.test(file) || file.startsWith('tools/studies/') || !/\b(it|test|before\w+|after\w+)\b/.test(text)) continue;
    const tree = treeOf(file, text);
    (function walk(node) {
      const last = ts.isCallExpression(node) && node.arguments.length > 1 ? node.arguments.at(-1) : null;
      if (last && ts.isNumericLiteral(last) && ts.isExpressionStatement(node.parent) && TESTS.has(rootOf(node.expression))
        && Number(last.getText(tree).replaceAll('_', '')) <= SUITE_LIMIT_MS) {
        const line = tree.getLineAndCharacterOfPosition(last.getStart(tree)).line + 1;
        out.push({ rule: 'own-limit', file, line, key: `${file}: ${last.getText(tree)}`, what: `sets ${last.getText(tree)} ms` });
      }
      ts.forEachChild(node, walk);
    })(tree);
  }
  return out;
}
