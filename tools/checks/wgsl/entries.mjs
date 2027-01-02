import { dirname, join } from 'node:path/posix';
import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const PROGRAM_SAYS = {
  'entry-missing': 'The pipeline asks for a program that its shader text does not have, so it is never made and nothing is drawn. Put the program back or write its name as it stands in the shader.',
  'entry-unnamed': 'No pipeline of src asks for this program of a shader. Connect it, or take it out with a commit of its own.',
  'entry-unread': 'This check cannot read which program the pipeline asks for. Write the name as a string, or hand it on from a table of strings.',
};

const ENTRY = /@(compute|vertex|fragment)\b(?:\s*@workgroup_size\s*\((?:[^()]|\([^()]*\))*\))?\s*(?:@\w+\s*)*fn\s+(\w+)/g;
const STAGES = new Set(['compute', 'vertex', 'fragment']), LISTED = new Set(['map', 'flatMap', 'forEach', 'filter']);
// source: OURS, two hosts make whatever programs the records of the volumes name; the names are read where the records are written
const RECORDS = [
  { by: 'src/engine/render/picture/screen.gpu.ts', names: ['piece', 'sum', 'blend'], beside: ['piece', 'sum', 'blend'] },
  { by: 'src/engine/render/picture/volume-fills.gpu.ts', names: ['entry'], beside: ['entry', 'order', 'groups'] },
];
const bare = text => text.replace(/\/\*[^]*?\*\//g, c => c.replace(/[^\n]/g, ' ')).replace(/\/\/(?! #(?:sky|flow) )[^\n]*/g, c => ' '.repeat(c.length));
const isFunction = node => ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node);

export function entriesOf(text) {
  return [...bare(text).matchAll(ENTRY)].map(({ 1: stage, 2: name, index }) => ({ stage, name, line: text.slice(0, index).split('\n').length }));
}

function plain(node) {
  while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAwaitExpression(node)) node = node.expression;
  return node;
}

