// Marks every function of the ground's laws with the place of its source and a way to read what it closes over,
// so that the real modules can be run and the source of any function they hold can be found again.
import ts from 'typescript';
import { readFileSync } from 'node:fs';

export const LAWS = /\/src\/makers\/land\/terrain\/(patterns|rock-look)\/(?!solid)[^?]*(?<!\.twin)\.ts$/;
const files = new Map();

export function sourceOf(file) {
  if (!files.has(file)) files.set(file, ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true));
  return files.get(file);
}

const isLaw = node => (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node)) && node.body && !node.asteriskToken;

/** Names that a node uses as values, less those that it declares itself. */
export function freeNames(root) {
  const used = new Set(), own = new Set();
  (function walk(node) {
    if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return;
    if ((ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) && ts.isIdentifier(node.name)) own.add(node.name.text);
    if (ts.isFunctionDeclaration(node) && node.name && node !== root) own.add(node.name.text);
    if (ts.isIdentifier(node)) {
      const up = node.parent;
      const isName = ts.isPropertyAccessExpression(up) && up.name === node || ts.isPropertyAssignment(up) && up.name === node
        || ts.isBindingElement(up) && up.propertyName === node || (ts.isVariableDeclaration(up) || ts.isParameter(up) || ts.isBindingElement(up)) && up.name === node;
      if (!isName) used.add(node.text);
      return;
    }
    ts.forEachChild(node, walk);
  })(root);
  for (const name of own) used.delete(name);
  return used;
}

function namesOf(source) {
  const names = new Set();
  (function walk(node) {
    if ((ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) && ts.isIdentifier(node.name)) names.add(node.name.text);
    if (ts.isFunctionDeclaration(node) && node.name) names.add(node.name.text);
    if (ts.isImportSpecifier(node) && !node.isTypeOnly && !node.parent.parent.isTypeOnly) names.add(node.name.text);
    ts.forEachChild(node, walk);
  })(source);
  return names;
}

function tagged(file) {
  const source = sourceOf(file), text = source.text, known = namesOf(source), edits = [];
  (function walk(node) {
    if (isLaw(node)) {
      const names = [...freeNames(node)].filter(name => known.has(name) && !(ts.isFunctionDeclaration(node) && node.name?.text === name));
      const mark = `, ${JSON.stringify(file + ':' + node.pos)}, { ${names.map(name => `${name}: () => ${name}`).join(', ')} })`;
      if (ts.isFunctionDeclaration(node)) edits.push([node.end, `\n;__law(${node.name.text}${mark};\n`]);
      else edits.push([node.getStart(), '__law('], [node.end, mark]);
    }
    ts.forEachChild(node, walk);
  })(source);
  // of two edits at one place the inner function closes before the outer one
  let out = '', from = 0;
  for (const [at, what] of edits.map((edit, k) => [...edit, k]).sort((a, b) => a[0] - b[0] || (a[1].startsWith('__law(') ? a[2] - b[2] : b[2] - a[2]))) {
    out += text.slice(from, at) + what;
    from = at;
  }
  return out + text.slice(from);
}

export const tagging = {
  name: 'law-tags',
  setup(build) { build.onLoad({ filter: /\/terrain\/(patterns|rock-look)\/.*\.ts$/ }, ({ path }) => LAWS.test(path) ? { loader: 'ts', contents: tagged(path) } : undefined); },
};

export function lawAt(id) {
  const cut = id.lastIndexOf(':'), source = sourceOf(id.slice(0, cut)), at = Number(id.slice(cut + 1));
  let found;
  (function walk(node) { if (!found && isLaw(node) && node.pos === at) found = node; if (!found) ts.forEachChild(node, walk); })(source);
  return found;
}
