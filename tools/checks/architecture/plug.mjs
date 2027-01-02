// The shared files name no system: each has one plug.ts of its own, and these files read the register.
import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const PLUG_SAYS = {
  plug: 'This file is shared and names no system. Write src/<layer>/<your system>/plug.ts (src/session/plug/contract.ts says what it holds, src/session/things/plug.ts is a short one); levels, jobs, fields, views, verbs and settings are read from there.',
  'plug-form': 'A plug is `export default { id: \'...\', ... } satisfies Plug`. It imports only types and loads its code by import() when asked, so that the tools can read it without a build and nothing of it is fetched before.',
};
export const isPlug = file => file.endsWith('/plug.ts');
/** Shared files that are no TypeScript. */
export const TABLES = ['src/ui/verbs.mjs'];
const SHARED = new Set([...TABLES, 'src/session/levels.ts', 'src/session/workers/address.worker.ts', 'src/session/workers/crew.worker.ts', 'src/ui/agent/serve.dev.ts',
  'src/session/plug/register.ts', 'src/search/fields.ts', 'src/search/field/list.dev.ts', 'src/engine/render/views/debug/views.dev.ts', 'src/universe/common.ts']);
const systemSource = /^src\/(?:(?:makers|kinds)\/|search\/field[-\/](?!site|list|page|service))/;
const near = file => file.split('/').slice(-2).join('/');
const bareValue = n => { while (n && (ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isParenthesizedExpression(n))) n = n.expression; return n; };
const word = n => n && (ts.isStringLiteralLike(n) || ts.isIdentifier(n)) ? n.text : undefined;

function cardOf(file, text) {
  const tree = treeOf(file, text), given = tree.statements.find(s => ts.isExportAssignment(s) && !s.isExportEquals);
  const says = given && ts.isSatisfiesExpression(given.expression) && given.expression.type.getText() === 'Plug';
  const card = bareValue(given?.expression), record = card && ts.isObjectLiteralExpression(card) ? card : undefined;
  const id = record?.properties.find(p => p.name && word(p.name) === 'id')?.initializer;
  return { tree, given, ok: !!(says && record && id && ts.isStringLiteral(id)), id: id && ts.isStringLiteral(id) ? id.text : undefined };
}

/** What each table holds: a name in it is a line somebody wrote there. */
function* rowsOf(file, tree) {
  const tables = { 'src/ui/verbs.mjs': ['entries', 'verb'], 'src/ui/agent/serve.dev.ts': ['served', 'verb'], 'src/universe/common.ts': ['LAWS', 'setting'], 'src/engine/render/views/debug/views.dev.ts': ['views', 'view'] };
  const [name, what] = tables[file] ?? [];
  if (!name) return;
  for (const s of tree.statements) if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) {
    const value = bareValue(d.initializer);
    if (word(d.name) !== name || !value) continue;
    const rows = ts.isObjectLiteralExpression(value) ? value.properties.map(p => [p, p.name]) : ts.isArrayLiteralExpression(value)
      ? value.elements.map(e => [e, ts.isArrayLiteralExpression(e) ? e.elements[0] : ts.isCallExpression(e) ? e.arguments[0] : undefined]) : [];
    for (const [row, key] of rows) if (word(key)) yield [row, `${what} ${word(key)}`];
  }
}

export function plugPlaces(files, imports, resolved) {
  const out = [], put = (rule, file, tree, node, what) => out.push({ rule, file, line: tree.getLineAndCharacterOfPosition(node.getStart()).line + 1, what, key: `${near(file)}: ${what}` });
  const ids = new Set(), implementations = new Set();
  for (const [file, text] of files) if (isPlug(file)) {
    const { tree, given, ok, id } = cardOf(file, text);
    for (const [spec, node] of imports(tree)) {
      if (!ts.isCallExpression(node)) continue;
      const target = resolved(files, file, spec);
      if (target && !target.startsWith('src/core/') && !SHARED.has(target)) implementations.add(target);
    }
    if (id) ids.add(id);
    if (!ok) put('plug-form', file, tree, given ?? tree, 'is no card');
    for (const s of tree.statements) if (!(s === given || ts.isImportDeclaration(s) && s.importClause?.isTypeOnly || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)))
      put('plug-form', file, tree, s, 'holds ' + s.getText().split('\n')[0].slice(0, 60));
  }
  function belongsToSystem(file, seen = new Set()) {
    if (systemSource.test(file) || implementations.has(file) || isPlug(file)) return true;
    if (seen.has(file) || !file.endsWith('.ts')) return false;
    seen.add(file);
    return treeOf(file, files.get(file)).statements.some(s => {
      if (!ts.isExportDeclaration(s) || !s.moduleSpecifier) return false;
      const to = resolved(files, file, s.moduleSpecifier.text);
      return to && belongsToSystem(to, seen);
    });
  }
  for (const [file, text] of files) {
    if (!/\.(ts|mjs)$/.test(file) || file.endsWith('.d.ts')) continue;
    const shared = SHARED.has(file);
    if (!shared && !text.includes('/plug')) continue;
    const tree = treeOf(file, text);
    for (const [spec, node] of imports(tree)) {
      const to = resolved(files, file, spec);
      if (!to) continue;
      if (isPlug(to) || shared && belongsToSystem(to)) put('plug', file, tree, node, `imports ${near(to)}`);
    }
    if (!shared) continue;
    for (const [node, what] of rowsOf(file, tree)) put('plug', file, tree, node, 'has the ' + what);
    const visit = n => {
      const said = ts.isStringLiteralLike(n) ? n.text : ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n) ? word(n.name) : undefined;
      if (said !== undefined && ids.has(said.split('/')[0]) && !ts.isPropertyAssignment(n.parent)) put('plug', file, tree, n, `names ${said}`);
      ts.forEachChild(n, visit);
    };
    visit(tree);
  }
  return out;
}
