import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const LIST = 'src/core/workers/page-makers.json';
const MARKS = new Set(['dearly', 'dearSteps']);
const called = node => (ts.isCallExpression(node) || ts.isNewExpression(node)) && ts.isIdentifier(node.expression) ? node.expression.text : undefined;

function markAbove(node, what) {
  for (let at = node.parent; at; at = at.parent) if (MARKS.has(called(at)) && at.arguments?.[0] && ts.isStringLiteral(at.arguments[0]) && at.arguments[0].text === what) return true;
  return false;
}
function within(node, name) {
  for (let at = node.parent; at; at = at.parent) if ((ts.isFunctionDeclaration(at) || ts.isClassDeclaration(at) || ts.isVariableDeclaration(at)) && at.name?.text === name) return true;
  return false;
}
const marksItself = (tree, name, what) => { let found = false; const look = node => { if (MARKS.has(called(node)) && node.arguments[0]?.text === what && within(node, name)) found = true; ts.forEachChild(node, look); }; look(tree); return found; };

/** Makers of worlds that somebody calls without the mark by which the page's own thread is caught making them, with the places. */
export function unmarked(files, makers) {
  const out = [];
  for (const { what, name, file } of makers) {
    if (!files.has(file)) { out.push({ what, places: [file + ': there is no such file'] }); continue; }
    if (!new RegExp(`(?:function\\*?|class|const) ${name}\\b`).test(files.get(file))) { out.push({ what, places: [`${file}: there is no ${name}`] }); continue; }
    if (marksItself(treeOf(file, files.get(file)), name, what)) continue;
    const places = [];
    for (const [path, text] of files) {
      if (!path.startsWith('src/') || !path.endsWith('.ts') || !new RegExp(`\\b${name}\\(`).test(text)) continue;
      const tree = treeOf(path, text), look = node => { if (called(node) === name && !within(node, name) && !markAbove(node, what)) places.push(`${path}:${tree.getLineAndCharacterOfPosition(node.getStart()).line + 1}`); ts.forEachChild(node, look); };
      look(tree);
    }
    if (places.length) out.push({ what, places });
  }
  return out;
}
export const listed = () => JSON.parse(readFileSync(LIST, 'utf8'));
