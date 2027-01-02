import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { plugs as repoPlugs } from '../../../../src/session/plug/for-tools.mjs';
import { buildVerbSystem, wordsOf } from '../../../../src/ui/verb-parse.dev.mjs';
import { treeOf } from '../../parsed.mjs';

export const TOOL_SAYS = {
  'verb-example': 'This verb example does not parse against its declared words, flags and actions. Update the example or the verb grammar so the advertised command parses.',
  'tool-verb': 'This verb is marked byTool: true, yet the CLI or MCP does not answer all of its advertised forms. Dispatch it in tools/cli/almagest.mjs, tools/cli/session/driver.mjs and tools/cli/mcp.mjs, or answer it on the page.',
  'apart-live': 'This apart-worker verb or worker world reads live page or main-thread state. Move main-thread reads to the page with liveActions, onBare or declared reads instead of reading attached state in a worker.',
  'tool-duplicate': 'Two views or verbs share this name, label or alias, which causes lookup collisions. Give every view and verb a distinct name, label and alias.',
  'dead-handler': 'This page or CLI verb handler is never called by any registered plug. Wire it to its plug card or remove the unused handler.',
};

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const REPO_BY_ID = new Map(repoPlugs.map(plug => [plug.id, plug]));
const DISK_TEXT = new Map();
const LIVE_ASK_FIELDS = new Set(['live', 'visit', 'agent', 'page', 'bodies', 'room', 'findEye', 'finders', 'measure']);
const MUTATORS = new Set(['add', 'set', 'push', 'unshift', 'splice', 'delete', 'clear']);
const ATTACH_FN = /^(?:attach|register|set)[A-Z]/;
const DETACH_FN = /^(?:detach|unregister|clear|reset)[A-Z]/;
const SKIP_CALLS = new Set(['then', 'catch', 'finally', 'resolve']);

