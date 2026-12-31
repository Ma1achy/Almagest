// The built page of this tree as it stands: made once for what its commit and the changes over it hold of the page, beside the tree and not in it, and used by every visit of the same state.
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { preview } from 'vite';
import { freePort } from '../browser/free-port.mjs';

const INPUTS = ['index.html', 'package.json', 'vite.config.ts', 'tsconfig.json', 'public', 'src', 'tools/build/page'];
// source: OURS, the state at work and the one it is compared with
const KEPT = 2;
const POLL_MS = 1000;

export const buildsFolder = (root = process.cwd()) => process.env.ALMAGEST_BUILDS ?? join(dirname(resolve(root)), '.almagest-builds');

export function treeState(root = process.cwd()) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  const hash = createHash('sha256').update(git('ls-tree', 'HEAD', '--', ...INPUTS)).update(git('diff', 'HEAD', '--binary', '--', ...INPUTS));
  for (const file of git('ls-files', '-z', '--others', '--exclude-standard', '--', ...INPUTS).split('\0').filter(Boolean).sort()) hash.update('\0' + file + '\0').update(readFileSync(join(root, file)));
  return hash.digest('hex').slice(0, 16);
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
  // The one who claims writes its number a moment after the folder.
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

/** A server of the built page, closed as the one of the development page is. */
export async function serveBuilt() {
  const page = await builtPage();
  try {
    const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: page.folder }, preview: { host: '127.0.0.1', port: await freePort(), strictPort: true } });
    return { resolvedUrls: server.resolvedUrls, async close() { try { await server.close(); } finally { page.release(); } } };
  } catch (error) { page.release(); throw error; }
}

export const wantsBuilt = page => /^built(\?.*)?$/.test(page ?? process.env.ALMAGEST_PAGE ?? '');
