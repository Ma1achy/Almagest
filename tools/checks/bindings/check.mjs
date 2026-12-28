// Is a commit a pure move? Every shader text and pipeline of the engine before and after it, for every setting of settings.mjs.
//   node tools/checks/bindings/check.mjs <before> [after]     two commits, or trees on disk; `after` is this tree if it is left out
// Free: comments, spaces, the order of declarations, which file a line stands in. Not free: names, code, layouts, constants, labels of pipelines.
// And for TypeScript: what each file of src gives out (exports.mjs).
//   --values            for a number that became a name, or the other way round: names of numbers are read as the numbers (values.mjs).
//                       New and changed exports are then only listed.
//   --tests [files]     also run these test files on both sides, or, without names, those that read a changed file; the results must agree.
//                       This is slow: send it through the queue of the processor.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { declarations, differences } from './text.mjs';
import { valued } from './values.mjs';
import { exportsMoved, exportsOf } from './exports.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../../..'), work = realpathSync(mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'moves-')));
const values = process.argv.includes('--values'), read = values ? valued : declarations;
const args = process.argv.slice(2).filter(a => a !== '--values'), cut = args.indexOf('--tests'), testing = cut >= 0;
const named = testing ? args.slice(cut + 1) : [], [first, second] = testing ? args.slice(0, cut) : args;
if (!first) { console.error('node tools/checks/bindings/check.mjs <before> [after] [--values] [--tests [files]]'); process.exit(2); }
/** A commit's files, without a branch or a worktree of their own. */
function tree(what, name) {
  if (existsSync(what) && statSync(what).isDirectory()) return resolve(what);
  const dir = join(work, name), id = execFileSync('git', ['rev-parse', '--verify', `${what}^{commit}`], { cwd: root, encoding: 'utf8' }).trim();
  execFileSync('mkdir', [dir]);
  // Only what the engine's code is made of; the tests read more.
  const parts = testing ? [] : ['src', 'tools', 'data', 'tsconfig.json', 'vite.config.ts', 'package.json'];
  execFileSync('tar', ['-x', '-C', dir], { input: execFileSync('git', ['archive', id, ...parts], { cwd: root, maxBuffer: 2 ** 31 - 1 }) });
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
  return dir;
}
const QUERIES = ['', '?g2=0'];
function record(dir, name) {
  return QUERIES.map((query, i) => {
    const file = join(work, `${name}-${i}.json`);
    const own = join(dir, 'tools/checks/bindings/record.mjs'), r = spawnSync(process.execPath, [existsSync(own) ? own : join(here, 'record.mjs'), dir, file, query], { encoding: 'utf8', maxBuffer: 2 ** 28 });
    if (r.status) { console.error(`${name}${query}: the shaders could not be read.\n${r.stdout}${r.stderr}`); process.exitCode = 2; }
    if (!existsSync(file)) throw Error(`${name}${query}: no record`);
    return JSON.parse(readFileSync(file, 'utf8'));
  });
}

let bad = 0;
const say = line => { bad++; console.log(line); };
try {
  const a = tree(first, 'before'), b = second ? tree(second, 'after') : root;
  const was = record(a, 'before'), is = record(b, 'after');
  QUERIES.forEach((query, q) => compare(was[q], is[q], query));
  const moved = exportsMoved(exportsOf(a), exportsOf(b));
  moved.forEach(l => values ? console.log(`exports, not counted: ${l}`) : say(`exports: ${l}`));
  if (testing) results(a, b).forEach(l => say(`test: ${l}`));
} finally { rmSync(work, { recursive: true, force: true }); }
if (bad) { console.log(`NOT ${values ? 'the same values' : 'a pure move'}: ${bad} differences.`); process.exitCode ||= 1; } else if (!process.exitCode) console.log(values ? 'The same code with the same values.' : 'A pure move.');

