import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { bareImports, drawing, worldFiles } from './bare-imports.mjs';
import { slopAgainst, slopCounts, SLOP_SAYS } from './slop.mjs';
import { FAILURE_SAYS, failurePlaces } from './failures.mjs';
import { SUFFIX_SAYS, suffixPlaces } from './suffixes.mjs';

/** The layers of src, lowest first: each imports only from its own and from those before it. */
export const LAYERS = [['core'], ['generated'], ['universe'], ['makers'], ['engine'], ['kinds'], ['session', 'journey', 'names', 'search', 'guide', 'observe'], ['ui', 'app', 'main.ts', 'headless.ts']];
const PAGE = LAYERS.at(-1), layerOf = file => LAYERS.findIndex(l => l.includes(part(file)));
const STORAGE = new Set(['localStorage', 'sessionStorage', 'indexedDB']);

/** The new engine, and what keeps one galaxy or one system on show at a time. */
const NEW = /^src\/(engine\/(bare|flat|level|world|web)[\w.-]*|session\/(bare\/.+|flight-[\w-]+|universe-flight|galaxy-frame)|app\/(bare|flight|live-flight)[\w.-]*)\.ts$/;
const STAGE = { has: file => /^src\/session\/((universe|star-system|renderer-session)\.ts$|old-stage\/)/.test(file) };

const part = (file, n = 1) => file.split('/')[n];
const kindOf = file => file.startsWith('src/kinds/') && file.split('/').length > 3 ? part(file, 2) : null;

/** What each rule says to whoever breaks it. */
export const SAYS = {
  layer: `Each folder of src imports only from those before it: ${LAYERS.map(l => l.filter(n => !n.includes('.')).join(' ')).join(', ')}. Hand the value in, or move the shared part down.`,
  place: 'This folder is not part of the layout. Put the file into one of the folders AGENTS.md names.',
  kinds: 'A kind imports no other kind. Move what both need into src/engine or a folder of its own beside the kinds.',
  chance: 'Math.random gives another world each time. Draw from a seeded stream (src/core/streams.ts).',
  clock: 'Time is an input. Take the moment as an argument from the caller; the page reads the clock.',
  bare: 'The base loads a photographic pass or its data. Put it behind an enabled guest and pass the base plain records.',
  world: 'What the world knows of a kind reaches no shader and no device. Leave the drawing in the kind\'s index.ts, and import other files\' plain parts.',
  stage: 'The new engine holds no current galaxy, system or scene, and asks nobody who does. Take what is near from the one tree of the world.',
  frame: 'The id of a frame is the address of what stands there. With a name of its own two of them would be one place.',
  storage: 'Only the page keeps things in the browser. Take a small store { get, set } as an argument.',
  ...SUFFIX_SAYS,
  ...FAILURE_SAYS,
};

function resolved(files, from, spec) {
  if (!spec.startsWith('.')) return null;
  const path = normalize(join(dirname(from), spec.split('?')[0])).split(sep).join('/');
  return [path, `${path}.ts`, `${path}/index.ts`, path.replace(/\.js$/, '.ts')].find(p => files.has(p)) ?? null;
}

function* imports(tree, urls = false) {
  const stack = [tree];
  while (stack.length) {
    const n = stack.pop();
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) yield [n.moduleSpecifier.text, n];
    else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) yield [n.arguments[0].text, n];
    else if (urls && ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) yield [null, n];
    else if (urls && ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'URL' && n.arguments?.[0] && ts.isStringLiteralLike(n.arguments[0])) yield [n.arguments[0].text, n];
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
    else if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'childFrame' && n.arguments[1] && ts.isObjectLiteralExpression(n.arguments[1]))
      for (const p of n.arguments[1].properties) if (ts.isPropertyAssignment(p) && p.name.getText() === 'id' && ts.isStringLiteral(p.initializer)) yield ['frame', p];
    ts.forEachChild(n, c => { stack.push(c); });
  }
}

/** Every place that breaks a rule. `files`: path from the root -> text. `key` names a place by its last folder and its text, not by its line or its place in the tree, so that moving folders changes nothing. */
export function barePage(files) { return bareImports(files, imports, resolved); }
export function worldOfKinds(files) { return bareImports(files, imports, resolved, worldFiles(files), drawing, 'world'); }