function world(files) {
  const sources = [...files.keys()].filter(file => file.startsWith('src/') && !file.startsWith('src/old/') && /\.(?:ts|wgsl)$/.test(file) && !file.endsWith('.d.ts'));
  const held = new Map(), reaches = new Map(), calls = new Map();
  const found = (from, name) => {
    const path = join(dirname(from), name.replace(/\?.*$/, ''));
    return [path, path + '.ts', path + '/index.ts'].find(file => files.has(file));
  };
  const about = file => {
    if (held.has(file)) return held.get(file);
    const text = files.get(file), to = new Set(), types = new Set(), names = new Map(), one = { to, types, names, text };
    held.set(file, one);
    if (file.endsWith('.wgsl')) {
      for (const [, name] of text.matchAll(/^\s*\/\/ #import (\S+)/gm)) { const at = found(file, name); if (at) to.add(at); }
      return one;
    }
    one.tree = treeOf(file, text);
    for (const node of one.tree.statements) {
      if (!(ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) || !node.moduleSpecifier) continue;
      const at = found(file, node.moduleSpecifier.text), clause = node.importClause;
      if (at) types.add(at);
      if (!at || clause?.isTypeOnly) continue;
      to.add(at);
      if (clause?.name) names.set(clause.name.text, { file: at });
      const parts = clause?.namedBindings ?? node.exportClause;
      if (parts && ts.isNamespaceImport(parts)) names.set(parts.name.text, { file: at });
      else for (const part of parts?.elements ?? []) names.set(part.name.text, { file: at, name: (part.propertyName ?? part.name).text });
    }
    for (const [, name] of text.matchAll(/\bimport\(\s*'([^']+)'\s*\)/g)) { const at = found(file, name); if (at) to.add(at); }
    return one;
  };
  const reach = file => {
    if (reaches.has(file)) return reaches.get(file);
    const seen = new Set([file]);
    for (const one of seen) for (const to of about(one).to) seen.add(to);
    reaches.set(file, seen);
    return seen;
  };
  const callsOf = name => {
    if (!calls.size) for (const file of sources) if (file.endsWith('.ts')) {
      const { text } = about(file);
      if (!/gpu|pipe|shader|wgsl/i.test(file + text)) continue;
      const walk = node => {
        if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
          const called = plain(node.expression), member = ts.isPropertyAccessExpression(called), key = ts.isIdentifier(called) ? called.text : member ? called.name.text : undefined;
          if (key) { if (!calls.has(key)) calls.set(key, []); calls.get(key).push({ file, node, member }); }
        }
        ts.forEachChild(node, walk);
      };
      walk(about(file).tree);
    }
    return calls.get(name) ?? [];
  };
  return { sources, about, reach, callsOf, sees: (file, other) => about(file).types.has(other) || reach(file).has(other) };
}

// A name is followed to where it was given its value: a constant, the argument of each call, or each row of a table.
function reader({ about, callsOf, reach, sees }) {
  function declared(name, node, file) {
    for (let at = node.parent; at; at = at.parent) {
      for (const given of at.parameters ?? []) { const path = bound(given.name, name); if (path) return { given, path, owner: at, file }; }
      if ((ts.isForOfStatement(at)) && ts.isVariableDeclarationList(at.initializer)) {
        const path = bound(at.initializer.declarations[0].name, name);
        if (path) return { rows: at.expression, path, file, skips: [...at.statement.getText().matchAll(new RegExp(`if\\s*\\(${name}\\s*===\\s*'([^']*)'\\)\\s*continue`, 'g'))].map(m => m[1]) };
      }
      for (const row of ts.isBlock(at) || ts.isSourceFile(at) || ts.isCaseClause(at) ? at.statements : []) {
        if (ts.isVariableStatement(row)) for (const one of row.declarationList.declarations) { const path = bound(one.name, name); if (path && one.initializer) return { value: one.initializer, path, file, node: one }; }
        if ((ts.isFunctionDeclaration(row) || ts.isClassDeclaration(row)) && row.name?.text === name) return { value: row, path: [], file, node: row };
      }
    }
    const from = about(file).names.get(name);
    return from?.name && from.file.endsWith('.ts') ? exported(from) : undefined;
  }
  function exported({ file, name }, deep = 0) {
    for (const row of about(file).tree.statements) {
      if (ts.isVariableStatement(row)) for (const one of row.declarationList.declarations) if (one.name.text === name && one.initializer) return { value: one.initializer, path: [], file, node: one };
      if (ts.isFunctionDeclaration(row) && row.name?.text === name) return { value: row, path: [], file, node: row };
    }
    const on = about(file).names.get(name);
    return on?.name && on.file.endsWith('.ts') && deep < 5 ? exported(on, deep + 1) : undefined;
  }
  function bound(pattern, name) {
    if (ts.isIdentifier(pattern)) return pattern.text === name ? [] : undefined;
    for (const [i, part] of pattern.elements.entries()) {
      if (!ts.isBindingElement(part)) continue;
      const path = bound(part.name, name);
      if (path) return [ts.isArrayBindingPattern(pattern) ? part.dotDotDotToken ? 'rest' : i : (part.propertyName ?? part.name).text, ...path];
    }
  }
  // The type of a value may hold all its words already.
  function typed(given, path, file) {
    let type = path.length ? undefined : given.type;
    if (type && ts.isTypeReferenceNode(type)) type = about(file).tree.statements.find(row => ts.isTypeAliasDeclaration(row) && row.name.text === type.typeName.text)?.type;
    const words = type && (ts.isUnionTypeNode(type) ? type.types : [type]);
    return words?.every(one => ts.isLiteralTypeNode(one) && ts.isStringLiteral(one.literal)) ? words.map(one => ({ node: one.literal, file })) : undefined;
  }
  const all = (list, read) => { const out = []; for (const one of list) { const got = read(one); if (!got) return; out.push(...got); } return out; };
  const at = (places, path) => path.length ? all(places, place => member(place, path)) : places;
  function member({ node, file }, [key, ...path], deep = 0) {
    const places = places_(node, file, deep + 1);
    return places && all(places, ({ node: one, file }) => {
      if (ts.isArrayLiteralExpression(one)) {
        const part = one.elements[key];
        return part && !one.elements.some(ts.isSpreadElement) ? at([{ node: part, file }], path) : undefined;
      }
      if (!ts.isObjectLiteralExpression(one)) return;
      const part = one.properties.find(p => p.name?.text === key);
      if (!part) return [];
      return at([{ node: part.initializer ?? part.name, file }], path);
    });
  }
  function rows(node, file, deep) {
    const keys = ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText() === 'Object' && node.expression.name.text;
    if (keys === 'keys' || keys === 'entries') {
      const tables = places_(node.arguments[0], file, deep);
      return tables && all(tables, ({ node: one, file }) => ts.isObjectLiteralExpression(one) ? one.properties.map(p => ({ node: p.name, file, ...keys === 'keys' ? { key: true } : { pair: p } })) : undefined);
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'filter') return rows(plain(node.expression.expression), file, deep);
    const lists = places_(node, file, deep);
    return lists && all(lists, ({ node: one, file }) => one !== node && ts.isCallExpression(one) ? rows(one, file, deep + 1) : ts.isArrayLiteralExpression(one) ? all(one.elements, part => ts.isSpreadElement(part) ? rows(plain(part.expression), file, deep + 1) : [{ node: part, file }]) : undefined);
  }
  function followed(found, deep) {
    const { path, file } = found;
    if (found.rows) return rowsAt(rows(plain(found.rows), file, deep), path)?.filter(({ node }) => !found.skips.includes(node.text));
    if (found.value) return at([{ node: found.value, file }], path);
    const words = typed(found.given, path, file);
    if (words) return words;
    const { owner, given } = found, turn = owner.parameters.indexOf(given), call = owner.parent;
    if (ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) && LISTED.has(call.expression.name.text) && !turn) return rowsAt(rows(plain(call.expression.expression), file, deep), path);
    const name = ts.isConstructorDeclaration(owner) ? owner.parent.name?.text : owner.name?.text ?? (ts.isVariableDeclaration(call) || ts.isPropertyDeclaration(call) || ts.isPropertyAssignment(call) ? call.name.text : ts.isBinaryExpression(call) ? call.left.name?.text : undefined);
    const member = ts.isMethodDeclaration(owner), built = ts.isConstructorDeclaration(owner), kept = ts.isPropertyAssignment(call) || ts.isPropertyDeclaration(call) || ts.isBinaryExpression(call);
    let scope = ts.isFunctionDeclaration(owner) ? owner.parent : ts.isVariableDeclaration(call) ? call.parent.parent.parent : undefined;
    if (scope && ts.isSourceFile(scope)) scope = undefined;
    const asks = !name ? [] : callsOf(name).filter(one => {
      if (scope) return one.file === file && !one.member && one.node.pos >= scope.pos && one.node.end <= scope.end;
      if (member || kept) return one.member && sees(one.file, file);
      return !one.member && (one.file === file || built && reach(one.file).has(file) || about(one.file).names.has(name) && reach(one.file).has(file));
    });
    const from = all(asks, ({ node, file }) => {
      const handed = node.arguments?.[turn];
      if (!handed) return given.initializer ? [{ node: given.initializer, file: found.file }] : [];
      return [{ node: handed, file }];
    });
    return from?.length ? at(from, path) : undefined;
  }
  const rowsAt = (list, path) => list && all(list, row => {
    if (!row.pair) return at([row], path);
    return path[0] === 0 ? [{ node: row.node, file: row.file, key: true }] : path[0] === 1 && row.pair.initializer ? at([{ node: row.pair.initializer, file: row.file }], path.slice(1)) : undefined;
  });
  function places_(node, file, deep = 0) {
    node = plain(node);
    if (deep > 24) return;
    if (ts.isConditionalExpression(node)) return all([node.whenTrue, node.whenFalse], one => places_(one, file, deep + 1));
    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)) return all([node.left, node.right], one => places_(one, file, deep + 1));
    if (ts.isIdentifier(node) && node.text === 'undefined') return [];
    if (ts.isIdentifier(node) || ts.isShorthandPropertyAssignment(node)) {
      const found = declared(node.text ?? node.name.text, node, file), got = found && followed(found, deep + 1);
      return got && all(got, one => one.key ? [one] : places_(one.node, one.file, deep + 1));
    }
    if (ts.isPropertyAccessExpression(node)) { const got = member({ node: node.expression, file }, [node.name.text], deep); return got && all(got, one => places_(one.node, one.file, deep + 1)); }
    if (ts.isElementAccessExpression(node)) {
      const tables = places_(node.expression, file, deep + 1);
      return tables && all(tables, ({ node: one, file }) => ts.isArrayLiteralExpression(one) ? all(one.elements, part => places_(part, file, deep + 1)) : ts.isObjectLiteralExpression(one) ? all(one.properties, part => part.initializer ? places_(part.initializer, file, deep + 1) : undefined) : undefined);
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const [left, right] = [node.left, node.right].map(one => places_(one, file, deep + 1)?.map(({ word, node }) => word ?? (ts.isStringLiteralLike(node) ? node.text : undefined)));
      return left && right && ![...left, ...right].includes(undefined) ? left.flatMap(a => right.map(b => ({ word: a + b, node, file }))) : undefined;
    }
    if (ts.isTemplateExpression(node)) {
      let words = [node.head.text];
      for (const { expression, literal } of node.templateSpans) {
        const got = places_(expression, file, deep + 1);
        if (!got || got.some(({ word, node }) => word === undefined && !ts.isStringLiteralLike(node))) return;
        words = words.flatMap(word => got.map(one => word + (one.word ?? one.node.text) + literal.text));
      }
      return words.map(word => ({ word, node, file }));
    }
    return [{ node, file }];
  }
  return { places: places_, declared };
}

