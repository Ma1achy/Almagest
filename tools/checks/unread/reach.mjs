import { relative, sep } from 'node:path';
import ts from 'typescript';
import { globFiles } from '../../cli/twin/file-patterns.mjs';
import { resolveRuntime } from '../architecture/triage.mjs';

const PLUG_DEBUG_PROPS = new Set(['doctor', 'verbs', 'fields']);
const WORKER_CTORS = new Set(['Worker', 'SharedWorker']);

export const isDebugFile = file =>
  /\.dev\.[cm]?[jt]s$/.test(file)
  || (/(?:^|\/)(?:debug(?:\.|[-/])|[^/]+-debug\.)/.test(file) && !file.startsWith('src/engine/render/debug-picture/'));

export const toRel = (root, fileName) => relative(root, fileName).split(sep).join('/');

function unwrapExpr(node) {
  let cur = node;
  while (cur && (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur) || ts.isSatisfiesExpression(cur) || ts.isTypeAssertionExpression(cur) || ts.isNonNullExpression(cur))) {
    cur = cur.expression;
  }
  return cur;
}

function isTypeOnlyClause(node) {
  if (node.isTypeOnly) return true;
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    if (!clause) return false;
    if (clause.isTypeOnly) return true;
    if (clause.name) return false;
    const named = clause.namedBindings;
    return !!(named && ts.isNamedImports(named) && named.elements.length && named.elements.every(e => e.isTypeOnly));
  }
  if (ts.isExportDeclaration(node)) {
    const clause = node.exportClause;
    return !!(clause && ts.isNamedExports(clause) && clause.elements.length && clause.elements.every(e => e.isTypeOnly));
  }
  return false;
}

function isPureDeferred(expr) {
  const cur = unwrapExpr(expr);
  if (!cur) return true;
  if (ts.isArrowFunction(cur) || ts.isFunctionExpression(cur) || ts.isClassExpression(cur)) return true;
  if (ts.isLiteralExpression(cur) || cur.kind === ts.SyntaxKind.TrueKeyword || cur.kind === ts.SyntaxKind.FalseKeyword || cur.kind === ts.SyntaxKind.NullKeyword || cur.kind === ts.SyntaxKind.UndefinedKeyword) return true;
  if (ts.isIdentifier(cur)) return true;
  if (ts.isPrefixUnaryExpression(cur)) return isPureDeferred(cur.operand);
  if (ts.isArrayLiteralExpression(cur)) return cur.elements.every(el => ts.isSpreadElement(el) ? isPureDeferred(el.expression) : isPureDeferred(el));
  if (ts.isObjectLiteralExpression(cur)) {
    return cur.properties.every(prop => {
      if (ts.isMethodDeclaration(prop) || ts.isGetAccessorDeclaration(prop) || ts.isSetAccessorDeclaration(prop)) return true;
      if (ts.isShorthandPropertyAssignment(prop)) return true;
      if (ts.isPropertyAssignment(prop)) return isPureDeferred(prop.initializer);
      if (ts.isSpreadAssignment(prop)) return isPureDeferred(prop.expression);
      return false;
    });
  }
  return false;
}

function literalText(arg) {
  if (!arg) return undefined;
  if (ts.isStringLiteralLike(arg)) return arg.text;
  if (!ts.isIdentifier(arg)) return undefined;
  for (let scope = arg.parent; scope; scope = scope.parent) {
    if (ts.isFunctionLike(scope) && scope.parameters.some(p => ts.isIdentifier(p.name) && p.name.text === arg.text)) return undefined;
    if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue;
    for (const stmt of scope.statements) {
      if (!ts.isVariableStatement(stmt)) continue;
      if (!(stmt.declarationList.flags & ts.NodeFlags.Const)) continue;
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.name.text === arg.text) {
          return decl.initializer && ts.isStringLiteralLike(decl.initializer) ? decl.initializer.text : undefined;
        }
      }
    }
  }
  return undefined;
}

function patternNames(pat) {
  if (!ts.isObjectBindingPattern(pat)) return ['*'];
  const names = [];
  for (const el of pat.elements) {
    if (el.dotDotDotToken) return ['*'];
    const key = el.propertyName ?? el.name;
    if (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) names.push(key.text);
    else return ['*'];
  }
  return names;
}