/** Each test by its name: passed, failed or left out, on both sides. A test file that the commit itself moved is read where it is. */
function results(a, b) {
  const sources = d => execFileSync('find', ['src', '-type', 'f', '(', '-name', '*.ts', '-o', '-name', '*.wgsl', '-o', '-name', '*.json', ')'], { cwd: d, encoding: 'utf8' }).split('\n').filter(Boolean);
  const same = f => existsSync(join(a, f)) && existsSync(join(b, f)) && readFileSync(join(a, f)).equals(readFileSync(join(b, f)));
  const [was, is] = [a, b].map((dir, i) => {
    const file = join(work, `tests-${i}.json`), changed = named.length ? [] : sources(dir).filter(f => !same(f));
    if (!named.length && !changed.length) return new Map();
    const what = named.length ? ['run', ...named] : ['related', '--run', ...changed];
    const r = spawnSync(process.execPath, [join(root, 'node_modules/vitest/vitest.mjs'), ...what, '--root', dir, '--reporter=json', `--outputFile=${file}`], { cwd: dir, encoding: 'utf8', maxBuffer: 2 ** 28 });
    if (!existsSync(file)) throw Error(`The tests did not run in ${dir}.\n${r.stdout}${r.stderr}`);
    return new Map(JSON.parse(readFileSync(file, 'utf8')).testResults.flatMap(f => f.assertionResults.length ? f.assertionResults.map(t => [`${relative(dir, f.name)}: ${t.fullName}`, t.status]) : [[relative(dir, f.name), f.status]]));
  });
  console.log(`${was.size} tests before, ${is.size} after; ${[...is.values()].filter(s => s === 'failed').length} fail after`);
  return [...new Set([...was.keys(), ...is.keys()])].filter(k => was.get(k) !== is.get(k)).map(k => `${k}: ${was.get(k) ?? 'not there'} before, ${is.get(k) ?? 'not there'} after`);
}

function compare(was, is, query) {
  // Pipelines first: each is known by its setting, its label and its entry points; then the texts that they read, pair by pair.
  const key = p => [p.setting, p.kind, p.label, ...['compute', 'vertex', 'fragment'].map(s => p[s]?.entry ?? '')].join(' | ');
  const lists = [was, is].map(r => { const m = new Map(); for (const p of r.pipelines) m.set(key(p), [...m.get(key(p)) ?? [], p]); return m; });
  const pairs = new Map(), told = new Set(), once = l => { if (!told.has(l)) { told.add(l); say(`${query}${query && ' '}${l}`); } };
  for (const [k, list] of lists[0]) {
    const now = lists[1].get(k) ?? [];
    if (now.length !== list.length) { once(`pipeline ${k}: ${list.length} before, ${now.length} after`); continue; }
    list.forEach((p, i) => {
      const rest = x => JSON.stringify({ ...x, ...Object.fromEntries(['compute', 'vertex', 'fragment'].map(s => [s, x[s] && { ...x[s], module: 0 }])) });
      if (rest(p) !== rest(now[i])) once(`pipeline ${k}: another layout, constants or states`);
      for (const s of ['compute', 'vertex', 'fragment']) if (p[s]) pairs.set(`${p[s].module} ${now[i][s]?.module}`, k);
    });
  }
  for (const k of lists[1].keys()) if (!lists[0].has(k)) once(`pipeline ${k}: new`);
  for (const [pair, k] of pairs) {
    const [x, y] = pair.split(' ');
    if (x === y) continue;
    for (const d of differences(was.modules[x].code, is.modules[y].code, read)) once(`text of ${was.modules[x].labels.filter(Boolean).join(', ') || k}: ${d}`);
  }
  console.log(`${query || 'as it is'}: ${pairs.size} texts under ${is.pipelines.length} pipelines compared; ${[...pairs.keys()].filter(p => p.split(' ')[0] !== p.split(' ')[1]).length} texts are not letter for letter the same; ${is.unreached.length} calls that no setting reaches`);
}