const near = file => file.split('/').slice(-2).join('/');
const lineOf = (tree, node) => tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
const unwrap = node => {
  while (node && (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node))) node = node.expression;
  return node;
};
const propName = name => (name && (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) ? name.text : undefined);
const stringValue = node => { const inner = unwrap(node); return inner && ts.isStringLiteralLike(inner) ? inner.text : undefined; };
const stringArray = node => { const inner = unwrap(node); return inner && ts.isArrayLiteralExpression(inner) ? inner.elements.map(stringValue).filter(v => v !== undefined) : undefined; };
const walk = (node, visit) => { visit(node); ts.forEachChild(node, child => walk(child, visit)); };
const importSpecs = text => [...text.matchAll(/(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]);
const skipShared = path => !path || path.startsWith('src/core/') || path.startsWith('src/universe/') || path.startsWith('src/session/plug/');

function lineMatching(text, key, value) {
  const match = new RegExp(`\\b${key}\\s*:\\s*['"]${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).exec(text);
  return match ? text.slice(0, match.index).split('\n').length : 1;
}

function resolveFile(files, from, spec) {
  if (!spec || !spec.startsWith('.')) return null;
  const base = normalize(join(dirname(from), spec.split('?')[0])).split(sep).join('/');
  return [base, `${base}.ts`, `${base}.mjs`, `${base}/index.ts`, `${base}/index.mjs`, base.replace(/\.js$/, '.ts')].find(p => files.has(p)) ?? null;
}

function loadPlugCard(file, text) {
  const idMatch = /\bid\s*:\s*['"]([^'"]+)['"]/.exec(text);
  if (idMatch && REPO_BY_ID.has(idMatch[1])) {
    if (!DISK_TEXT.has(file)) DISK_TEXT.set(file, existsSync(join(REPO_ROOT, file)) ? readFileSync(join(REPO_ROOT, file), 'utf8') : null);
    if (DISK_TEXT.get(file) === text) return { card: REPO_BY_ID.get(idMatch[1]), error: null };
  }
  const { outputText } = ts.transpileModule(text, { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  try {
    new Function('exports', 'module', outputText)(mod.exports, mod);
  } catch (error) {
    return { card: null, error: error instanceof Error ? error.message : String(error) };
  }
  const card = mod.exports.default ?? mod.exports;
  if (!card || typeof card !== 'object' || typeof card.id !== 'string' || !card.id.trim()) {
    return { card: null, error: 'plug card has no string id' };
  }
  return { card, error: null };
}

function readObjectKeys(files, file, variableName) {
  const keys = new Set(), text = files.get(file);
  if (!text) return { keys, exists: false };
  walk(treeOf(file, text), node => {
    if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name) || node.name.text !== variableName) return;
    const obj = unwrap(node.initializer);
    if (obj && ts.isObjectLiteralExpression(obj)) for (const prop of obj.properties) { const k = propName(prop.name); if (k) keys.add(k); }
  });
  return { keys, exists: true };
}

function attachedStateIn(tree) {
  const candidates = new Set(), attached = new Set(), selfPopulated = new Set();
  for (const stmt of tree.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name)) continue;
      const init = unwrap(decl.initializer);
      if (init && ts.isNewExpression(init) && ts.isIdentifier(init.expression) && /^(?:WeakMap|WeakSet)$/.test(init.expression.text)) continue;
      candidates.add(decl.name.text);
    }
  }
  if (!candidates.size) return attached;
  for (const stmt of tree.statements) {
    if (!ts.isFunctionDeclaration(stmt) || !stmt.name || !stmt.body) continue;
    const exported = stmt.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
    const isAttach = exported && ATTACH_FN.test(stmt.name.text), isDetach = exported && DETACH_FN.test(stmt.name.text);
    walk(stmt.body, node => {
      let hit = null;
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        if (ts.isIdentifier(node.left) && candidates.has(node.left.text)) hit = node.left.text;
        else if (ts.isElementAccessExpression(node.left) && ts.isIdentifier(node.left.expression) && candidates.has(node.left.expression.text)) hit = node.left.expression.text;
      } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && MUTATORS.has(node.expression.name.text)) {
        const target = unwrap(node.expression.expression);
        if (target && ts.isIdentifier(target) && candidates.has(target.text)) hit = target.text;
      }
      if (hit) (isAttach ? attached : !isDetach ? selfPopulated : null)?.add(hit);
    });
  }
  for (const name of selfPopulated) attached.delete(name);
  return attached;
}

function enclosingGuardedActions(node, tree) {
  const actions = new Set();
  for (let cur = node.parent; cur; cur = cur.parent) {
    if (ts.isIfStatement(cur) && node.getStart(tree) >= cur.thenStatement.getStart(tree) && node.getEnd() <= cur.thenStatement.getEnd()) {
      walk(cur.expression, child => {
        if (ts.isBinaryExpression(child) && child.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) {
          const left = unwrap(child.left), right = unwrap(child.right);
          if (ts.isIdentifier(left) && left.text === 'action' && stringValue(right)) actions.add(stringValue(right));
          if (ts.isIdentifier(right) && right.text === 'action' && stringValue(left)) actions.add(stringValue(left));
        } else if (ts.isCallExpression(child) && ts.isPropertyAccessExpression(child.expression) && child.expression.name.text === 'includes') {
          const list = stringArray(child.expression.expression), arg = unwrap(child.arguments[0]);
          if (list && arg && ts.isIdentifier(arg) && arg.text === 'action') for (const item of list) actions.add(item);
        }
      });
    } else if (ts.isCaseClause(cur)) {
      const value = stringValue(cur.expression);
      if (value) actions.add(value);
    }
  }
  return actions;
}

function collectModuleLiveReads(files, file, targetName, liveSet, checkAsk, visited = new Set()) {
  const visitKey = `${file}#${targetName ?? '*'}`;
  if (visited.has(visitKey) || !files.has(file)) return [];
  visited.add(visitKey);
  const tree = treeOf(file, files.get(file)), attached = attachedStateIn(tree), imported = new Map(), hits = [];
  for (const stmt of tree.statements) {
    if (!ts.isImportDeclaration(stmt) || stmt.importClause?.isTypeOnly) continue;
    const target = resolveFile(files, file, stringValue(stmt.moduleSpecifier)), bindings = stmt.importClause?.namedBindings;
    if (!skipShared(target) && bindings && ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) if (!el.isTypeOnly) imported.set(el.name.text, { file: target, name: (el.propertyName ?? el.name).text });
    }
  }
  const isCovered = node => liveSet.size > 0 && (() => { const g = enclosingGuardedActions(node, tree); return g.size > 0 && [...g].every(a => liveSet.has(a)); })();
  const inspectBody = fn => {
    const askNames = new Set(), firstParam = checkAsk ? fn.parameters?.[0]?.name : undefined;
    if (firstParam && ts.isIdentifier(firstParam)) askNames.add(firstParam.text);
    else if (firstParam && ts.isObjectBindingPattern(firstParam)) {
      for (const el of firstParam.elements) { const k = propName(el.propertyName ?? el.name); if (k && LIVE_ASK_FIELDS.has(k)) hits.push(`reads ask.${k}`); }
    }
    walk(fn, node => {
      if (checkAsk && ts.isPropertyAccessExpression(node) && LIVE_ASK_FIELDS.has(node.name.text) && ts.isIdentifier(unwrap(node.expression)) && askNames.has(unwrap(node.expression).text) && !isCovered(node)) {
        hits.push(`reads ask.${node.name.text}`);
      } else if (checkAsk && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'liveIn' && !isCovered(node)) {
        hits.push('calls liveIn(ask)');
      } else if (checkAsk && ts.isIdentifier(node) && (node.text === 'window' || node.text === 'document') && !ts.isPropertyAccessExpression(node.parent) && !ts.isTypeOfExpression(node.parent) && !isCovered(node)) {
        hits.push(`reads ${node.text}`);
      } else if (ts.isIdentifier(node) && attached.has(node.text) && !isCovered(node)) {
        const p = node.parent;
        if (!(ts.isBinaryExpression(p) && p.left === node && p.operatorToken.kind === ts.SyntaxKind.EqualsToken) && !(ts.isVariableDeclaration(p) && p.name === node)) hits.push(`reads main-thread ${node.text}`);
      } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && imported.has(node.expression.text) && !isCovered(node)) {
        const next = imported.get(node.expression.text);
        hits.push(...collectModuleLiveReads(files, next.file, next.name, liveSet, false, visited));
      }
    });
  };
  let foundTarget = false;
  for (const stmt of tree.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && (targetName ? stmt.name.text === targetName : !(ATTACH_FN.test(stmt.name.text) || DETACH_FN.test(stmt.name.text)))) {
      foundTarget = true; inspectBody(stmt);
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        const init = ts.isIdentifier(decl.name) && (!targetName || decl.name.text === targetName) ? unwrap(decl.initializer) : null;
        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) { foundTarget = true; inspectBody(init); }
      }
    }
  }
  return !foundTarget && targetName ? collectModuleLiveReads(files, file, undefined, liveSet, checkAsk, visited) : [...new Set(hits)];
}