function selectedDynamicExports(importCall) {
  let cur = importCall;
  while (cur.parent && (ts.isParenthesizedExpression(cur.parent) || ts.isAwaitExpression(cur.parent))) cur = cur.parent;
  const p = cur.parent;
  if (!p) return ['*'];
  if (ts.isVariableDeclaration(p) && p.initializer === cur && ts.isObjectBindingPattern(p.name)) return patternNames(p.name);
  if (ts.isPropertyAccessExpression(p) && p.expression === cur) {
    if (p.name.text !== 'then') return [p.name.text];
    const call = p.parent;
    if (ts.isCallExpression(call) && call.expression === p) {
      const cb = call.arguments[0];
      if (cb && ts.isFunctionLike(cb) && cb.parameters[0]) return patternNames(cb.parameters[0].name);
    }
  }
  if (ts.isArrayLiteralExpression(p)) {
    const idx = p.elements.indexOf(cur);
    const call = p.parent;
    if (idx >= 0 && ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'all') {
      let outer = call;
      while (outer.parent && (ts.isParenthesizedExpression(outer.parent) || ts.isAwaitExpression(outer.parent))) outer = outer.parent;
      const op = outer.parent;
      if (op && ts.isVariableDeclaration(op) && op.initializer === outer && ts.isArrayBindingPattern(op.name)) {
        const el = op.name.elements[idx];
        if (el && ts.isBindingElement(el) && ts.isObjectBindingPattern(el.name)) return patternNames(el.name);
      }
      if (op && ts.isPropertyAccessExpression(op) && op.expression === outer && op.name.text === 'then') {
        const thenCall = op.parent;
        const cb = ts.isCallExpression(thenCall) ? thenCall.arguments[0] : undefined;
        const firstParam = cb && ts.isFunctionLike(cb) ? cb.parameters[0]?.name : undefined;
        if (firstParam && ts.isArrayBindingPattern(firstParam)) {
          const el = firstParam.elements[idx];
          if (el && ts.isBindingElement(el) && ts.isObjectBindingPattern(el.name)) return patternNames(el.name);
        }
      }
    }
  }
  return ['*'];
}

function isDevCondition(expr) {
  const cur = unwrapExpr(expr);
  if (!cur) return false;
  if (ts.isPropertyAccessExpression(cur) && cur.name.text === 'DEV') {
    const env = cur.expression;
    if (ts.isPropertyAccessExpression(env) && env.name.text === 'env' && ts.isMetaProperty(env.expression)) return true;
  }
  return false;
}

function isDeclarationName(id) {
  const p = id.parent;
  if (!p) return false;
  if ((ts.isFunctionDeclaration(p) || ts.isFunctionExpression(p) || ts.isClassDeclaration(p) || ts.isClassExpression(p)
    || ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isMethodDeclaration(p) || ts.isPropertyDeclaration(p)
    || ts.isGetAccessorDeclaration(p) || ts.isSetAccessorDeclaration(p) || ts.isEnumDeclaration(p) || ts.isEnumMember(p)
    || ts.isImportClause(p) || ts.isImportSpecifier(p) || ts.isNamespaceImport(p) || ts.isBindingElement(p)) && p.name === id) return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isMethodSignature(p)) && p.name === id) return true;
  if (ts.isPropertyAccessExpression(p) && p.name === id) return true;
  if (ts.isLabeledStatement(p) && p.label === id) return true;
  if ((ts.isBreakStatement(p) || ts.isContinueStatement(p)) && p.label === id) return true;
  return false;
}

function isInsideType(node) {
  for (let p = node; p; p = p.parent) {
    if (ts.isTypeNode(p) || ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p)) return true;
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
  }
  return false;
}

