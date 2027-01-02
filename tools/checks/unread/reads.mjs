import ts from 'typescript';
import { toRel } from './reach.mjs';
import { declIdsOfSymbol, isRecordMapType, nonNullParts, primitiveKindOf } from './schema.mjs';

function unwrapExpr(node) {
  let cur = node;
  while (cur && (ts.isParenthesizedExpression(cur) || ts.isNonNullExpression(cur))) cur = cur.expression;
  return cur;
}

function isSimpleAssignmentTarget(node) {
  let cur = node;
  while (cur.parent && (ts.isParenthesizedExpression(cur.parent) || ts.isNonNullExpression(cur.parent))) cur = cur.parent;
  const p = cur.parent;
  if (!p) return false;
  if (ts.isDeleteExpression(p)) return true;
  if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.EqualsToken && p.left === cur) return true;
  if ((ts.isForInStatement(p) || ts.isForOfStatement(p)) && p.initializer === cur) return true;
  if (ts.isPropertyAssignment(p) && p.initializer === cur && ts.isObjectLiteralExpression(p.parent) && isSimpleAssignmentTarget(p.parent)) return true;
  if (ts.isShorthandPropertyAssignment(p) && p.name === cur && ts.isObjectLiteralExpression(p.parent) && isSimpleAssignmentTarget(p.parent)) return true;
  if (ts.isArrayLiteralExpression(p) && isSimpleAssignmentTarget(p)) return true;
  if (ts.isSpreadElement(p) && ts.isArrayLiteralExpression(p.parent) && isSimpleAssignmentTarget(p.parent)) return true;
  if (ts.isSpreadAssignment(p) && ts.isObjectLiteralExpression(p.parent) && isSimpleAssignmentTarget(p.parent)) return true;
  return false;
}

function isTruthyNullishTest(expr, nullishParams, checker) {
  const cur = unwrapExpr(expr);
  if (!cur) return false;
  if (ts.isIdentifier(cur)) return nullishParams.has(checker.getSymbolAtLocation(cur));
  if (ts.isBinaryExpression(cur)) {
    const k = cur.operatorToken.kind;
    if (k === ts.SyntaxKind.ExclamationEqualsToken || k === ts.SyntaxKind.ExclamationEqualsEqualsToken) {
      const l = unwrapExpr(cur.left), r = unwrapExpr(cur.right);
      const isNullishLit = n => n.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(n) && n.text === 'undefined');
      if (ts.isIdentifier(l) && isNullishLit(r) && nullishParams.has(checker.getSymbolAtLocation(l))) return true;
      if (ts.isIdentifier(r) && isNullishLit(l) && nullishParams.has(checker.getSymbolAtLocation(r))) return true;
    }
  }
  if (ts.isPrefixUnaryExpression(cur) && cur.operator === ts.SyntaxKind.ExclamationToken) {
    return isFalsyNullishTest(cur.operand, nullishParams, checker);
  }
  return false;
}

function isFalsyNullishTest(expr, nullishParams, checker) {
  const cur = unwrapExpr(expr);
  if (!cur) return false;
  if (ts.isPrefixUnaryExpression(cur) && cur.operator === ts.SyntaxKind.ExclamationToken) {
    return isTruthyNullishTest(cur.operand, nullishParams, checker);
  }
  if (ts.isBinaryExpression(cur)) {
    const k = cur.operatorToken.kind;
    if (k === ts.SyntaxKind.EqualsEqualsToken || k === ts.SyntaxKind.EqualsEqualsEqualsToken) {
      const l = unwrapExpr(cur.left), r = unwrapExpr(cur.right);
      const isNullishLit = n => n.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(n) && n.text === 'undefined');
      if (ts.isIdentifier(l) && isNullishLit(r) && nullishParams.has(checker.getSymbolAtLocation(l))) return true;
      if (ts.isIdentifier(r) && isNullishLit(l) && nullishParams.has(checker.getSymbolAtLocation(r))) return true;
    }
  }
  return false;
}

