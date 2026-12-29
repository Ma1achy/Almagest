import { dirname, join, relative } from 'node:path';
import ts from 'typescript';

const literal = node => node && ts.isStringLiteralLike(node);
const plus = node => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken;
const callOf = (node, names) => ts.isCallExpression(node) && names.test(node.expression.getText());

function shadowed(call, name, outer) {
  for (let p = call.parent; p && p !== outer; p = p.parent) {
    if (ts.isFunctionLike(p) && p.parameters.some(param => ts.isIdentifier(param.name) && param.name.text === name)) return true;
    if (ts.isBlock(p) && p.statements.some(s => ts.isVariableStatement(s) && s.declarationList.declarations.some(d => ts.isIdentifier(d.name) && d.name.text === name))) return true;
  }
  return false;
}

function parts(node) {
  if (literal(node)) return [node];
  if (ts.isTemplateExpression(node)) return [node.head, ...node.templateSpans.flatMap(s => [s.expression, s.literal])];
  if (plus(node)) return [...parts(node.left), ...parts(node.right)];
  return [node];
}

function argumentsOf(node, value) {
  if (!value) return;
  if (literal(value)) return [value];
  for (let owner = node.parent; owner; owner = owner.parent) {
    if (ts.isArrowFunction(owner) && owner.parameters[0]?.name.getText() === value?.getText()
        && callOf(owner.parent, /\.map$/) && /\breaddirSync\(/.test(owner.parent.expression.getText())) return [];
    if (!ts.isForOfStatement(owner) || !ts.isVariableDeclarationList(owner.initializer)) continue;
    if (callOf(owner.expression, /\.matchAll$/) && ts.isElementAccessExpression(value)
        && owner.initializer.declarations[0]?.name.getText() === value.expression.getText()) return [];
    if (owner.initializer.declarations[0]?.name.getText() !== value?.getText()) continue;
    const source = owner.expression;
    if (ts.isArrayLiteralExpression(source) && source.elements.every(literal)) return source.elements;
    if (callOf(source, /(?:^|\.)readdirSync$/)) return [];
  }
}

export function pathBuilders(tree, { file, files, folders, moves, dirs, record, refuse }) {
  const handled = new Set(), calls = new Map(), builders = [], constants = new Map();
  const moved = path => moves.get(path) ?? path;
  const assigned = node => node && ts.isIdentifier(node) ? constants.get(node.text) : node;
  function directoryOf(node) {
    const source = assigned(node);
    if (!source) return;
    if (ts.isNewExpression(source) && source.expression.text === 'URL' && source.arguments?.[1]?.getText() === 'import.meta.url') {
      const base = source.arguments[0];
      if (literal(base) && base.text.endsWith('/')) return join(dirname(file), base.text).replace(/\/$/, '');
    }
    if (callOf(source, /(?:^|\.)(join|resolve)$/)) {
      const args = source.arguments;
      const start = args.findIndex(a => literal(a) && /^(src|tools|tests)(\/|$)/.test(a.text));
      if (start >= 0 && args.slice(start).every(literal)) return join(...args.slice(start).map(a => a.text));
    }
    if (literal(source)) return source.text.replace(/\/$/, '');
  }
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name)) constants.set(node.name.text, node.initializer);
    if (callOf(node, /(?:^|\.)readdirSync$/) && !node.arguments[1]?.getText().includes('recursive: true')) {
      const path = directoryOf(node.arguments[0]);
      if (folders.has(path)) {
        const dir = dirs.get(path) ?? path;
        if ([...moves].some(([a, b]) => (dirname(a) === path) !== (dirname(b) === dir)))
          refuse(node, 'Keep the files read by this directory scan together: ' + path);
      }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      if (!calls.has(name)) calls.set(name, []);
      calls.get(name).push(node);
    }
    if (ts.isNewExpression(node) && node.expression.text === 'URL' && node.arguments?.[1]?.getText() === 'import.meta.url') {
      const arg = node.arguments[0];
      if (ts.isConditionalExpression(arg)) {
        for (const branch of [arg.whenTrue, arg.whenFalse]) builders.push([node, parts(branch), true]);
      } else if (!literal(arg)) builders.push([node, parts(arg), true]);
    }
    if (callOf(node, /(?:^|\.)(join|resolve)$/)) {
      const args = [...node.arguments];
      const start = args.findIndex(a => literal(a) && /^(?:src|tools|tests)(?:\/|$)/.test(a.text));
      const local = /^(?:here|__dirname|import\.meta\.dirname|.*import\.meta\.url.*)$/.test(args[0]?.getText());
      if (start >= 0 || local && args.length > 1) {
        const names = args.slice(start >= 0 ? start : 1);
        if (names.length > 1 || !literal(names[0])) builders.push([node, names, start < 0]);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  for (const [node, items, local] of builders) {
    const url = ts.isNewExpression(node);
    const fixed = part => literal(part) || ts.isTemplateHead(part) || ts.isTemplateTail(part);
    const variable = items.findIndex(p => !fixed(p));
    const prefix = items.slice(0, variable < 0 ? items.length : variable);
    if (!prefix.length) {
      if (url || local && dirname(moved(file)) !== dirname(file)) refuse(node, 'Give this computed path a literal base before moving it.');
      continue;
    }
    const path = url ? prefix.map(p => p.text).join('') : join(...prefix.map(p => p.text));
    const base = join(local ? dirname(file) : '.', path).replace(/\/$/, '') || '.';
    const target = moves.get(base) ?? dirs.get(base) ?? base;
    const route = local ? relative(dirname(moved(file)), target) || '.' : target;
    const next = url && !route.startsWith('.') ? './' + route : route;
    const changed = target !== base || local && dirname(file) !== dirname(moved(file));
    const start = prefix[0].getStart(), end = prefix.at(-1).end;
    if (variable === -1) {
      if (changed && (files.has(base) || folders.has(base))) {
        record(start, end, JSON.stringify(next));
        for (const item of prefix) handled.add(item);
      }
      continue;
    }
    const name = items[variable];
    const suffix = items.slice(variable + 1);
    const tail = url && suffix.every(fixed) ? suffix.map(p => p.text).join('') : '';
    const affected = [...moves.keys()].filter(f => f.startsWith(base + '/') && f.endsWith(tail)
      && moved(f) !== join(target, relative(base, f)));
    if (!url && affected.length && !suffix.length && !changed) {
      const values = argumentsOf(node, name);
      if (values && values.every(v => !moves.has(join(base, v.text)) && (dirs.get(join(base, v.text)) ?? join(base, v.text)) === join(base, v.text))) continue;
    }
    if (url && !path.endsWith('/') || !folders.has(base)) {
      if (changed || [...moves.keys()].some(f => f.startsWith(base) && f.endsWith(tail)))
        refuse(node, 'Give the variable part its own directory or use literal paths.');
      continue;
    }
    for (const part of prefix) handled.add(part);
    if (changed) {
      if (ts.isTemplateHead(prefix[0])) record(start + 1, end - 2, next + '/');
      else record(start, end, JSON.stringify(next + (url ? '/' : '')));
    }
    if (!affected.length) continue;
    let fn = node.parent;
    while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
    const helper = fn && (ts.isVariableDeclaration(fn.parent) ? fn.parent.name.text : fn.name?.text);
    const index = fn?.parameters.findIndex(p => p.name.getText() === name.getText());
    const uses = calls.get(helper);
    if (!uses || !(index >= 0) || suffix.some(p => !fixed(p)) || !url && suffix.length) {
      refuse(node, 'Name the targets of this computed path before splitting ' + base);
      continue;
    }
    const rewrite = (call, arg) => {
      if (!literal(arg)) {
        if (arg && ts.isTemplateExpression(arg) && !affected.some(f => relative(base, f).startsWith(arg.head.text))) return;
        refuse(call, 'Pass a literal path to ' + helper + ' before splitting ' + base);
        return;
      }
      handled.add(arg);
      const from = join(base, arg.text + tail);
      if (!files.has(from) && !folders.has(from)) return;
      const to = moves.get(from) ?? dirs.get(from) ?? from;
      if (join(target, arg.text + tail) === to) return;
      const value = relative(target, to);
      if (!value.endsWith(tail)) refuse(call, 'Keep the extension supplied by ' + helper + ' for ' + from);
      else record(arg.getStart() + 1, arg.end - 1, value.slice(0, value.length - tail.length));
    };
    for (const call of uses) {
      if (shadowed(call, helper, fn.parent)) continue;
      const arg = call.arguments[index];
      for (const value of argumentsOf(call, arg) ?? [arg]) rewrite(call, value);
    }
  }
  return handled;
}
