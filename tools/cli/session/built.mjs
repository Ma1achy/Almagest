import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pageUrl } from '../../../src/ui/agent/verbs.dev.mjs';
import { serveStatic } from '../browser/static-server.mjs';

const INPUTS = ['index.html', 'package.json', 'vite.config.ts', 'tsconfig.json', 'public', 'src', 'tools/build/page'];
// source: OURS, the state at work and the one it is compared with
const KEPT = 2;
const POLL_MS = 1000;

export const BUILD_RECORD_FILE = 'build-source.json';
export const ENV_BUILT = 'ALMAGEST_BUILT';
export const ENV_BUILT_COMMIT = 'ALMAGEST_BUILT_COMMIT';

export const buildsFolder = (root = process.cwd()) => process.env.ALMAGEST_BUILDS ?? join(dirname(resolve(root)), '.almagest-builds');

export function treeState(root = process.cwd()) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  const hash = createHash('sha256').update(git('ls-tree', 'HEAD', '--', ...INPUTS)).update(git('diff', 'HEAD', '--binary', '--', ...INPUTS));
  for (const file of git('ls-files', '-z', '--others', '--exclude-standard', '--', ...INPUTS).split('\0').filter(Boolean).sort()) hash.update('\0' + file + '\0').update(readFileSync(join(root, file)));
  return hash.digest('hex').slice(0, 16);
}

export function headCommit(root = process.cwd()) {
  try {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^[0-9a-f]{7,40}$/i.test(commit)
      ? { ok: true, value: commit }
      : { ok: false, error: { kind: 'unknown-expected-commit', message: `Could not read a valid commit from ${root}.` } };
  } catch {
    return { ok: false, error: { kind: 'unknown-expected-commit', message: `Could not read the current commit of ${root}. Run inside a git checkout or set ${ENV_BUILT_COMMIT}.` } };
  }
}

export function readBuildRecord(dir) {
  const folder = resolve(dir);
  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    return { ok: false, error: { kind: 'missing-dir', message: `The built page folder ${folder} does not exist.` } };
  }
  const indexPath = join(folder, 'index.html');
  if (!existsSync(indexPath) || !statSync(indexPath).isFile()) {
    return { ok: false, error: { kind: 'missing-index', message: `The built page folder ${folder} has no index.html.` } };
  }
  const recordPath = join(folder, BUILD_RECORD_FILE);
  if (!existsSync(recordPath) || !statSync(recordPath).isFile()) {
    return { ok: false, error: { kind: 'missing-build-record', message: `The built page in ${folder} has no build record (${BUILD_RECORD_FILE}), so its commit cannot be checked.` } };
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(recordPath, 'utf8'));
  } catch {
    return { ok: false, error: { kind: 'invalid-build-record', message: `The build record in ${folder} (${BUILD_RECORD_FILE}) is not valid JSON.` } };
  }
  if (!parsed || typeof parsed !== 'object' || typeof parsed.commit !== 'string' || !/^[0-9a-f]{7,40}$/i.test(parsed.commit)) {
    return { ok: false, error: { kind: 'invalid-build-record', message: `The build record in ${folder} (${BUILD_RECORD_FILE}) does not name a valid commit.` } };
  }
  return {
    ok: true,
    value: {
      dir: folder,
      mode: parsed.mode === 'build' ? 'build' : 'unknown',
      commit: parsed.commit.toLowerCase(),
      dirty: typeof parsed.dirty === 'boolean' ? parsed.dirty : null,
    },
  };
}

export function verifyBuiltFolder(dir, { commit, root = process.cwd(), env = process.env, readHead = headCommit } = {}) {
  const record = readBuildRecord(dir);
  if (!record.ok) return record;
  const askedRaw = commit ?? env[ENV_BUILT_COMMIT];
  let expected;
  if (askedRaw !== undefined) {
    const trimmed = String(askedRaw).trim().toLowerCase();
    if (!/^[0-9a-f]{7,40}$/i.test(trimmed)) {
      return { ok: false, error: { kind: 'invalid-expected-commit', message: `The asked commit "${askedRaw}" is not a valid commit hash.` } };
    }
    expected = trimmed;
  } else {
    const head = readHead(root);
    if (!head.ok) return head;
    expected = head.value.toLowerCase();
  }
  if (record.value.commit !== expected) {
    return {
      ok: false,
      error: {
        kind: 'commit-mismatch',
        actual: record.value.commit,
        expected,
        message: `The built page in ${record.value.dir} is for commit ${record.value.commit.slice(0, 12)}, not ${expected.slice(0, 12)}.`,
      },
    };
  }
  return record;
}

