import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const BARE_CALL_SAYS = {
  'bare-call': 'The list hands a function the place of each entry too, and this one takes a second argument. Write value => f(value).',
};

const WALKS = new Set(['map', 'flatMap', 'forEach', 'filter', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex']);

function takesMore(tree) {
  const names = [];
  const note = (name, { parameters: [, second] }) => { if (second && (second.questionToken || second.initializer)) names.push(name.text); };
  for (const one of tree.statements) {
    if (!one.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isFunctionDeclaration(one) && one.name) note(one.name, one);
    if (ts.isVariableStatement(one)) for (const { name, initializer: made } of one.declarationList.declarations) if (made && (ts.isArrowFunction(made) || ts.isFunctionExpression(made))) note(name, made);
  }
  return names;
}

export function bareCallPlaces(files) {
  const code = [...files].filter(([file]) => /\.(ts|mjs)$/.test(file) && !file.endsWith('.d.ts')), names = new Set(code.filter(([file]) => file.startsWith('src/core/math/')).flatMap(([file, text]) => takesMore(treeOf(file, text))));
  if (!names.size) return [];
  const bare = new RegExp(`\\.(?:${[...WALKS].join('|')})\\(\\s*(${[...names].join('|')})\\s*[,)]`, 'g');
  return code.flatMap(([file, text]) => [...text.matchAll(bare)].map(({ 1: name, index }) => ({ rule: 'bare-call', file, line: text.slice(0, index).split('\n').length, key: `${file}: ${name}`, what: `hands ${name} bare to a list` })));
}
