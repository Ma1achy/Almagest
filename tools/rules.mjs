import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** Characters of code a file may have, without comments, spaces and imports: a move or a note changes nothing. */
export const MOST = 20_000;
/** The layers of src, lowest first: each imports only from its own and from those before it. */
export const LAYERS = [['core'], ['generated'], ['universe'], ['makers'], ['engine'], ['kinds'], ['session', 'journey', 'names', 'search', 'guide', 'observe'], ['ui', 'app', 'main.ts', 'headless.ts']];
const PAGE = LAYERS.at(-1), layerOf = file => LAYERS.findIndex(l => l.includes(part(file)));
const STORAGE = new Set(['localStorage', 'sessionStorage', 'indexedDB']);

const part = (file, n = 1) => file.split('/')[n];
const kindOf = file => file.startsWith('src/kinds/') && file.split('/').length > 3 ? part(file, 2) : null;

/** What each rule says to whoever breaks it. */
export const SAYS = {
  layer: `Each folder of src imports only from those before it: ${LAYERS.map(l => l.filter(n => !n.includes('.')).join(' ')).join(', ')}. Hand the value in, or move the shared part down.`,
  place: 'This folder is not part of the layout. Put the file into one of the folders AGENTS.md names.',
  kinds: 'A kind imports no other kind. Move what both need into src/engine or a folder of its own beside the kinds.',
  chance: 'Math.random gives another world each time. Draw from a seeded stream (src/core/streams.ts).',
  clock: 'Time is an input. Take the moment as an argument from the caller; the page reads the clock.',
  storage: 'Only the page keeps things in the browser. Take a small store { get, set } as an argument.',
  size: `A file has at most ${MOST} characters of code, and one on the list may only shrink. Put new work into a file of its own.`,
};

function resolved(files, from, spec) {
  if (!spec.startsWith('.')) return null;
  const path = normalize(join(dirname(from), spec.split('?')[0])).split(sep).join('/');
  return [path, `${path}.ts`, `${path}/index.ts`, path.replace(/\.js$/, '.ts')].find(p => files.has(p)) ?? null;
}

function* imports(tree) {
  const stack = [tree];
  while (stack.length) {
    const n = stack.pop();
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) yield [n.moduleSpecifier.text, n];
    else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) yield [n.arguments[0].text, n];
    else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && ts.isStringLiteral(n.argument.literal)) yield [n.argument.literal.text, n];
    ts.forEachChild(n, c => { stack.push(c); });
  }
}

function* uses(tree) {
  const stack = [tree];
  while (stack.length) {
    const n = stack.pop();
    if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'Math' && n.name.text === 'random') yield ['chance', n];
    else if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'Date' && n.name.text === 'now') yield ['clock', n];
    else if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'Date' && !n.arguments?.length) yield ['clock', n];
    else if (ts.isIdentifier(n) && STORAGE.has(n.text) && !ts.isPropertyAssignment(n.parent) && !ts.isTypeNode(n.parent)) yield ['storage', n];
    ts.forEachChild(n, c => { stack.push(c); });
  }
}

function sizeOf(text, tree) {
  if (!tree) return text.replace(/\/\*[^]*?\*\/|\/\/[^\n]*|\s+/g, '').length;
  let n = 0; const stack = [tree];
  while (stack.length) {
    const at = stack.pop(); if ((ts.isImportDeclaration(at) || ts.isExportDeclaration(at)) && at.moduleSpecifier) continue;
    if (ts.isJSDoc(at) || at.parent && ts.isImportTypeNode(at.parent) && at.parent.argument === at) continue;
    const parts = at.getChildren(tree); if (parts.length) stack.push(...parts); else n += at.getWidth(tree);
  }
  return n;
}

