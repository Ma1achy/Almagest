import ts from 'typescript';
import { posix } from 'node:path';
import { treeOf } from '../parsed.mjs';

export const FAILURE_SAYS = {
  swallow: 'This failure is dropped. Return failed({ kind, ... }) (src/core/result.ts), put it right using what was caught, or hand it to whoever tells of it (noteFault, heard, Setbacks).',
  'log-only': 'Writing to the console handles nothing. Return the failure as a Result, or hand it to noteFault, heard or Setbacks.',
  throws: 'What can fail returns a Result (src/core/result.ts). For a broken promise of our own code call broken(...).',
  'result-type': 'This function gives back a failure and does not say so. Write its return type: Result<T, E> with E a union of named kinds.',
  'result-unread': 'This call can fail and nobody asks. Look at `ok`, and deal with each kind of error.',
  unwrap: 'Rust stops the program here. Return a Result and use `?`. For a proven promise use expect("why it always holds").',
  'rust-swallow': 'This Result is thrown away. Use `?`, or match on the error.',
};

const HOME = 'src/core/result.ts';
const isFunction = n => ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n);
const short = n => n.getText().replace(/\s+/g, ' ').slice(0, 60);
const calls = (n, name) => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === name;

function some(node, test, into = () => true) {
  let found = false;
  const look = n => { if (found) return; if (test(n)) { found = true; return; } if (into(n)) ts.forEachChild(n, look); };
  ts.forEachChild(node, look);
  return found;
}

const consoleCall = s => ts.isExpressionStatement(s) && ts.isCallExpression(s.expression) && /^console\./.test(s.expression.expression.getText());
function dealsWith(body, name) {
  const test = n => ts.isThrowStatement(n) || calls(n, 'failed') || calls(n, 'broken') || (!!name && ts.isIdentifier(n) && n.text === name && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n));
  return test(body) || some(body, test);
}

function handler(fn) {
  if (!fn || !isFunction(fn)) return fn && (ts.isIdentifier(fn) && fn.text !== 'undefined' || ts.isPropertyAccessExpression(fn) || ts.isCallExpression(fn)) ? null : 'swallow';
  const p = fn.parameters[0]?.name;
  if (p && !ts.isIdentifier(p)) return null;
  if (ts.isBlock(fn.body) && fn.body.statements.length && fn.body.statements.every(consoleCall)) return 'log-only';
  if (!ts.isBlock(fn.body) && ts.isCallExpression(fn.body) && /^console\./.test(fn.body.expression.getText())) return 'log-only';
  return dealsWith(fn.body, p?.text) ? null : 'swallow';
}

const saysResult = type => !!type && /\b(?:Result|Answer)</.test(type.getText());
const nameOf = n => n.name && (ts.isIdentifier(n.name) || ts.isPrivateIdentifier(n.name)) ? n.name.text : ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name) ? n.parent.name.text : ts.isPropertyDeclaration(n.parent) ? n.parent.name.getText() : '';
function resultNames(trees) {
  const yes = new Set(), no = new Set();
  for (const tree of trees) some(tree, n => { if (isFunction(n)) { const name = nameOf(n); if (name) (saysResult(n.type) ? yes : no).add(name); } return false; });
  return new Set([...yes].filter(n => !no.has(n)));
}