function declIdsOfProperty(type, name, checker, root) {
  const out = new Set();
  const seen = new Set();
  function collect(t) {
    if (!t || seen.has(t)) return;
    seen.add(t);
    const constrained = checker.getBaseConstraintOfType(t);
    if (constrained && constrained !== t) collect(constrained);
    if (t.isUnion()) {
      for (const u of t.types) collect(u);
      return;
    }
    if (t.isIntersection()) {
      for (const part of t.types) collect(part);
    }
    const prop = checker.getPropertyOfType(t, name);
    if (prop) for (const id of declIdsOfSymbol(prop, root)) out.add(id);
  }
  collect(type);
  return [...out];
}

function stringLiteralsOf(type) {
  const out = [];
  const visit = t => {
    if (t.isUnion()) t.types.forEach(visit);
    else if (t.isStringLiteral()) out.push(t.value);
  };
  visit(type);
  return out;
}

function buildIdentifierIndex(sf, checker) {
  const bySym = new Map();
  const walk = n => {
    if (ts.isTypeNode(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) return;
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      let sym;
      if (ts.isShorthandPropertyAssignment(p) && p.name === n) {
        sym = checker.getShorthandAssignmentValueSymbol(p);
      } else {
        const isKey = (ts.isPropertyAccessExpression(p) && p.name === n)
          || (ts.isPropertyAssignment(p) && p.name === n)
          || (ts.isBindingElement(p) && p.name === n)
          || (ts.isVariableDeclaration(p) && p.name === n)
          || (ts.isParameter(p) && p.name === n)
          || (ts.isFunctionDeclaration(p) && p.name === n)
          || (ts.isClassDeclaration(p) && p.name === n)
          || (ts.isMethodDeclaration(p) && p.name === n)
          || (ts.isPropertyDeclaration(p) && p.name === n);
        if (!isKey) sym = checker.getSymbolAtLocation(n);
      }
      if (sym) {
        let list = bySym.get(sym);
        if (!list) bySym.set(sym, list = []);
        list.push(n);
      }
    }
    ts.forEachChild(n, walk);
  };
  walk(sf);
  return bySym;
}

function identifierUsages(ident, checker, fileIndexCache) {
  const sym = checker.getSymbolAtLocation(ident);
  if (!sym) return [];
  const sf = ident.getSourceFile();
  let bySym = fileIndexCache.get(sf);
  if (!bySym) fileIndexCache.set(sf, bySym = buildIdentifierIndex(sf, checker));
  const all = bySym.get(sym);
  if (!all) return [];
  return all.filter(n => n !== ident);
}

function typeHasPrimitiveBranch(type, branch) {
  return nonNullParts(type).some(part => primitiveKindOf(part) === branch);
}

function isOnlyGuardUse(node) {
  let cur = node;
  while (cur.parent && (ts.isParenthesizedExpression(cur.parent) || ts.isNonNullExpression(cur.parent))) cur = cur.parent;
  const p = cur.parent;
  if (!p) return true;
  if (ts.isTypeOfExpression(p)) return true;
  if (ts.isPrefixUnaryExpression(p) && p.operator === ts.SyntaxKind.ExclamationToken) return true;
  if (ts.isBinaryExpression(p)) {
    const k = p.operatorToken.kind;
    if (k === ts.SyntaxKind.EqualsEqualsToken || k === ts.SyntaxKind.EqualsEqualsEqualsToken
      || k === ts.SyntaxKind.ExclamationEqualsToken || k === ts.SyntaxKind.ExclamationEqualsEqualsToken) {
      const other = unwrapExpr(p.left === cur ? p.right : p.left);
      if (other.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(other) && other.text === 'undefined')) return true;
    }
    if ((k === ts.SyntaxKind.AmpersandAmpersandToken || k === ts.SyntaxKind.BarBarToken) && p.left === cur) return true;
  }
  if ((ts.isIfStatement(p) || ts.isWhileStatement(p) || ts.isDoStatement(p)) && p.expression === cur) return true;
  if (ts.isConditionalExpression(p) && p.condition === cur) return true;
  return false;
}

