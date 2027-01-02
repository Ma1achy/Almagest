import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const THREAD_SAYS = {
  'thread-count': 'Reading hardwareConcurrency here counts makers beside the others. Ask cores() or handCount() in src/core/workers/cores.ts instead.',
};

const THREAD_HOME = 'src/core/workers/cores.ts';
const near = file => file.split('/').slice(-2).join('/');

function insideType(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isTypeNode(parent) || ts.isInterfaceDeclaration(parent) || ts.isTypeAliasDeclaration(parent)) return true;
  }
  return false;
}

export function threadPlaces(files) {
  const out = [];
  for (const [file, text] of files) {
    if (!file.startsWith('src/') || file === THREAD_HOME || !/\.(?:[cm]?[jt]s)$/.test(file) || file.endsWith('.d.ts') || file.endsWith('.d.mts')) continue;
    if (!text.includes('hardwareConcurrency')) continue;
    const tree = treeOf(file, text);
    const put = node => {
      const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
      const what = 'reads hardwareConcurrency';
      out.push({ rule: 'thread-count', file, line, what, key: `${near(file)}: ${what}` });
    };
    const walk = node => {
      if (!insideType(node)) {
        if (ts.isPropertyAccessExpression(node) && node.name.text === 'hardwareConcurrency') put(node);
        else if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) && node.argumentExpression.text === 'hardwareConcurrency') put(node);
        else if (ts.isBindingElement(node)) {
          const name = node.propertyName ?? node.name;
          if ((ts.isIdentifier(name) || ts.isStringLiteralLike(name)) && name.text === 'hardwareConcurrency') put(node);
        }
      }
      ts.forEachChild(node, walk);
    };
    walk(tree);
  }
  return out;
}