export function choosePageSource(flags = {}, env = process.env, { screen = false } = {}) {
  const builtFlag = typeof flags.built === 'string' && flags.built.trim() ? flags.built.trim() : undefined;
  const pageFlag = flags.page;
  const isBareOrBuilt = typeof pageFlag === 'string' && /^(bare(\?.*)?|built(\?.*)?)$/.test(pageFlag);
  if (builtFlag) {
    if (typeof pageFlag === 'string' && !isBareOrBuilt) {
      throw Object.assign(Error('Use --built alone or with --page bare, not with another page URL'), { status: 2, kind: 'conflicting-page-source' });
    }
    return { mode: 'built-dir', dir: resolve(builtFlag) };
  }
  if (pageFlag === 'local') return { mode: 'vite' };
  if (typeof pageFlag === 'string' && !isBareOrBuilt) return { mode: 'remote', target: pageUrl(pageFlag) };
  const envBuilt = typeof env[ENV_BUILT] === 'string' && env[ENV_BUILT].trim() ? env[ENV_BUILT].trim() : undefined;
  if (envBuilt) return { mode: 'built-dir', dir: resolve(envBuilt) };
  const builtPageWord = typeof pageFlag === 'string' && /^built(\?.*)?$/.test(pageFlag) ? pageFlag : undefined;
  if (screen || wantsBuilt(builtPageWord, env)) return { mode: 'built-local' };
  return { mode: 'vite' };
}

export function pageSays({ mode, target }, server) {
  if (mode === 'remote') return 'Opened the published page ' + target;
  if (mode === 'vite') return "Opened the developers' page, every file by itself: no ms with code in it is a visitor's. Set ALMAGEST_PAGE=built for the built one";
  return 'Opened the built page' + (server.build ? ', commit ' + server.build.commit.slice(0, 12) + (server.build.dirty ? ' and changes' : '') : '');
}

export async function serveBuiltFolder(dir, { headers = {}, commit, root = process.cwd(), env = process.env, readHead = headCommit } = {}) {
  const verified = verifyBuiltFolder(dir, { commit, root, env, readHead });
  if (!verified.ok) {
    throw Object.assign(Error(verified.error.message), { status: 2, kind: verified.error.kind });
  }
  const server = await serveStatic(verified.value.dir, { headers });
  return { ...server, build: verified.value, built: true };
}

export function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}
const users = folder => existsSync(folder) ? readdirSync(folder).map(name => parseInt(name, 10)).filter(alive) : [];
const usersOf = (builds, state) => join(builds, state + '.used');

export function removeOld(builds, now) {
  const states = readdirSync(builds).filter(name => /^[0-9a-f]{16}$/.test(name)).map(state => ({ state, usedMs: statSync(join(builds, state)).mtimeMs })).sort((a, b) => b.usedMs - a.usedMs);
  const gone = states.filter(({ state }, i) => i >= KEPT && state !== now && !users(usersOf(builds, state)).length);
  for (const { state } of gone) for (const name of [state, state + '.used']) rmSync(join(builds, name), { recursive: true, force: true });
  return gone.map(({ state }) => state);
}

const make = (root, out) => new Promise((done, fail) => {
  const said = [], child = spawn(process.execPath, ['--max-old-space-size=8192', join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', text => said.push(String(text)));
  child.once('error', fail);
  child.once('exit', code => code ? fail(Error('The page was not built: ' + said.join('').slice(-1500))) : done());
});

function claim(folder) {
  try { mkdirSync(folder); } catch (error) { if (error.code === 'EEXIST') return false; throw error; }
  writeFileSync(join(folder, 'pid'), String(process.pid));
  return true;
}
function abandoned(folder) {
  const file = join(folder, 'pid');
  if (!existsSync(file)) return existsSync(folder) && Date.now() - statSync(folder).mtimeMs > 60_000;
  return !alive(Number(readFileSync(file, 'utf8')));
}

let opened = 0;
export async function builtPage({ root = process.cwd(), builds = buildsFolder(root), build = make, log = text => console.error(text) } = {}) {
  const state = treeState(root), folder = join(builds, state), making = folder + '.making', used = usersOf(builds, state), mine = join(used, `${process.pid}-${++opened}`);
  mkdirSync(used, { recursive: true });
  writeFileSync(mine, '');
  const release = () => rmSync(mine, { force: true });
  process.once('exit', release);
  try {
    while (!existsSync(folder)) {
      if (claim(making)) {
        try {
          const began = performance.now(), part = folder + '.part';
          log(`Building the page of this state, ${state}`);
          await build(root, part);
          renameSync(part, folder);
          log(`Built in ${Math.round((performance.now() - began) / 1000)} s, ${Math.round(sizeOf(folder) / 1e6)} MB in ${folder}`);
        } finally { rmSync(making, { recursive: true, force: true }); }
      } else if (abandoned(making)) rmSync(making, { recursive: true, force: true });
      else await new Promise(done => setTimeout(done, POLL_MS));
    }
    const now = new Date();
    utimesSync(folder, now, now);
    removeOld(builds, state);
  } catch (error) { release(); throw error; }
  return { folder, state, release() { process.off('exit', release); release(); } };
}

const sizeOf = folder => readdirSync(folder, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).reduce((sum, entry) => sum + statSync(join(entry.parentPath, entry.name)).size, 0);

export async function serveBuilt({ headers = {} } = {}) {
  const page = await builtPage();
  try {
    const server = await serveStatic(page.folder, { headers }), record = readBuildRecord(page.folder);
    return {
      resolvedUrls: server.resolvedUrls,
      url: server.url,
      built: true,
      ...record.ok && { build: record.value },
      async close() {
        try { await server.close(); } finally { page.release(); }
      },
    };
  } catch (error) { page.release(); throw error; }
}

export const wantsBuilt = (page, env = process.env) => /^built(\?.*)?$/.test(page ?? env.ALMAGEST_PAGE ?? '');
