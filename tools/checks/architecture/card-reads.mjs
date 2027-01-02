import ts from 'typescript';
import { treeOf } from '../parsed.mjs';
import { isPlug } from './plug.mjs';

export const CARD_READS_SAYS = {
  'card-reads': 'The code behind this card asks for a face that the card does not name, and throws when somebody uses it. Name it in `reads` of the card, or in `from` of the face that asks.',
};
// source: src/session/plug/contract.ts, what each entrance of a card is handed to ask for faces with
const HANDED = /^(?:take\w*|host|ask|faces)$/;
const bare = n => { while (n && (ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isParenthesizedExpression(n) || ts.isNonNullExpression(n) || ts.isAwaitExpression(n))) n = n.expression; return n; };
const word = n => n && (ts.isStringLiteralLike(n) || ts.isIdentifier(n)) ? n.text : undefined;
const isLaw = n => n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isClassDeclaration(n));
const prop = (record, name) => record && ts.isObjectLiteralExpression(record) ? record.properties.find(p => p.name && word(p.name) === name) : undefined;
const valueAt = (record, name) => { const p = prop(record, name); return p && ts.isMethodDeclaration(p) ? p : bare(p?.initializer); };
const listed = n => n && ts.isArrayLiteralExpression(n) ? n.elements.map(word) : [];
const rows = n => n && ts.isArrayLiteralExpression(n) ? n.elements.map(bare) : [];