function resolvesToFunctionDecls(expr, checker) {
  const sym = ts.isPropertyAccessExpression(expr) ? checker.getSymbolAtLocation(expr.name) : checker.getSymbolAtLocation(expr);
  if (!sym) return [];
  let cur = sym;
  const seen = new Set();
  while (cur && (cur.flags & ts.SymbolFlags.Alias) && !seen.has(cur)) {
    seen.add(cur);
    const next = checker.getAliasedSymbol(cur);
    if (!next || next === cur) break;
    cur = next;
  }
  const out = [];
  for (const d of cur?.declarations ?? []) {
    if (ts.isFunctionLike(d)) out.push(d);
    else if (ts.isVariableDeclaration(d) && d.initializer && ts.isFunctionLike(unwrapExpr(d.initializer))) out.push(unwrapExpr(d.initializer));
  }
  return out;
}

function consumesPrimitiveBranch(expr, branch, checker, fileBySource, fileIndexCache, visited = new Set()) {
  if (!expr || visited.has(expr)) return false;
  visited.add(expr);
  const type = checker.getTypeAtLocation(expr);
  if (!typeHasPrimitiveBranch(type, branch)) return false;
  if (isOnlyGuardUse(expr)) return false;

  let cur = expr;
  while (cur.parent && (ts.isParenthesizedExpression(cur.parent) || ts.isNonNullExpression(cur.parent))) cur = cur.parent;
  const p = cur.parent;

  if (ts.isVariableDeclaration(p) && p.initializer === cur && ts.isIdentifier(p.name)) {
    return identifierUsages(p.name, checker, fileIndexCache).some(use => consumesPrimitiveBranch(use, branch, checker, fileBySource, fileIndexCache, visited));
  }
  if (ts.isCallExpression(p)) {
    const argIndex = p.arguments.indexOf(cur);
    if (argIndex >= 0) {
      const fns = resolvesToFunctionDecls(unwrapExpr(p.expression), checker).filter(fn => fileBySource.has(fn.getSourceFile()));
      if (fns.length) {
        return fns.some(fn => {
          const param = fn.parameters[argIndex];
          if (!param || !ts.isIdentifier(param.name)) return true;
          return identifierUsages(param.name, checker, fileIndexCache).some(use => consumesPrimitiveBranch(use, branch, checker, fileBySource, fileIndexCache, visited));
        });
      }
    }
  }
  return true;
}

function bindingConsumesBranch(ident, branch, checker, fileBySource, fileIndexCache) {
  const visited = new Set();
  return identifierUsages(ident, checker, fileIndexCache).some(use => consumesPrimitiveBranch(use, branch, checker, fileBySource, fileIndexCache, visited));
}

function isExternalType(type) {
  const sym = type.getSymbol();
  if (!sym?.declarations?.length) return false;
  return sym.declarations.every(d => d.getSourceFile().isDeclarationFile);
}

function isConcreteObjectType(type, checker) {
  if (!type || (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never | ts.TypeFlags.NonPrimitive))) return false;
  if (isRecordMapType(type, checker) || isExternalType(type)) return false;
  return checker.getPropertiesOfType(type).length > 0;
}

