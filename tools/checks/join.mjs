import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ruleName } from './lists.mjs';
import { privateCommits, PRIVATE_SAYS } from './code/private.mjs';
import { slopAgainst } from './slop/index.mjs';

const USAGE = `node tools/checks/join.mjs BASE --own PATH [--own PATH] [--no-test REASON] [--wider RULE] [--types COMMAND] [--quick]
May this branch join BASE? Run it in the branch, with everything committed and BASE merged in.
  --own      a file or folder this job may change; tests/ and the lists in tools/ need no naming
  --no-test  why no test can tell of this change
  --wider    a rule that this branch itself makes catch more
  --types    the command that checks types, else ALMAGEST_TYPES, else npx tsc --noEmit
  --quick    leaves out types and tests, and then never says yes`;

const LISTS = ['tools/checks/slop/slop.json', 'tools/checks/rules.json', 'tools/checks/slop/promises.json', 'tools/checks/dead/dead.json'];
const TEST = /^tests\/unit\/.*\.test\.(?:ts|mjs)$/;

export const outside = (files, own) => files.filter(file => !file.startsWith('tests/') && !LISTS.includes(file) && !own.some(path => file === path || file.startsWith(`${path.replace(/\/$/, '')}/`)));

export function readResults(report) {
  const file = report?.testResults?.[0];
  if (!file) return { ran: false, tests: new Map() };
  const tests = new Map(file.assertionResults.map(t => [t.fullName, t.status]));
  return { ran: tests.size > 0, broken: file.status === 'failed' && ![...tests.values()].includes('failed'), tests };
}

export function redThenGreen(base, branch) {
  const names = [...branch.tests.keys()], failing = names.filter(n => branch.tests.get(n) === 'failed');
  if (!branch.ran || branch.broken) return { ok: false, why: 'does not run on the branch' };
  if (failing.length) return { ok: false, why: `red on the branch: ${failing.join('; ')}` };
  const green = names.filter(n => branch.tests.get(n) === 'passed');
  if (!green.length) return { ok: false, why: 'runs no test on the branch' };
  if (!base.ran || base.broken) return { ok: true, red: green.length, always: [] };
  const red = green.filter(n => base.tests.get(n) !== 'passed');
  const always = green.filter(n => base.tests.get(n) === 'passed');
  return red.length ? { ok: true, red: red.length, always } : { ok: false, idle: true, why: 'is green without the change too, so it does not hold it' };
}

export function addedBreaches(before, after, known) {
  const left = Map.groupBy(before, ruleName), out = [];
  for (const [name, entries] of Map.groupBy(after, ruleName)) {
    const more = entries.length - (left.get(name)?.length ?? 0);
    if (more > 0 && known.has(entries[0].rule)) out.push(...entries.slice(0, more));
  }
  return out;
}

function run(command, args, cwd, env = {}) {
  return spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...env } });
}

function testReport(cwd, file, out) {
  rmSync(out, { force: true });
  run('nice', ['-n', '10', 'npx', 'vitest', 'run', '--maxWorkers=1', '--configLoader', 'runner', '--no-cache', '--reporter=json', `--outputFile=${out}`, file], cwd);
  return readResults(existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null);
}

function treeOfBase(root, base) {
  const made = mkdtempSync(join(realpathSync(tmpdir()), 'join-base-'));
  const packed = spawnSync('git', ['archive', '--format=tar', base], { cwd: root, maxBuffer: 1 << 30 });
  const unpacked = packed.status === 0 && spawnSync('tar', ['-xf', '-', '-C', made], { input: packed.stdout, maxBuffer: 1 << 30 });
  if (!unpacked || unpacked.status !== 0) { rmSync(made, { recursive: true, force: true }); throw Error(`could not lay out ${base}: ${packed.stderr}`); }
  symlinkSync(realpathSync(join(root, 'node_modules')), join(made, 'node_modules'));
  return made;
}