function worldMainThreadReads(files, plugFile, openFn) {
  if (typeof openFn !== 'function') return [];
  const entries = importSpecs(openFn.toString()).map(spec => resolveFile(files, plugFile, spec)).filter(Boolean);
  return [...new Set(entries.flatMap(file => collectModuleLiveReads(files, file, undefined, new Set(), false)))];
}

function readCliDispatches(files) {
  const isName = n => !!n && (ts.isIdentifier(n) && n.text === 'name' || ts.isPropertyAccessExpression(n) && n.name.text === 'name');
  const findNamesIn = file => {
    if (!files.has(file)) return null;
    const names = new Set(), guarded = new Set(), unguarded = new Set(), tree = treeOf(file, files.get(file));
    walk(tree, node => {
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) {
        for (const [varNode, strNode] of [[unwrap(node.left), unwrap(node.right)], [unwrap(node.right), unwrap(node.left)]]) {
          const value = stringValue(strNode);
          if (!value || !isName(varNode)) continue;
          names.add(value);
          const p = node.parent, other = p && ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ? (p.left === node ? p.right : p.left) : null;
          (other && /args\.length/.test(other.getText(tree)) ? guarded : unguarded).add(value);
        }
      } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'includes') {
        const list = stringArray(node.expression.expression);
        if (list && isName(unwrap(node.arguments[0]))) for (const item of list) { names.add(item); unguarded.add(item); }
      }
    });
    for (const value of unguarded) guarded.delete(value);
    return { names, guarded };
  };
  const almagest = findNamesIn('tools/cli/almagest.mjs'), driver = findNamesIn('tools/cli/session/driver.mjs'), mcp = findNamesIn('tools/cli/mcp.mjs');
  return almagest || driver || mcp ? { almagest, driver, mcp, mcpLeft: readObjectKeys(files, 'tools/cli/mcp.mjs', 'left').keys } : null;
}