// The files that give a module its text; `known` is false where a part of it comes from somewhere that cannot be followed.
function codeFiles(node, file, { about }, { declared, places }) {
  const out = new Set(), seen = new Set(), work = [[node, file]];
  let known = true;
  const walk = (part, from) => {
    if (part.kind >= ts.SyntaxKind.FirstTypeNode && part.kind <= ts.SyntaxKind.LastTypeNode) return;
    if (ts.isStringLiteralLike(part) || ts.isTemplateHead(part) || ts.isTemplateMiddleOrTemplateTail(part)) { if (part.text.includes('fn ')) out.add(from); return; }
    if (ts.isPropertyAccessExpression(part) && part.expression.kind === ts.SyntaxKind.ThisKeyword) {
      const sets = [];
      const find = one => {
        if (ts.isPropertyDeclaration(one) && one.name.text === part.name.text && one.initializer) sets.push(one.initializer);
        if (ts.isBinaryExpression(one) && [ts.SyntaxKind.EqualsToken, ts.SyntaxKind.QuestionQuestionEqualsToken].includes(one.operatorToken.kind) && ts.isPropertyAccessExpression(one.left) && one.left.expression.kind === ts.SyntaxKind.ThisKeyword && one.left.name.text === part.name.text) sets.push(one.right);
        ts.forEachChild(one, find);
      };
      let owner = part; while (owner && !ts.isClassDeclaration(owner)) owner = owner.parent;
      if (owner) find(owner);
      if (sets.length) for (const one of sets) work.push([one, from]); else known = false;
      return;
    }
    if (ts.isIdentifier(part)) {
      if (ts.isPropertyAccessExpression(part.parent) && part.parent.name === part || ts.isPropertyAssignment(part.parent) && part.parent.name === part || part.text === 'device') return;
      const got = about(from).names.get(part.text);
      if (got) { out.add(got.file); return; }
      const found = declared(part.text, part, from);
      if (found?.value) work.push([found.value, found.file]);
      else if (found) { const given = places(part, from); if (given) for (const one of given) work.push([one.node, one.file]); else known = false; }
      return;
    }
    ts.forEachChild(part, one => walk(one, from));
  };
  while (work.length) {
    const [one, from] = work.pop();
    if (seen.has(one)) continue;
    seen.add(one);
    if (seen.size > 300) { known = false; break; }
    walk(one, from);
  }
  return { files: out, known: known && out.size > 0 };
}