function sourceProgram(files, roots) {
  const options = { noLib: true, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowJs: true, paths: { '@engine/*': ['/src/*'] } };
  const key = path => posix.normalize(path).replace(/^\//, '');
  return ts.createProgram(roots, options, {
    getSourceFile(path, target) {
      const text = files.get(key(path));
      return text === undefined ? undefined : ts.createSourceFile(path, text, target, true);
    },
    readFile: path => files.get(key(path)), fileExists: path => files.has(key(path)),
    getDefaultLibFileName: () => 'lib.d.ts', getCurrentDirectory: () => '/',
    getCanonicalFileName: path => path, useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n', writeFile() {},
  });
}

function typescriptPlaces(tree, names, checker, put) {
  const visit = n => {
    if (ts.isCatchClause(n)) {
      const v = n.variableDeclaration?.name, block = n.block;
      if (block.statements.length && block.statements.every(consoleCall)) put('log-only', n, short(n));
      else if (!(v && !ts.isIdentifier(v)) && !dealsWith(block, v?.text)) put('swallow', n, short(n));
    } else if (ts.isThrowStatement(n)) put('throws', n, short(n));
    else if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const method = n.expression.name.text, given = method === 'catch' ? n.arguments[0] : method === 'then' ? n.arguments[1] : undefined;
      if (given || method === 'catch') { const rule = handler(given); if (rule) put(rule, n.expression.name, `.${method}(${given ? short(given) : ''})`); }
    }
    if (ts.isExpressionStatement(n) || ts.isVoidExpression(n)) {
      let e = n.expression;
      while (ts.isAwaitExpression(e) || ts.isVoidExpression(e) || ts.isParenthesizedExpression(e)) e = e.expression;
      if (ts.isCallExpression(e) && !(ts.isVoidExpression(n) && ts.isExpressionStatement(n.parent))) {
        const to = e.expression, name = ts.isIdentifier(to) ? to.text : ts.isPropertyAccessExpression(to) ? to.name.text : '';
        if (names.has(name)) {
          const signature = checker.getResolvedSignature(e);
          const type = signature?.getDeclaration()?.type;
          if (!type || saysResult(type)) put('result-unread', n, short(n));
        }
      }
    }
    if (isFunction(n) && n.body && !saysResult(n.type)) {
      const gives = ts.isBlock(n.body) ? some(n.body, r => ts.isReturnStatement(r) && !!r.expression && calls(r.expression, 'failed'), c => !isFunction(c)) : calls(n.body, 'failed');
      if (gives) put('result-type', n, nameOf(n) || short(n));
    }
    ts.forEachChild(n, visit);
  };
  visit(tree);
}
function rustCode(text) {
  return text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|r(#+)"[\s\S]*?"\1|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[^\n]|[^'\\\n])'/g, m => m.startsWith('"') && m.length > 2 ? '"' + m.slice(1, -1).replace(/[^\s]/g, 'x') + '"' : m.replace(/[^\n]/g, ' '));
}

function rustPlaces(text, put) {
  const lines = rustCode(text).split('\n');
  let depth = 0, tests = -1, waiting = false;
  lines.forEach((line, i) => {
    if (/#\[(cfg\(test\)|test)\]/.test(line)) waiting = true;
    const inTests = tests >= 0 || waiting;
    for (const c of line) if (c === '{') { if (waiting && tests < 0) { tests = depth; waiting = false; } depth++; } else if (c === '}') { depth--; if (depth === tests) tests = -1; } else if (c === ';' && waiting && tests < 0) waiting = false;
    if (inTests) return;
    const say = at => lines[i].slice(Math.max(0, at - 40), at + 20).trim().replace(/\s+/g, ' ');
    for (const m of line.matchAll(/\.unwrap\(\)|\.unwrap_err\(\)|\b(?:panic|todo|unimplemented)!\s*[({[]/g)) put('unwrap', i + 1, say(m.index));
    for (const m of line.matchAll(/\.expect\(\s*(?:"([^"]*)")?/g)) if ((m[1] ?? '').trim().split(/\s+/).length < 3) put('unwrap', i + 1, say(m.index));
    if (/^\s*let\s+_\s*=[^;]*\w!?\(/.test(line) || /\.ok\(\)\s*;/.test(line) && !/\blet\b|\breturn\b|=/.test(line)) put('rust-swallow', i + 1, say(line.search(/\S/) + 40));
  });
}
export function failurePlaces(files) {
  const out = [], near = f => f.split('/').slice(-2).join('/');
  const own = [...files].filter(([f]) => /^src\/.*\.(ts|rs)$/.test(f) && !f.endsWith('.d.ts') && f !== HOME && !f.startsWith('src/generated/') && !/\.gen\.ts$/.test(f));
  const trees = new Map(own.filter(([f]) => f.endsWith('.ts')).map(([f, t]) => [f, treeOf(f, t)])), names = resultNames(trees.values());
  const program = names.size ? sourceProgram(files, [...trees.keys()]) : undefined;
  const checker = program?.getTypeChecker();
  for (const [file, text] of own) {
    const at = (rule, line, what) => out.push({ rule, file, line, key: `${near(file)}: ${what}`, what }), tree = program?.getSourceFile(file) ?? trees.get(file);
    if (tree) typescriptPlaces(tree, names, checker, (rule, n, what) => at(rule, tree.getLineAndCharacterOfPosition(n.getStart()).line + 1, what));
    else rustPlaces(text, at);
  }
  return out;
}