export function places(files, bare = barePage(files)) {
  const out = [], near = f => f.split('/').slice(-2).join('/');
  for (const [file, text] of files) {
    if (!/\.(ts|wgsl)$/.test(file) || file.endsWith('.d.ts')) continue;
    const tree = file.endsWith('.ts') ? ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true) : null;
    const home = part(file), page = PAGE.includes(home), layer = layerOf(file);
    const at = (rule, line, what) => out.push({ rule, file, line, key: `${near(file)}: ${what}`, what }), put = (rule, node, what) => at(rule, tree.getLineAndCharacterOfPosition(node.getStart()).line + 1, what);
    if (layer < 0 && !file.endsWith('.d.ts')) at('place', 1, 'stands outside the layout');
    const goes = (spec, line) => {
      const to = resolved(files, file, spec); if (!to) return;
      const what = `imports ${near(to)}`;
      if (layer >= 0 && layerOf(to) > layer) at('layer', line, what);
      else if (NEW.test(file) && STAGE.has(to)) at('stage', line, what);
      else if (kindOf(file) && kindOf(to) && kindOf(file) !== kindOf(to)) at('kinds', line, what);
    };
    if (!tree) { text.split('\n').forEach((l, i) => { const spec = /^\/\/\s*#import\s+(\S+)/.exec(l)?.[1]; if (spec) goes(spec, i + 1); }); continue; }
    for (const [spec, node] of imports(tree)) goes(spec, tree.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    for (const [rule, node] of uses(tree)) if (rule === 'chance' || rule === 'frame' || !page) put(rule, node, node.getText().slice(0, 60));
  }
  return out.concat(suffixPlaces(files, resolved), failurePlaces(files), bare.violations, worldOfKinds(files).violations);
}

/** New places, and entries of the list that no place answers to any more. */
export function against(list, found) {
  const left = [...list], fresh = [];
  for (const f of found) { const i = left.findIndex(l => l.rule === f.rule && l.key === f.key); if (i < 0) fresh.push(f); else left.splice(i, 1); }
  return { fresh, mended: left };
}

export function hiddenSources(root) {
  const listed = execFileSync('git', ['ls-files', '-oi', '--exclude-standard', 'src', 'tests', 'tools'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  return listed.split('\n').filter(f => /\.(ts|mjs|wgsl|rs|py|json)$/.test(f) && !/(^|\/)(node_modules|target|dist)\//.test(f));
}

export function read(root) {
  const files = new Map();
  const entry = join(root, 'bare.html');
  if (existsSync(entry)) files.set('bare.html', readFileSync(entry, 'utf8'));
  for (const d of readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })) {
    if (!d.isFile() || !/\.(ts|wgsl|json|txt|rs)$/.test(d.name)) continue;
    const path = join(d.parentPath, d.name); files.set(relative(root, path).split(sep).join('/'), readFileSync(path, 'utf8'));
  }
  return files;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), path = join(root, 'tools/rules.json'), less = process.argv.includes('--less');
  const files = read(root), bare = barePage(files);
  console.log(`Bare page and workers: ${bare.bytes} source bytes across ${bare.files.length} files`);
  const found = places(files, bare), entry = ({ rule, key }) => ({ rule, key });
  const order = l => [...l].sort((a, b) => a.rule.localeCompare(b.rule) || a.key.localeCompare(b.key)), write = l => writeFileSync(path, `[\n${order(l).map(x => ' ' + JSON.stringify(x)).join(',\n')}\n]\n`);
  if (!existsSync(path)) { write(found.map(entry)); console.log(`${found.length} places of today listed`); process.exit(0); }
  const list = JSON.parse(readFileSync(path, 'utf8')), { fresh, mended } = against(list, found);
  if (process.argv.includes('--add')) { write(list.concat(fresh.filter(f => process.argv.includes(f.rule)).map(entry))); process.exit(0); }
  const slim = list.filter(l => !mended.includes(l));
  if (less) write(slim);
  for (const f of fresh) console.error(`${f.file}:${f.line}: ${f.what}. ${SAYS[f.rule]}`);
  if (!less) for (const m of mended) console.error(`Mended, take it off the list with npm run rules -- --less: ${m.rule}, ${m.key}`);
  console.log(`${found.length} places, ${less ? slim.length : list.length} on the list, ${fresh.length} new`);
  const slopPath = join(root, 'tools/slop.json'), { counts, found: sloppy } = slopCounts(files), sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a < b ? -1 : 1));
  const keep = () => writeFileSync(slopPath, `{\n${Object.entries(sorted).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
  if (!existsSync(slopPath)) keep();
  const { worse, better } = slopAgainst(JSON.parse(readFileSync(slopPath, 'utf8')), counts);
  for (const { key, rule, may, has } of worse) {
    const where = sloppy.filter(p => p.rule === rule && (p.file === key || p.file.endsWith(`/${key}`))).map(p => p.at ?? `${p.file}:${p.line}`);
    console.error(`${key}: ${rule} ${has}, allowed ${may}. ${SLOP_SAYS[rule]} ${where.slice(0, 5).join(' ')}`);
  }
  if (less && !worse.length) keep();
  if (!less && better.length) console.error(`${better.length} counts are lower than allowed. Keep them so with npm run rules -- --less`);
  console.log(`${sloppy.length} places of slop, ${worse.length} counts too high`);
  const hidden = hiddenSources(root);
  for (const file of hidden) console.error(`${file}: git ignores this source, so it is in no commit. Narrow the ignore line (git check-ignore -v ${file}) and add the file.`);
  process.exitCode = hidden.length || fresh.length || worse.length || (!less && (mended.length || better.length)) ? 1 : 0;
}