export function programPlaces(files) {
  const all = world(files), { sources, about, reach } = all, read = reader(all), out = [], programs = new Map(), named = new Set();
  for (const file of sources) {
    const text = files.get(file);
    if (/@(?:compute|vertex|fragment)\b/.test(text)) programs.set(file, entriesOf(text));
  }
  const place = (rule, file, line, what) => out.push({ rule, file, line, key: `${file.split('/').slice(-3).join('/')}: ${what}`, what });
  for (const file of sources) {
    if (!file.endsWith('.ts') || !/\b(?:compute|vertex|fragment)\s*:/.test(files.get(file))) continue;
    const { tree } = about(file);
    const visit = node => {
      if (ts.isObjectLiteralExpression(node) && node.properties.some(part => part.name?.text === 'module')) {
        let up = node.parent;
        while (up && !ts.isPropertyAssignment(up) && (ts.isConditionalExpression(up) || ts.isParenthesizedExpression(up) || ts.isVariableDeclaration(up))) { if (ts.isVariableDeclaration(up)) break; up = up.parent; }
        const stage = up?.name?.text, own = node.properties.find(part => part.name?.text === 'entryPoint');
        if (STAGES.has(stage)) {
          const at = own ?? node, line = tree.getLineAndCharacterOfPosition(at.getStart()).line + 1, given = own && (own.initializer ?? own);
          const shader = node.properties.find(part => part.name.text === 'module'), code = codeFiles(shader.initializer ?? shader, file, all, read);
          const got = given && read.places(given, file), words = got?.map(({ word, key, node }) => word ?? (key || ts.isStringLiteralLike(node) ? node.text : undefined)).filter(word => word !== '');
          const within = new Set([...code.files].flatMap(one => [...reach(one)]));
          const fits = word => [...programs].filter(([at, list]) => (!code.known || within.has(at)) && list.some(one => one.stage === stage && (word === undefined || one.name === word)));
          const name = (word, found) => { for (const at of found) named.add(`${at} ${stage} ${word}`); };
          if (!given) for (const at of code.files) for (const one of programs.get(at) ?? []) if (one.stage === stage) name(one.name, [at]);
          if (given && RECORDS.some(({ by }) => by === file) && !words?.length) { ts.forEachChild(node, visit); return; }
          if (given && (!words?.length || words.includes(undefined))) place('entry-unread', file, line, `the ${stage} of ${given.getText().replace(/\s+/g, ' ').slice(0, 60)}`);
          // source: OURS, a name put together of parts is read with every value of each part, and some of them never meet
          else for (const word of new Set(words)) {
            const found = fits(word);
            if (!found.length && !(got.some(one => one.word === word) && words.some(other => fits(other).length))) place('entry-missing', file, line, `${stage} ${word} stands in no shader it is made of`);
            name(word, found.map(([at]) => at));
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  for (const { names, beside } of RECORDS) for (const file of sources) {
    if (!file.endsWith('.ts') || !beside.every(name => files.get(file).includes(name))) continue;
    const { tree } = about(file);
    const visit = node => {
      if (ts.isObjectLiteralExpression(node) && beside.every(name => node.properties.some(part => part.name?.text === name))) for (const part of node.properties) if (names.includes(part.name?.text)) {
        const line = tree.getLineAndCharacterOfPosition(part.getStart()).line + 1, words = read.places(part.initializer ?? part, file)?.map(one => one.word ?? one.node.text);
        if (!words?.length || words.includes(undefined)) { place('entry-unread', file, line, `the ${part.name.text} of a record`); continue; }
        for (const word of new Set(words)) {
          const found = [...programs].filter(([, list]) => list.some(one => one.stage === 'compute' && one.name === word));
          if (!found.length) place('entry-missing', file, line, `compute ${word} stands in no shader it is made of`);
          for (const [at] of found) named.add(`${at} compute ${word}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  for (const [file, list] of programs) for (const { stage, name, line } of list) if (!named.has(`${file} ${stage} ${name}`)) place('entry-unnamed', file, line, `${stage} ${name}`);
  return out;
}