/** Everything that the code behind each card asks for, followed through calls, loaded files and shared functions. */
export function cardReads(files, resolved) {
  const out = new Map(), faces = new Set(), cards = [], tops = new Map();
  function topsOf(file) {
    if (tops.has(file)) return tops.get(file);
    const names = new Map(), tree = treeOf(file, files.get(file)), stars = [];
    tops.set(file, { names, stars });
    for (const s of tree.statements) {
      if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) names.set(s.name.text, { file, node: s });
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && isLaw(bare(d.initializer))) names.set(d.name.text, { file, node: bare(d.initializer) });
      const from = (ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier && resolved(files, file, s.moduleSpecifier.text);
      if (!from || !files.has(from)) continue;
      const bindings = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : s.exportClause;
      if (!bindings) { if (ts.isExportDeclaration(s)) stars.push(from); continue; }
      if (bindings.elements) for (const e of bindings.elements) names.set(e.name.text, { from, name: (e.propertyName ?? e.name).text });
    }
    return tops.get(file);
  }
  function found(file, name, seen = new Set()) {
    if (!files.has(file) || seen.has(file + name)) return;
    seen.add(file + name);
    const { names, stars } = topsOf(file), had = names.get(name);
    if (had?.node) return had;
    if (had) return found(had.from, had.name, seen);
    for (const star of stars) { const there = found(star, name, seen); if (there) return there; }
  }
  const loaded = (file, n) => { const call = bare(n); return call && ts.isCallExpression(call) && call.expression.kind === ts.SyntaxKind.ImportKeyword && word(call.arguments[0]) ? resolved(files, file, call.arguments[0].text) : undefined; };

  function follow({ file, node }, handed, said, tell, seen) {
    const key = [file, node.pos, [...handed].sort(), [...said].map(([name, { text }]) => name + text).sort()].join();
    if (seen.has(key)) return;
    seen.add(key);
    const has = new Set(handed), words = new Map(said), local = new Map(), entered = ts.isClassDeclaration(node) && handed.size > 0;
    const carries = n => {
      n = bare(n);
      if (!n) return false;
      if (ts.isIdentifier(n)) return has.has(n.text);
      if (ts.isPropertyAccessExpression(n)) return HANDED.test(n.name.text) && (carries(n.expression) || entered && n.expression.kind === ts.SyntaxKind.ThisKeyword);
      if (ts.isCallExpression(n)) return carries(n.expression) && !faces.has(word(n.arguments[0]));
      if (ts.isConditionalExpression(n)) return carries(n.whenTrue) || carries(n.whenFalse);
      if (ts.isBinaryExpression(n)) return n.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken && (carries(n.left) || carries(n.right));
      if (ts.isObjectLiteralExpression(n)) return n.properties.some(p => ts.isShorthandPropertyAssignment(p) ? has.has(p.name.text) : ts.isSpreadAssignment(p) ? carries(p.expression) : ts.isPropertyAssignment(p) && carries(p.initializer));
      return false;
    };
    const take = name => { if (ts.isIdentifier(name)) has.add(name.text); else if (ts.isObjectBindingPattern(name)) for (const e of name.elements) if (HANDED.test(word(e.propertyName ?? e.name) ?? '')) take(e.name); };
    const bindLoaded = (pattern, from) => { if (ts.isObjectBindingPattern(pattern)) for (const e of pattern.elements) if (ts.isIdentifier(e.name)) local.set(e.name.text, { from, name: word(e.propertyName ?? e.name) }); else if (ts.isIdentifier(pattern)) local.set(pattern.text, { from }); };
    const target = callee => {
      const n = bare(callee);
      if (ts.isIdentifier(n)) { const own = local.get(n.text); return own ? own.node ? own : own.name && found(own.from, own.name) : found(file, n.text); }
      if (!ts.isPropertyAccessExpression(n)) return;
      const from = loaded(file, n.expression) ?? (ts.isIdentifier(bare(n.expression)) ? local.get(bare(n.expression).text)?.from : undefined);
      return from && found(from, n.name.text);
    };
    (function declare(n) {
      if (ts.isVariableDeclaration(n) && n.initializer) {
        const made = bare(n.initializer), from = loaded(file, made);
        if (from) { if (ts.isObjectBindingPattern(n.name)) for (const e of n.name.elements) local.set(e.name.getText(), { from, name: word(e.propertyName ?? e.name) }); else local.set(n.name.getText(), { from }); }
        else if (isLaw(made) && ts.isIdentifier(n.name)) local.set(n.name.text, { file, node: made });
        else if (carries(made)) take(n.name);
      }
      if (ts.isFunctionDeclaration(n) && n !== node && n.name) local.set(n.name.text, { file, node: n });
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'then') {
        const from = loaded(file, n.expression.expression), then = bare(n.arguments[0]), pattern = then && isLaw(then) ? then.parameters?.[0]?.name : undefined;
        if (from && pattern) { if (ts.isObjectBindingPattern(pattern)) for (const e of pattern.elements) local.set(e.name.getText(), { from, name: word(e.propertyName ?? e.name) }); else local.set(pattern.getText(), { from }); }
      }
      ts.forEachChild(n, declare);
    })(node);
    (function walk(n) {
      if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
        const first = bare(n.arguments?.[0]), named = first && ts.isIdentifier(first) ? words.get(first.text) : first && ts.isStringLiteralLike(first) ? { text: first.text, node: first } : undefined;
        if (named && faces.has(named.text) && carries(n.expression)) tell(named);
        else if ((n.arguments ?? []).some(carries)) {
          const to = target(n.expression);
          if (to) {
            const ctor = ts.isClassDeclaration(to.node) ? to.node.members.find(ts.isConstructorDeclaration) : to.node, next = new Set(), texts = new Map();
            ctor?.parameters.forEach((p, i) => {
              const given = bare(n.arguments[i]);
              if (!given) return;
              if (carries(given)) { if (ts.isIdentifier(p.name)) next.add(p.name.text); else if (ts.isObjectBindingPattern(p.name)) for (const e of p.name.elements) if (HANDED.test(word(e.propertyName ?? e.name) ?? '')) next.add(e.name.getText()); }
              else if (ts.isStringLiteralLike(given) && ts.isIdentifier(p.name)) texts.set(p.name.text, { text: given.text, node: given });
              else if (ts.isIdentifier(given) && words.has(given.text) && ts.isIdentifier(p.name)) texts.set(p.name.text, words.get(given.text));
            });
            if (next.size) follow(to, next, texts, tell, seen);
          }
        }
      }
      ts.forEachChild(n, walk);
    })(node);
  }

  for (const [file, text] of files) if (isPlug(file)) {
    const given = treeOf(file, text).statements.find(s => ts.isExportAssignment(s)), card = bare(given?.expression);
    if (!card || !ts.isObjectLiteralExpression(card)) continue;
    cards.push({ file, card });
    for (const p of bare(valueAt(card, 'gives'))?.properties ?? []) faces.add(word(p.name));
  }
  for (const { file, card } of cards) {
    const reads = new Set(listed(valueAt(card, 'reads'))), id = word(valueAt(card, 'id'));
    const enter = (node, allowed, from, parameters) => {
      if (!isLaw(node)) return;
      const names = parameters(node.parameters).filter(Boolean).flatMap(p => ts.isIdentifier(p.name) ? [p.name.text] : ts.isObjectBindingPattern(p.name) ? p.name.elements.filter(e => HANDED.test(word(e.propertyName ?? e.name) ?? '')).map(e => e.name.getText()) : []);
      follow({ file, node }, new Set(names), new Map(), ({ text: face, node: at }) => {
        if (allowed.has(face)) return;
        const tree = at.getSourceFile(), what = `is asked for ${face} by ${id}${from}, whose card does not name it`, key = `${tree.fileName}: ${what}`;
        if (!out.has(key)) out.set(key, { rule: 'card-reads', file: tree.fileName, line: tree.getLineAndCharacterOfPosition(at.getStart()).line + 1, what, key });
      }, new Set());
    };
    for (const p of bare(valueAt(card, 'gives'))?.properties ?? []) enter(valueAt(bare(p.initializer), 'open'), new Set(listed(valueAt(bare(p.initializer), 'from'))), ' for ' + word(p.name), ([a]) => [a]);
    const jobs = valueAt(card, 'jobs');
    enter(isLaw(jobs) ? jobs : valueAt(jobs, 'open'), reads, '', isLaw(jobs) ? ([a]) => [a] : ([, b]) => [b]);
    enter(valueAt(valueAt(card, 'world'), 'open'), reads, '', ([a]) => [a]);
    enter(valueAt(valueAt(card, 'picture'), 'open'), reads, '', ([, b]) => [b]);
    enter(valueAt(card, 'doctor'), reads, '', ([, b]) => [b]);
    for (const verb of rows(valueAt(card, 'verbs'))) if (!prop(verb, 'readsAll')) enter(valueAt(verb, 'answer'), reads, '', ([a]) => [a]);
    for (const finder of rows(valueAt(card, 'finders'))) enter(valueAt(finder, 'read'), reads, '', ([a]) => [a]);
  }
  return [...out.values()];
}