function urlSpecFromNew(node) {
  const cur = unwrapExpr(node);
  if (!cur) return undefined;
  if (ts.isNewExpression(cur) && ts.isIdentifier(cur.expression) && cur.expression.text === 'URL' && cur.arguments?.[0]) {
    return literalText(cur.arguments[0]);
  }
  if (ts.isIdentifier(cur)) {
    for (let scope = cur.parent; scope; scope = scope.parent) {
      if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue;
      for (const stmt of scope.statements) {
        if (!ts.isVariableStatement(stmt)) continue;
        for (const decl of stmt.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && decl.name.text === cur.text && decl.initializer) {
            return urlSpecFromNew(decl.initializer);
          }
        }
      }
    }
  }
  return undefined;
}

function globImportOption(node) {
  const opts = node.arguments[1];
  if (!opts || !ts.isObjectLiteralExpression(opts)) return { raw: false, name: undefined };
  let raw = false, name;
  for (const prop of opts.properties) {
    if (!ts.isPropertyAssignment(prop) || !prop.name) continue;
    const key = ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name) ? prop.name.text : undefined;
    if (key === 'query' && ts.isStringLiteralLike(prop.initializer) && prop.initializer.text.includes('raw')) raw = true;
    if (key === 'as' && ts.isStringLiteralLike(prop.initializer) && prop.initializer.text === 'raw') raw = true;
    if (key === 'import' && ts.isStringLiteralLike(prop.initializer)) name = prop.initializer.text;
  }
  return { raw, name };
}

function isAlwaysNullishType(type) {
  const NULLISH = ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void;
  if (type.isUnion()) return type.types.length > 0 && type.types.every(t => !!(t.flags & NULLISH));
  return !!(type.flags & NULLISH);
}

function isReassignedIn(fnNode, paramSym, checker) {
  let mutated = false;
  const walk = n => {
    if (mutated) return;
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
      if (ts.isIdentifier(n.left) && checker.getSymbolAtLocation(n.left) === paramSym) { mutated = true; return; }
    }
    if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n))
      && (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)
      && ts.isIdentifier(n.operand) && checker.getSymbolAtLocation(n.operand) === paramSym) {
      mutated = true; return;
    }
    ts.forEachChild(n, walk);
  };
  if (fnNode.body) walk(fnNode.body);
  return mutated;
}