/** Every place that breaks a rule. `files`: path from the root -> text. `key` names a place by its last folder and its text, not by its line or its place in the tree, so that moving folders changes nothing. */
export function places(files) {
  const out = [], near = f => f.split('/').slice(-2).join('/');
  for (const [file, text] of files) {
    if (!/\.(ts|wgsl)$/.test(file) || file.endsWith('.d.ts')) continue;
    const tree = file.endsWith('.ts') ? ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true) : null, size = text.length > MOST && !file.includes('/generated/') ? sizeOf(text, tree) : 0;
    if (size > MOST) out.push({ rule: 'size', file, line: 1, key: near(file), size, what: `${size} characters of code` });
    const home = part(file), page = PAGE.includes(home), layer = layerOf(file);
    const at = (rule, line, what) => out.push({ rule, file, line, key: `${near(file)}: ${what}`, what }), put = (rule, node, what) => at(rule, tree.getLineAndCharacterOfPosition(node.getStart()).line + 1, what);
    if (layer < 0 && !file.endsWith('.d.ts')) at('place', 1, 'stands outside the layout');
    const goes = (spec, line) => {
      const to = resolved(files, file, spec); if (!to) return;
      const what = `imports ${near(to)}`;
      if (layer >= 0 && layerOf(to) > layer) at('layer', line, what);
      else if (kindOf(file) && kindOf(to) && kindOf(file) !== kindOf(to)) at('kinds', line, what);
    };
    if (!tree) { text.split('\n').forEach((l, i) => { const spec = /^\/\/\s*#import\s+(\S+)/.exec(l)?.[1]; if (spec) goes(spec, i + 1); }); continue; }
    for (const [spec, node] of imports(tree)) goes(spec, tree.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    for (const [rule, node] of uses(tree)) if (rule === 'chance' || !page) put(rule, node, node.getText().slice(0, 60));
  }
  return out;
}

/** New places, and entries of the list that no place answers to any more. A listed size is a ceiling. */
export function against(list, found) {
  const left = [...list], fresh = [];
  for (const f of [...found].sort((a, b) => (b.size ?? 0) - (a.size ?? 0))) {
    const fits = left.filter(l => l.rule === f.rule && l.key === f.key && (f.size === undefined || f.size <= l.size)).sort((a, b) => a.size - b.size), i = left.indexOf(fits[0]);
    if (i < 0) fresh.push(f); else left.splice(i, 1);
  }
  return { fresh, mended: left.filter(l => !fresh.some(f => f.rule === 'size' && l.rule === 'size' && f.key === l.key)) };
}

/** The list without what is mended, and each large file at the size it has now. */
export function slimmer(list, found) {
  const { mended } = against(list, found), sizes = found.filter(f => f.rule === 'size');
  return list.filter(l => !mended.includes(l)).map(l => {
    if (l.rule !== 'size') return l;
    const fits = sizes.filter(f => f.key === l.key && f.size <= l.size).sort((a, b) => b.size - a.size)[0];
    if (!fits) return l;
    sizes.splice(sizes.indexOf(fits), 1);
    return { ...l, size: fits.size };
  });
}

export function read(root) {
  const files = new Map();
  for (const d of readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })) {
    if (!d.isFile() || !/\.(ts|wgsl)$/.test(d.name)) continue;
    const path = join(d.parentPath, d.name); files.set(relative(root, path).split(sep).join('/'), readFileSync(path, 'utf8'));
  }
  return files;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), path = join(root, 'tools/rules.json'), less = process.argv.includes('--less');
  const found = places(read(root)), entry = ({ rule, key, size }) => size === undefined ? { rule, key } : { rule, key, size };
  const order = l => [...l].sort((a, b) => a.rule.localeCompare(b.rule) || a.key.localeCompare(b.key)), write = l => writeFileSync(path, `[\n${order(l).map(x => ' ' + JSON.stringify(x)).join(',\n')}\n]\n`);
  if (!existsSync(path)) { write(found.map(entry)); console.log(`${found.length} places of today listed`); process.exit(0); }
  const list = JSON.parse(readFileSync(path, 'utf8')), { fresh, mended } = against(list, found);
  const slim = slimmer(list, found);
  if (less) write(slim);
  for (const f of fresh) console.error(`${f.file}:${f.line}: ${f.what}. ${SAYS[f.rule]}`);
  if (!less) for (const m of mended) console.error(`Mended, take it off the list with npm run rules -- --less: ${m.rule}, ${m.key}`);
  console.log(`${found.length} places, ${less ? slim.length : list.length} on the list, ${fresh.length} new`);
  process.exitCode = fresh.length || (!less && mended.length) ? 1 : 0;
}