function options(args) {
  const out = { base: '', own: [], wider: [], noTest: '', types: process.env.ALMAGEST_TYPES ?? '', quick: false };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--own') out.own.push(args[++i] ?? '');
    else if (args[i] === '--wider') out.wider.push(args[++i] ?? '');
    else if (args[i] === '--no-test') out.noTest = args[++i] ?? '';
    else if (args[i] === '--types') out.types = args[++i] ?? '';
    else if (args[i] === '--quick') out.quick = true;
    else if (!args[i].startsWith('--') && !out.base) out.base = args[i];
    else return null;
  }
  return out.base && out.own.every(Boolean) ? out : null;
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), asked = options(process.argv.slice(2));
  if (!asked) { console.error(USAGE); process.exitCode = 2; return; }
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
  const notes = [];
  let no = 0;
  const say = (ok, what, lines = []) => { if (!ok) no++; console.log(`${ok ? 'yes' : 'NO '}  ${what}`); for (const line of lines) console.log(`       ${line}`); };

  const base = git('rev-parse', `${asked.base}^{commit}`), loose = git('status', '--porcelain', '--untracked-files=no');
  say(!loose, 'everything is committed', loose ? loose.split('\n') : []);
  const current = run('git', ['merge-base', '--is-ancestor', base, 'HEAD'], root).status === 0;
  say(current, `${asked.base} is merged in`, current ? [] : [`git merge ${asked.base}, then node tools/checks/lists.mjs settle for the lists`]);
  if (no) { process.exitCode = 1; return; }

  const changed = git('diff', '--name-only', '--no-renames', base, 'HEAD').split('\n').filter(Boolean);
  const strange = outside(changed, asked.own);
  if (asked.own.length) say(!strange.length, `changes only its own files (${changed.length})`, strange.slice(0, 20));
  else say(false, 'its own files are named', ['Say with --own what the job may change. It changes:', ...new Set(strange.map(f => f.split('/').slice(0, 3).join('/')))]);

  const secret = privateCommits(root, `${base}..HEAD`);
  say(!secret.length, 'no private path, address or key in its commits', secret.slice(0, 10).map(p => `${p.commit.slice(0, 9)}: ${p.what}. ${PRIVATE_SAYS[p.rule]}`));

  const there = treeOfBase(root, base);
  try {
    const list = (tree, name) => JSON.parse(readFileSync(join(tree, name), 'utf8'));
    const known = new Set(Object.keys((await import(pathToFileURL(join(there, 'tools/checks/rules.mjs')))).SAYS).filter(rule => !asked.wider.includes(rule)));
    if (asked.wider.length) notes.push(`${asked.wider.join(', ')}: wider than before, so new places of it are allowed`);
    const breaches = addedBreaches(list(there, 'tools/checks/rules.json'), list(root, 'tools/checks/rules.json'), known);
    const rules = run(process.execPath, ['tools/checks/rules.mjs'], root);
    say(rules.status === 0, 'keeps the rules', rules.status === 0 ? [] : rules.stderr.trim().split('\n').slice(0, 20));
    say(!breaches.length, 'puts no new breach on the list', breaches.slice(0, 20).map(b => `${b.rule}: ${b.key}. Mend it; the list only shrinks`));
    const before = list(there, 'tools/checks/slop/slop.json'), counted = new Set(Object.values(before).flatMap(Object.keys));
    const worse = slopAgainst(before, list(root, 'tools/checks/slop/slop.json')).worse.filter(w => counted.has(w.rule));
    say(!worse.length, 'raises no count', worse.slice(0, 20).map(w => `${w.key}: ${w.rule} ${w.may} -> ${w.has}`));

    const unread = tree => JSON.parse(run(process.execPath, ['tools/checks/dead/index.mjs', '--json'], tree).stdout), [was, now] = [there, root].map(unread);
    const seen = new Set(was.fresh.map(row => row.id)), left = now.fresh.filter(row => !seen.has(row.id)), items = tree => new Set(list(tree, 'tools/checks/dead/dead.json').flatMap(g => g.items));
    say(!left.length && !now.errors.length, 'leaves no unread code', [...left.map(row => `${row.file}:${row.line} ${row.id}. Connect it, take it out, or list it in tools/checks/dead/dead.json with its next use`), ...now.errors].slice(0, 20));
    if (now.fresh.length > left.length) notes.push(`${now.fresh.length - left.length} unread things came with ${asked.base}`);
    if (now.mended.length) notes.push(`${now.mended.length} entries of tools/checks/dead/dead.json are mended: npm run dead -- --less`);
    const old = items(there), waits = [...items(root)].filter(item => !old.has(item));
    if (waits.length) notes.push(`${waits.length} designs newly listed as waiting. Read their reasons in tools/checks/dead/dead.json: ${waits.slice(0, 5).join(', ')}`);
    if (changed.some(f => f.endsWith('.wgsl'))) {
      const shaders = run(process.execPath, ['tools/checks/wgsl/validate.mjs'], root);
      say(shaders.status === 0, 'its shaders are valid', shaders.status === 0 ? [] : `${shaders.stdout}${shaders.stderr}`.trim().split('\n').filter(l => !l.startsWith('OK')).slice(0, 20));
      const chrome = run(process.execPath, ['tools/checks/wgsl/chrome.mjs'], root);
      say(chrome.status === 0, "Chrome's compiler takes every shader", chrome.status === 0 ? [] : `${chrome.stdout}${chrome.stderr}`.trim().split('\n').slice(0, 20));
      const laid = run(process.execPath, ['tools/checks/wgsl/laid-out.mjs'], root);
      say(laid.status === 0, 'no program is larger once its calls are laid out', laid.status === 0 ? [] : `${laid.stdout}${laid.stderr}`.trim().split('\n').slice(0, 20));
    }

    if (asked.quick) say(false, 'types and tests were looked at', ['Run again without --quick']);
    else {
      const types = asked.types ? run('sh', ['-c', asked.types], root) : run('npx', ['tsc', '--noEmit', '-p', '.'], root);
      say(types.status === 0, 'types hold', types.status === 0 ? [] : `${types.stdout}${types.stderr}`.trim().split('\n').slice(0, 20));

      const tests = changed.filter(f => TEST.test(f) && existsSync(join(root, f)));
      const code = changed.filter(f => /\.(?:ts|mjs|wgsl|rs)$/.test(f) && !f.startsWith('tests/'));
      if (code.length && !tests.length) say(!!asked.noTest, 'a test tells of the change', asked.noTest ? [`by its word: ${asked.noTest}`] : ['Write one that fails without the change, or say why none can: --no-test "..."']);
      const written = new Set(tests.filter(file => !existsSync(join(there, file))));
      let holds = 0;
      for (const file of changed) if (file.startsWith('tests/') && existsSync(join(root, file))) { mkdirSync(dirname(join(there, file)), { recursive: true }); copyFileSync(join(root, file), join(there, file)); }
      for (const file of tests) {
        const report = join(there, 'join-report.json'), verdict = redThenGreen(testReport(there, file, report), testReport(root, file, report));
        if (verdict.ok) holds++;
        if (verdict.idle && !written.has(file)) { notes.push(`${file} was changed and is green on both sides. Read what was changed in it`); continue; }
        say(verdict.ok, verdict.ok ? `${file}: ${verdict.red} red without the change, green with it` : `${file} ${verdict.why}`);
      }
      if (code.length && tests.length && !holds) say(!!asked.noTest, 'a test tells of the change', [asked.noTest ? `by its word: ${asked.noTest}` : 'No test here is red without it']);
    }
  } finally { rmSync(there, { recursive: true, force: true }); }

  for (const note of notes) console.log(`look ${note}`);
  console.log(no ? `Does not join yet: ${no} to mend` : `May join: ${git('rev-parse', '--short', 'HEAD')}`);
  process.exitCode = no ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