export function findReach(program, root, options = {}) {
  const entries = options.entries ?? ['src/app/main.ts'];
  const debugFile = options.debugFile ?? isDebugFile;
  const checker = program.getTypeChecker();

  const sourceMap = new Map();
  const fileBySource = new Map();
  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile) continue;
    const rel = toRel(root, sf.fileName);
    if (!rel.startsWith('src/') && !options.allFiles) continue;
    sourceMap.set(rel, sf);
    fileBySource.set(sf, rel);
  }

  const workerImports = new Map();
  for (const [file, sf] of sourceMap) {
    const map = new Map();
    for (const stmt of sf.statements) {
      if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteralLike(stmt.moduleSpecifier)) continue;
      const spec = stmt.moduleSpecifier.text;
      if (/\?(?:shared)?worker(?:&url)?\b/i.test(spec)) {
        const target = resolveRuntime(sourceMap, file, spec);
        const name = stmt.importClause?.name?.text;
        if (target && name) map.set(name, { target, isUrl: /&url\b/i.test(spec) });
      }
    }
    if (map.size) workerImports.set(file, map);
  }

  const loadedPage = new Set();
  const loadedDebug = new Set();
  const seenPage = new Set();
  const seenDebug = new Set();
  const walkedPage = new Set();
  const walkedDebug = new Set();
  const queuedSymsPage = new Set();
  const queuedSymsDebug = new Set();
  const resolvedFnsCache = new Map();
  const queue = [];

  const callSitesPage = new Map();
  const callSitesAll = new Map();
  const escapedPage = new Set();
  const escapedAll = new Set();

  function channelOf(file, channel) {
    return debugFile(file) ? 'debug' : channel;
  }

  function queueNode(node, channel) {
    if (!node) return;
    const sf = node.getSourceFile();
    const file = fileBySource.get(sf);
    if (!file) return;
    const eff = channelOf(file, channel);
    if (seenPage.has(node) || walkedPage.has(node)) return;
    if (eff === 'debug' && (seenDebug.has(node) || walkedDebug.has(node))) return;
    (eff === 'page' ? seenPage : seenDebug).add(node);
    queue.push({ node, file, channel: eff });
  }

  function loadFile(file, channel, isEntry = false) {
    const sf = sourceMap.get(file);
    if (!sf) return;
    const eff = channelOf(file, channel);
    if (loadedPage.has(file) || (eff === 'debug' && loadedDebug.has(file))) return;
    if (eff === 'page') { loadedPage.add(file); loadedDebug.delete(file); }
    else loadedDebug.add(file);

    for (const stmt of sf.statements) {
      if (ts.isImportDeclaration(stmt) && ts.isStringLiteralLike(stmt.moduleSpecifier)) {
        const spec = stmt.moduleSpecifier.text;
        if (isTypeOnlyClause(stmt) || /\?(?:raw|(?:shared)?worker\b)/i.test(spec)) continue;
        const target = resolveRuntime(sourceMap, file, spec);
        if (target) loadFile(target, eff, false);
        continue;
      }
      if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteralLike(stmt.moduleSpecifier)) {
        const spec = stmt.moduleSpecifier.text;
        if (isTypeOnlyClause(stmt) || /\?raw$/i.test(spec)) continue;
        const target = resolveRuntime(sourceMap, file, spec);
        if (target) loadFile(target, eff, false);
        continue;
      }
      if (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt) || ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt) || ts.isModuleDeclaration(stmt)) {
        continue;
      }
      if (ts.isExportAssignment(stmt)) {
        if (isEntry || !isPureDeferred(stmt.expression)) queueExportAssignment(stmt, file, eff);
        continue;
      }
      if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (!decl.initializer) continue;
          if (!isEntry && isPureDeferred(decl.initializer)) continue;
          queueNode(decl, eff);
        }
        continue;
      }
      queueNode(stmt, eff);
    }
  }

  function queueExportAssignment(stmt, file, channel) {
    const eff = channelOf(file, channel);
    if (file.endsWith('/plug.ts')) {
      const obj = unwrapExpr(stmt.expression);
      if (obj && ts.isObjectLiteralExpression(obj)) {
        for (const prop of obj.properties) {
          const name = prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name)) ? prop.name.text : undefined;
          queueNode(prop, name && PLUG_DEBUG_PROPS.has(name) ? 'debug' : eff);
        }
        return;
      }
    }
    queueNode(stmt, eff);
  }

  function resolveAliased(sym) {
    let cur = sym;
    const seen = new Set();
    while (cur && (cur.flags & ts.SymbolFlags.Alias) && !seen.has(cur)) {
      seen.add(cur);
      const next = checker.getAliasedSymbol(cur);
      if (!next || next === cur) break;
      cur = next;
    }
    return cur;
  }

  function queueSymbol(sym, channel, isDirectCall = false) {
    if (!sym) return [];
    const seenSyms = channel === 'page' ? queuedSymsPage : queuedSymsDebug;
    if (queuedSymsPage.has(sym) || (channel === 'debug' && queuedSymsDebug.has(sym))) {
      const cached = resolvedFnsCache.get(sym) ?? [];
      if (!isDirectCall) {
        for (const fn of cached) {
          escapedAll.add(fn);
          if (channel === 'page') escapedPage.add(fn);
        }
      }
      return cached;
    }
    seenSyms.add(sym);
    const target = resolveAliased(sym);
    if (!target) return [];
    const decls = target.declarations ?? (target.valueDeclaration ? [target.valueDeclaration] : []);
    const fnTargets = [];
    for (const decl of decls) {
      const sf = decl.getSourceFile();
      const file = fileBySource.get(sf);
      if (!file) continue;
      const eff = channelOf(file, channel);
      loadFile(file, eff, false);
      if (ts.isExportAssignment(decl)) {
        queueExportAssignment(decl, file, eff);
      } else if (ts.isFunctionDeclaration(decl) || ts.isFunctionExpression(decl) || ts.isArrowFunction(decl)) {
        fnTargets.push(decl);
        if (!isDirectCall) {
          escapedAll.add(decl);
          if (eff === 'page') escapedPage.add(decl);
        }
        queueNode(decl, eff);
      } else if (ts.isVariableDeclaration(decl)) {
        const init = decl.initializer ? unwrapExpr(decl.initializer) : undefined;
        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          fnTargets.push(init);
          if (!isDirectCall) {
            escapedAll.add(init);
            if (eff === 'page') escapedPage.add(init);
          }
        }
        queueNode(decl, eff);
      } else if (ts.isClassDeclaration(decl) || ts.isClassExpression(decl) || ts.isEnumDeclaration(decl)
        || ts.isMethodDeclaration(decl) || ts.isGetAccessorDeclaration(decl) || ts.isSetAccessorDeclaration(decl)
        || ts.isPropertyDeclaration(decl) || ts.isPropertyAssignment(decl) || ts.isShorthandPropertyAssignment(decl)) {
        if (ts.isMethodDeclaration(decl)) {
          fnTargets.push(decl);
          if (!isDirectCall) {
            escapedAll.add(decl);
            if (eff === 'page') escapedPage.add(decl);
          }
        }
        queueNode(decl, eff);
      }
    }
    if (fnTargets.length) resolvedFnsCache.set(sym, fnTargets);
    return fnTargets;
  }

  function queueModuleExports(targetFile, names, channel) {
    const sf = sourceMap.get(targetFile);
    if (!sf) return;
    const eff = channelOf(targetFile, channel);
    loadFile(targetFile, eff, false);
    const modSym = checker.getSymbolAtLocation(sf);
    if (!modSym) return;
    const exports = checker.getExportsOfModule(modSym);
    const wantAll = names.includes('*');
    const wanted = wantAll ? null : new Set(names);
    for (const exp of exports) {
      if (wanted && !wanted.has(exp.name)) continue;
      queueSymbol(exp, eff, false);
    }
  }

  function recordCallSite(fnDecl, callExpr, channel) {
    let list = callSitesAll.get(fnDecl);
    if (!list) callSitesAll.set(fnDecl, list = []);
    list.push(callExpr);
    if (channel === 'page') {
      let pageList = callSitesPage.get(fnDecl);
      if (!pageList) callSitesPage.set(fnDecl, pageList = []);
      pageList.push(callExpr);
    }
  }

  function walkReachable(rootNode, file, channel) {
    const fileWorkers = workerImports.get(file);
    const walked = channel === 'page' ? walkedPage : walkedDebug;
    function visit(n) {
      if (walkedPage.has(n) || (channel === 'debug' && walkedDebug.has(n))) return;
      if (n !== rootNode) {
        if (ts.isTypeNode(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) return;
        if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
        if (ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n)) return;
        if (ts.isVariableDeclaration(n) && n.initializer && isPureDeferred(n.initializer)
          && (ts.isArrowFunction(unwrapExpr(n.initializer)) || ts.isFunctionExpression(unwrapExpr(n.initializer)) || ts.isClassExpression(unwrapExpr(n.initializer)))) {
          return;
        }
      }
      walked.add(n);

      if (ts.isIfStatement(n) && isDevCondition(n.expression)) {
        queueNode(n.thenStatement, 'debug');
        if (n.elseStatement) visit(n.elseStatement);
        return;
      }

      if (ts.isCallExpression(n)) {
        if (n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0]) {
          const spec = literalText(n.arguments[0]);
          if (spec && !/\?raw$/i.test(spec)) {
            const target = resolveRuntime(sourceMap, file, spec);
            if (target) queueModuleExports(target, selectedDynamicExports(n), channel);
          }
          n.arguments.forEach(visit);
          return;
        }
        const glob = globFiles(sourceMap, file, n);
        if (glob) {
          const { raw, name } = globImportOption(n);
          if (!raw) {
            const names = name ? [name] : ['*'];
            for (const target of glob.paths) queueModuleExports(target, names, channel);
          }
          return;
        }
        const callee = unwrapExpr(n.expression);
        if (ts.isIdentifier(callee)) {
          const sym = checker.getSymbolAtLocation(callee);
          if (sym) {
            const fns = queueSymbol(sym, channel, true);
            for (const fn of fns) recordCallSite(fn, n, channel);
          }
          n.arguments.forEach(visit);
          return;
        }
        if (ts.isPropertyAccessExpression(callee)) {
          visit(callee.expression);
          const sym = checker.getSymbolAtLocation(callee.name);
          if (sym) {
            const fns = queueSymbol(sym, channel, true);
            for (const fn of fns) recordCallSite(fn, n, channel);
          }
          n.arguments.forEach(visit);
          return;
        }
      }

      if (ts.isNewExpression(n)) {
        const expr = unwrapExpr(n.expression);
        if (ts.isIdentifier(expr)) {
          if (WORKER_CTORS.has(expr.text) && n.arguments?.[0]) {
            const spec = urlSpecFromNew(n.arguments[0]) ?? literalText(n.arguments[0]);
            const target = spec && resolveRuntime(sourceMap, file, spec);
            if (target) loadFile(target, channel, true);
          }
          const workerInfo = fileWorkers?.get(expr.text);
          if (workerInfo && !workerInfo.isUrl) loadFile(workerInfo.target, channel, true);
        }
      }

      if (ts.isShorthandPropertyAssignment(n)) {
        const sym = checker.getShorthandAssignmentValueSymbol(n);
        if (sym) queueSymbol(sym, channel, false);
        return;
      }

      if (ts.isPropertyAccessExpression(n)) {
        const sym = checker.getSymbolAtLocation(n.name);
        if (sym) queueSymbol(sym, channel, false);
      } else if (ts.isIdentifier(n) && !isDeclarationName(n) && !isInsideType(n)) {
        const workerInfo = fileWorkers?.get(n.text);
        if (workerInfo && workerInfo.isUrl) loadFile(workerInfo.target, channel, true);
        const sym = checker.getSymbolAtLocation(n);
        if (sym) {
          const nsDecl = sym.declarations?.find(ts.isNamespaceImport);
          if (nsDecl && !(ts.isPropertyAccessExpression(n.parent) && n.parent.expression === n)) {
            const imp = nsDecl.parent?.parent;
            if (imp && ts.isImportDeclaration(imp) && ts.isStringLiteralLike(imp.moduleSpecifier)) {
              const target = resolveRuntime(sourceMap, file, imp.moduleSpecifier.text);
              if (target) queueModuleExports(target, ['*'], channel);
            }
          } else {
            queueSymbol(sym, channel, false);
          }
        }
      }

      ts.forEachChild(n, visit);
    }
    visit(rootNode);
  }

  for (const entry of entries) loadFile(entry, 'page', true);
  for (let qi = 0; qi < queue.length; qi++) {
    const item = queue[qi];
    if (options.progress && qi > 0 && qi % 5000 === 0) {
      process.stderr.write(`  reach queue ${qi}/${queue.length} (page files ${loadedPage.size}, debug files ${loadedDebug.size})\n`);
    }
    walkReachable(item.node, item.file, item.channel);
  }

  function computeAlwaysNullish(callSites, escaped) {
    const nullish = new Set();
    for (const [fn, calls] of callSites) {
      if (!calls.length || escaped.has(fn) || !fn.parameters?.length) continue;
      for (let i = 0; i < fn.parameters.length; i++) {
        const param = fn.parameters[i];
        if (param.dotDotDotToken || !ts.isIdentifier(param.name)) continue;
        if (param.initializer && !isAlwaysNullishType(checker.getTypeAtLocation(param.initializer))) continue;
        const allNullish = calls.every(call => {
          for (let j = 0; j <= Math.min(i, call.arguments.length - 1); j++) {
            if (ts.isSpreadElement(call.arguments[j])) return false;
          }
          if (i >= call.arguments.length) return true;
          return isAlwaysNullishType(checker.getTypeAtLocation(call.arguments[i]));
        });
        if (!allNullish) continue;
        const paramSym = checker.getSymbolAtLocation(param.name);
        if (paramSym && !isReassignedIn(fn, paramSym, checker)) nullish.add(paramSym);
      }
    }
    return nullish;
  }

  return {
    sourceMap,
    fileBySource,
    loadedPage,
    loadedDebug,
    seenPage,
    seenDebug,
    alwaysNullishPage: computeAlwaysNullish(callSitesPage, escapedPage),
    alwaysNullishAll: computeAlwaysNullish(callSitesAll, escapedAll),
  };
}
