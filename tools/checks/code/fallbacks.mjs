import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const FALLBACK_SAYS = {
  fallback: 'A source failed here and something else takes its place without a word. Hand the failure on, or tell it: with noteFault, as a fault of the reading, or as late.',
};

const unwrapped = node => { while (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) node = node.expression; return node; };
function resultOf(test) {
  let node = unwrapped(test), fails = false;
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) { fails = true; node = unwrapped(node.operand); }
  while (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) node = unwrapped(node.left);
  return ts.isPropertyAccessExpression(node) && node.name.text === 'ok' ? { of: node.expression.getText(), fails } : undefined;
}
const around = node => { for (let at = node.parent; at; at = at.parent) if (ts.isFunctionLike(at) || ts.isSourceFile(at)) return at; };
// source: OURS, a place that stands in for a failure: a plain value, or a call that knows nothing of it
const standsIn = node => node && !ts.isCallExpression(unwrapped(node));

export function fallbackPlaces(files) {
  const out = [];
  for (const [file, text] of files) {
    if (!file.startsWith('src/') || !file.endsWith('.ts') || /\.(?:dev|gen|twin)\.ts$/.test(file) || !text.includes('.ok')) continue;
    const tree = treeOf(file, text);
    const put = (node, instead, { of }) => {
      const whole = around(node).getText();
      if (!standsIn(instead) || instead.getText() === of || whole.includes(of + '.error') || whole.includes(of + '?.error')) return;
      const what = `takes ${instead.getText().replace(/\s+/g, ' ').slice(0, 60)} where ${of} failed`;
      out.push({ rule: 'fallback', file, line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1, what, key: `${file}: ${what}` });
    };
    const seen = node => {
      const result = ts.isConditionalExpression(node) ? resultOf(node.condition) : ts.isIfStatement(node) ? resultOf(node.expression) : undefined;
      if (result && ts.isConditionalExpression(node)) put(node, result.fails ? node.whenTrue : node.whenFalse, result);
      else if (result?.fails) {
        const then = ts.isBlock(node.thenStatement) && node.thenStatement.statements.length === 1 ? node.thenStatement.statements[0] : node.thenStatement;
        if (ts.isReturnStatement(then)) put(node, then.expression, result);
      }
      ts.forEachChild(node, seen);
    };
    seen(tree);
  }
  return out;
}