export function collectReads(program, root, reach, schema) {
  const checker = program.getTypeChecker();
  const { seenPage, seenDebug, fileBySource, alwaysNullishPage, alwaysNullishAll } = reach;

  const pageReads = new Map();
  const debugReads = new Map();
  const pageBranches = new Set();
  const debugBranches = new Set();
  const aliasEdgesPage = new Map();
  const aliasEdgesDebug = new Map();
  const linkedPairsPage = new Set();
  const linkedPairsDebug = new Set();
  const fileIndexCache = new Map();
  const visitedPage = new Set();
  const visitedDebug = new Set();

  function addAliasEdge(dstId, srcId, channel) {
    if (dstId === srcId) return;
    const map = channel === 'page' ? aliasEdgesPage : aliasEdgesDebug;
    let set = map.get(dstId);
    if (!set) map.set(dstId, set = new Set());
    set.add(srcId);
  }

  function linkStructuralTypes(dstType, srcType, channel, depth = 0) {
    if (!dstType || !srcType || dstType === srcType || depth > 4) return;
    const seen = channel === 'page' ? linkedPairsPage : linkedPairsDebug;
    const dstParts = nonNullParts(dstType), srcParts = nonNullParts(srcType);
    for (const dst of dstParts) {
      for (const src of srcParts) {
        if (dst === src) continue;
        if (dst.id && src.id) {
          const pairKey = `${dst.id}>${src.id}`;
          if (seen.has(pairKey)) continue;
          seen.add(pairKey);
        }
        if (checker.isArrayType(dst) && checker.isArrayType(src)) {
          const de = checker.getTypeArguments(dst)?.[0], se = checker.getTypeArguments(src)?.[0];
          if (de && se) linkStructuralTypes(de, se, channel, depth + 1);
          continue;
        }
        const dstSigs = dst.getCallSignatures(), srcSigs = src.getCallSignatures();
        if (dstSigs.length === 1 && srcSigs.length === 1) {
          const ds = dstSigs[0], ss = srcSigs[0];
          const nParams = Math.min(ds.parameters.length, ss.parameters.length);
          for (let i = 0; i < nParams; i++) {
            linkStructuralTypes(checker.getTypeOfSymbol(ss.parameters[i]), checker.getTypeOfSymbol(ds.parameters[i]), channel, depth + 1);
          }
          linkStructuralTypes(ds.getReturnType(), ss.getReturnType(), channel, depth + 1);
          continue;
        }
        if (!isConcreteObjectType(dst, checker) || !isConcreteObjectType(src, checker)) continue;
        const dstProps = checker.getPropertiesOfType(dst);
        if (dstProps.length > 80) continue;
        for (const dp of dstProps) {
          if (dp.escapedName.startsWith('__@')) continue;
          const sp = checker.getPropertyOfType(src, dp.name);
          if (!sp) continue;
          const dIds = declIdsOfSymbol(dp, root), sIds = declIdsOfSymbol(sp, root);
          for (const dId of dIds) for (const sId of sIds) addAliasEdge(dId, sId, channel);
          if (dIds.some(d => !sIds.includes(d))) {
            linkStructuralTypes(checker.getTypeOfSymbol(dp), checker.getTypeOfSymbol(sp), channel, depth + 1);
          }
        }
      }
    }
  }

  function markRead(declIds, channel, loc) {
    const map = channel === 'page' ? pageReads : debugReads;
    for (const id of declIds) {
      let list = map.get(id);
      if (!list) map.set(id, list = []);
      if (list.length < 3) list.push(loc);
    }
  }

  function markBranch(declId, branch, channel) {
    const key = `${declId}#${branch}`;
    if (channel === 'page') pageBranches.add(key);
    else debugBranches.add(key);
  }

  function recordDestructuringAssignment(objLit, rhsType, channel, sf) {
    const loc = `${toRel(root, sf.fileName)}:${sf.getLineAndCharacterOfPosition(objLit.getStart(sf)).line + 1}`;
    for (const prop of objLit.properties) {
      if (ts.isSpreadAssignment(prop)) continue;
      const nameNode = ts.isShorthandPropertyAssignment(prop) ? prop.name : prop.name;
      const name = nameNode && (ts.isIdentifier(nameNode) || ts.isStringLiteralLike(nameNode)) ? nameNode.text : undefined;
      if (!name) continue;
      markRead(declIdsOfProperty(rhsType, name, checker, root), channel, loc);
    }
  }

  function walkNode(rootNode, channel) {
    const sf = rootNode.getSourceFile();
    const nullishParams = channel === 'page' ? alwaysNullishPage : alwaysNullishAll;
    const visited = channel === 'page' ? visitedPage : visitedDebug;
    const locOf = n => `${toRel(root, sf.fileName)}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;

    function visit(n) {
      if (visited.has(n)) return;
      if (n !== rootNode) {
        if (ts.isTypeNode(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) return;
        if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
        if (ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n)) return;
        if (ts.isVariableDeclaration(n) && n.initializer && (ts.isArrowFunction(unwrapExpr(n.initializer)) || ts.isFunctionExpression(unwrapExpr(n.initializer)) || ts.isClassExpression(unwrapExpr(n.initializer)))) {
          return;
        }
      }
      visited.add(n);

      if (ts.isConditionalExpression(n)) {
        visit(n.condition);
        if (isTruthyNullishTest(n.condition, nullishParams, checker)) { visit(n.whenFalse); return; }
        if (isFalsyNullishTest(n.condition, nullishParams, checker)) { visit(n.whenTrue); return; }
        visit(n.whenTrue);
        visit(n.whenFalse);
        return;
      }

      if (ts.isIfStatement(n)) {
        visit(n.expression);
        if (isTruthyNullishTest(n.expression, nullishParams, checker)) { if (n.elseStatement) visit(n.elseStatement); return; }
        if (isFalsyNullishTest(n.expression, nullishParams, checker)) { visit(n.thenStatement); return; }
        visit(n.thenStatement);
        if (n.elseStatement) visit(n.elseStatement);
        return;
      }

      if (ts.isBinaryExpression(n)) {
        const op = n.operatorToken.kind;
        if (op === ts.SyntaxKind.AmpersandAmpersandToken && isTruthyNullishTest(n.left, nullishParams, checker)) {
          visit(n.left);
          return;
        }
        if (op === ts.SyntaxKind.BarBarToken && isFalsyNullishTest(n.left, nullishParams, checker)) {
          visit(n.left);
          return;
        }
        if (op === ts.SyntaxKind.InKeyword && ts.isStringLiteralLike(n.left)) {
          const ids = declIdsOfProperty(checker.getTypeAtLocation(n.right), n.left.text, checker, root);
          markRead(ids, channel, locOf(n));
        }
        if (op === ts.SyntaxKind.EqualsToken) {
          const left = unwrapExpr(n.left);
          if (ts.isObjectLiteralExpression(left)) {
            recordDestructuringAssignment(left, checker.getTypeAtLocation(n.right), channel, sf);
          } else {
            linkStructuralTypes(checker.getTypeAtLocation(n.left), checker.getTypeAtLocation(n.right), channel);
          }
        }
      }

      if (ts.isCallExpression(n)) {
        const sig = checker.getResolvedSignature(n);
        if (sig) {
          for (let i = 0; i < n.arguments.length; i++) {
            const arg = n.arguments[i];
            if (ts.isSpreadElement(arg)) break;
            const paramSym = sig.parameters[i];
            if (!paramSym) break;
            const paramType = checker.getTypeOfSymbolAtLocation(paramSym, n);
            linkStructuralTypes(paramType, checker.getTypeAtLocation(arg), channel);
          }
        }
      }

      if (ts.isVariableDeclaration(n) && n.type && n.initializer) {
        linkStructuralTypes(checker.getTypeFromTypeNode(n.type), checker.getTypeAtLocation(n.initializer), channel);
      }

      if (ts.isReturnStatement(n) && n.expression) {
        let retType;
        for (let p = n.parent; p; p = p.parent) {
          if (ts.isFunctionLike(p)) {
            retType = p.type ? checker.getTypeFromTypeNode(p.type) : checker.getSignatureFromDeclaration(p)?.getReturnType();
            break;
          }
        }
        const target = retType ?? checker.getContextualType(n.expression);
        if (target) linkStructuralTypes(target, checker.getTypeAtLocation(n.expression), channel);
      }

      if (ts.isObjectLiteralExpression(n) && !isSimpleAssignmentTarget(n)) {
        const ctx = checker.getContextualType(n);
        if (ctx) linkStructuralTypes(ctx, checker.getTypeAtLocation(n), channel);
      }

      if (ts.isPropertyAccessExpression(n) && !isSimpleAssignmentTarget(n)) {
        const recvType = checker.getTypeAtLocation(n.expression);
        const ids = declIdsOfProperty(recvType, n.name.text, checker, root);
        markRead(ids, channel, locOf(n));
        for (const id of ids) {
          const fields = schema.declToFields.get(id);
          if (!fields) continue;
          for (const f of fields) {
            for (const branch of f.primitiveBranches) {
              if (consumesPrimitiveBranch(n, branch, checker, fileBySource, fileIndexCache)) markBranch(id, branch, channel);
            }
          }
        }
      }

      if (ts.isElementAccessExpression(n) && !isSimpleAssignmentTarget(n)) {
        const recvType = checker.getTypeAtLocation(n.expression);
        const keyType = checker.getTypeAtLocation(n.argumentExpression);
        const keys = stringLiteralsOf(keyType);
        const loc = locOf(n);
        for (const k of keys) markRead(declIdsOfProperty(recvType, k, checker, root), channel, loc);
      }

      if (ts.isObjectBindingPattern(n)) {
        const patType = checker.getTypeAtLocation(n);
        const loc = locOf(n);
        for (const el of n.elements) {
          if (el.dotDotDotToken) continue;
          const propNode = el.propertyName ?? el.name;
          const name = ts.isIdentifier(propNode) || ts.isStringLiteralLike(propNode) ? propNode.text : undefined;
          if (!name) continue;
          if (ts.isIdentifier(el.name) && identifierUsages(el.name, checker, fileIndexCache).length === 0) continue;
          const ids = declIdsOfProperty(patType, name, checker, root);
          markRead(ids, channel, loc);
          if (ts.isIdentifier(el.name)) {
            for (const id of ids) {
              const fields = schema.declToFields.get(id);
              if (!fields) continue;
              for (const f of fields) {
                for (const branch of f.primitiveBranches) {
                  if (bindingConsumesBranch(el.name, branch, checker, fileBySource, fileIndexCache)) markBranch(id, branch, channel);
                }
              }
            }
          }
        }
      }

      ts.forEachChild(n, visit);
    }

    visit(rootNode);
  }

  for (const node of seenPage) walkNode(node, 'page');
  for (const node of seenDebug) if (!seenPage.has(node)) walkNode(node, 'debug');

  function propagate(startMap, edges, targetMap) {
    const queue = [...startMap.keys()];
    for (let qi = 0; qi < queue.length; qi++) {
      const dst = queue[qi];
      const nexts = edges.get(dst);
      if (!nexts) continue;
      const loc = startMap.get(dst) ?? targetMap.get(dst) ?? [];
      for (const src of nexts) {
        if (!targetMap.has(src)) {
          targetMap.set(src, loc);
          queue.push(src);
        }
      }
    }
  }

  propagate(pageReads, aliasEdgesPage, pageReads);
  const allAliasEdges = new Map(aliasEdgesPage);
  for (const [k, vs] of aliasEdgesDebug) {
    let set = allAliasEdges.get(k);
    if (!set) allAliasEdges.set(k, set = new Set());
    else { set = new Set(set); allAliasEdges.set(k, set); }
    for (const v of vs) set.add(v);
  }
  const anyReads = new Map([...debugReads, ...pageReads]);
  propagate(anyReads, allAliasEdges, debugReads);

  function propagateBranches(startSet, edges, targetSet) {
    const queue = [...startSet];
    for (let qi = 0; qi < queue.length; qi++) {
      const item = queue[qi];
      const sepAt = item.lastIndexOf('#');
      const dst = item.slice(0, sepAt), branch = item.slice(sepAt + 1);
      const nexts = edges.get(dst);
      if (!nexts) continue;
      for (const src of nexts) {
        const key = `${src}#${branch}`;
        if (!targetSet.has(key)) {
          targetSet.add(key);
          queue.push(key);
        }
      }
    }
  }

  propagateBranches(pageBranches, aliasEdgesPage, pageBranches);
  const anyBranches = new Set([...debugBranches, ...pageBranches]);
  propagateBranches(anyBranches, allAliasEdges, debugBranches);

  return { pageReads, debugReads, pageBranches, debugBranches };
}