function readPageHandlerState(files) {
  const called = new Set(), handlers = [];
  const addFrom = expr => {
    const inner = unwrap(expr);
    if (inner && ts.isStringLiteralLike(inner)) called.add(inner.text);
    else if (inner && ts.isConditionalExpression(inner)) { addFrom(inner.whenTrue); addFrom(inner.whenFalse); }
  };
  for (const [file, text] of files) {
    if (!file.startsWith('src/') || !file.endsWith('.ts') || file.endsWith('.d.ts') || !/page!?\(/.test(text)) continue;
    walk(treeOf(file, text), node => {
      if (!ts.isCallExpression(node) || !node.arguments[0]) return;
      const callee = unwrap(node.expression);
      const isPage = callee && ((ts.isIdentifier(callee) && callee.text === 'page') || (ts.isPropertyAccessExpression(callee) && callee.name.text === 'page' && ts.isIdentifier(unwrap(callee.expression)) && /^(?:ask|request)$/.test(unwrap(callee.expression).text)));
      if (isPage) addFrom(node.arguments[0]);
    });
  }
  const actionsFile = 'src/ui/page/actions-verbs.dev.ts', verbsFile = 'src/ui/page/verbs.dev.ts';
  if (files.has(actionsFile)) {
    const tree = treeOf(actionsFile, files.get(actionsFile));
    walk(tree, node => {
      if (ts.isFunctionDeclaration(node) && node.name?.text === 'pageVerbs' && node.body) {
        for (const stmt of node.body.statements) {
          const obj = ts.isReturnStatement(stmt) ? unwrap(stmt.expression) : null;
          if (obj && ts.isObjectLiteralExpression(obj)) for (const p of obj.properties) { const n = propName(p.name); if (n) handlers.push({ file: actionsFile, line: lineOf(tree, p), name: n }); }
        }
      }
    });
  }
  if (files.has(verbsFile)) {
    const tree = treeOf(verbsFile, files.get(verbsFile));
    walk(tree, node => {
      if (ts.isFunctionDeclaration(node) && node.name?.text === 'pageVerb' && node.body) {
        walk(node.body, child => { const n = ts.isCaseClause(child) ? stringValue(child.expression) : undefined; if (n) handlers.push({ file: verbsFile, line: lineOf(tree, child), name: n }); });
      }
    });
  }
  return { called, handlers };
}

export function toolsPlaces(files) {
  const out = [];
  const put = (rule, file, line, what) => out.push({ rule, file, line, key: `${near(file)}: ${what}`, what });
  const loaded = [];
  for (const [file, text] of files) {
    if (!file.startsWith('src/') || !file.endsWith('/plug.ts')) continue;
    const { card, error } = loadPlugCard(file, text);
    if (error) put('verb-example', file, 1, `plug card could not be loaded: ${error}`);
    else if (card) loaded.push({ file, text, card });
  }
  if (!loaded.length) return out;
  loaded.sort((a, b) => (a.card.id < b.card.id ? -1 : a.card.id > b.card.id ? 1 : a.file < b.file ? -1 : 1));

  const seenOrderedIds = new Map(), seenUnorderedIds = new Map(), seenVerbNames = new Map();
  const unorderedViews = [], allVerbs = [];

  for (const { file, text, card } of loaded) {
    for (const hit of worldMainThreadReads(files, file, card.world?.open)) {
      put('apart-live', file, 1, `worker world ${card.id} ${hit}`);
    }
    for (const view of card.views ?? []) {
      const line = lineMatching(text, 'id', view.id);
      const ordered = view.order !== undefined, name = ordered ? view.id : `${card.id}/${view.id}`;
      const seenMap = ordered ? seenOrderedIds : seenUnorderedIds;
      if (!ordered) unorderedViews.push({ file, line, fullId: name, label: view.label ?? '', aliases: view.aliases ?? [] });
      const prev = seenMap.get(name);
      if (prev) put('tool-duplicate', file, line, `view ${name} duplicates ${ordered ? 'ordered ' : ''}view in ${prev}`);
      else seenMap.set(name, card.id);
    }
    for (const verb of card.verbs ?? []) allVerbs.push({ file, line: lineMatching(text, 'name', verb.name), owner: card.id, reads: card.reads ?? [], verb });
  }

  for (const view of unorderedViews) {
    if (seenOrderedIds.has(view.label.toLowerCase())) put('tool-duplicate', view.file, view.line, `view ${view.fullId} label "${view.label}" collides with ordered view ${view.label.toLowerCase()}`);
    for (const alias of view.aliases) if (seenOrderedIds.has(alias.toLowerCase())) put('tool-duplicate', view.file, view.line, `view ${view.fullId} alias "${alias}" collides with ordered view ${alias.toLowerCase()}`);
  }
  for (const { file, line, owner, verb } of allVerbs) {
    const prev = seenVerbNames.get(verb.name);
    if (prev) put('tool-duplicate', file, line, `verb ${verb.name} duplicates verb in ${prev}`);
    else seenVerbNames.set(verb.name, owner);
  }

  const shotsText = files.get('src/session/flight/shots.json');
  if (shotsText !== undefined) {
    try { JSON.parse(shotsText); } catch (error) { put('verb-example', 'src/session/flight/shots.json', 1, `shots.json could not be parsed: ${error instanceof Error ? error.message : String(error)}`); }
  }

  const { parse } = buildVerbSystem(loaded.map(entry => entry.card));
  const cli = readCliDispatches(files);
  for (const { file, line, reads, verb } of allVerbs) {
    if (!verb.notOnBare) {
      for (const kind of ['example', 'photographExample']) {
        const exampleText = verb[kind];
        if (!exampleText) continue;
        try {
          const parsed = parse(wordsOf(exampleText));
          if (parsed.name !== verb.name) put('verb-example', file, line, `${verb.name} ${kind} "${exampleText}" parses as ${parsed.name}`);
        } catch (error) {
          put('verb-example', file, line, `${verb.name} ${kind} "${exampleText}" fails parse: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
    if (cli && verb.byTool) {
      const inAlmagest = !!cli.almagest?.names.has(verb.name), inDriver = !!cli.driver?.names.has(verb.name);
      const inMcp = cli.mcpLeft.has(verb.name) || !!cli.mcp?.names.has(verb.name) || inDriver;
      if (!inAlmagest && !inDriver) put('tool-verb', file, line, `byTool verb ${verb.name} has no handler in almagest.mjs or driver.mjs`);
      else if (!inMcp) put('tool-verb', file, line, `byTool verb ${verb.name} has no handler in mcp.mjs`);
      if (inDriver && !inAlmagest && (!verb.words || verb.words.startsWith('[')) && cli.driver.guarded.has(verb.name)) {
        put('tool-verb', file, line, `byTool verb ${verb.name} allows zero arguments but driver.mjs guards it with args.length`);
      }
    }
    if (verb.calculates && !reads.length && typeof verb.answer === 'function') {
      const fnText = verb.answer.toString(), liveSet = new Set(verb.liveActions ?? []), inlineHits = [], inlineTree = treeOf('answer.js', `(${fnText})`);
      let target;
      walk(inlineTree, node => {
        if (!target && ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && !SKIP_CALLS.has(node.expression.name.text)) target = node.expression.name.text;
        if (ts.isPropertyAccessExpression(node) && LIVE_ASK_FIELDS.has(node.name.text)) {
          const guarded = enclosingGuardedActions(node, inlineTree);
          if (!(guarded.size > 0 && [...guarded].every(action => liveSet.has(action)))) inlineHits.push(`reads ${node.name.text}`);
        }
      });
      const importedHits = importSpecs(fnText).flatMap(spec => { const res = resolveFile(files, file, spec); return res ? collectModuleLiveReads(files, res, target, liveSet, true) : []; });
      for (const hit of new Set([...inlineHits, ...importedHits])) put('apart-live', file, line, `apart-worker verb ${verb.name} ${hit}`);
    }
  }

  const { called, handlers } = readPageHandlerState(files);
  for (const handler of handlers) if (!called.has(handler.name)) put('dead-handler', handler.file, handler.line, `page handler "${handler.name}" is never called by any plug`);
  if (cli?.driver) for (const name of cli.driver.names) if (!seenVerbNames.has(name)) put('dead-handler', 'tools/cli/session/driver.mjs', 1, `driver handler "${name}" matches no registered verb`);
  return out;
}
