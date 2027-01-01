import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

// source: OURS, a source that nobody opened for two hours is an old one, and a build takes under a minute on the slowest machine seen
const KEPT_MS = 2 * 3_600_000, BUILD_MS = 300_000;
const MAKERS = ['package-lock.json', 'tools/cli/twin/bundle.mjs', 'tools/cli/twin/file-patterns.mjs', 'tools/cli/twin/kept-code.mjs'];
const ROOTS = ['src', 'data'];
const sums = new Map();
/** Of the files that a build read, those that the sum of the source does not hold; the packages stand in the lock file. */
export const outsideSum = files => files.map(file => relative('.', file)).filter(file => !/(^|\/)node_modules\//.test(file) && !ROOTS.some(root => file.startsWith(root + '/')));

function sumOf(file) {
  const { size, mtimeMs } = statSync(file), held = sums.get(file);
  if (held?.size === size && held.mtimeMs === mtimeMs) return held.sum;
  const sum = createHash('sha256').update(readFileSync(file)).digest('base64');
  sums.set(file, { size, mtimeMs, sum });
  return sum;
}
function sourceSum() {
  const all = createHash('sha256');
  const files = ROOTS.flatMap(root => readdirSync(root, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name)).sort();
  for (const file of [...files, ...MAKERS]) all.update(file + '\0' + sumOf(file) + '\n');
  return all.digest('hex');
}

/** A folder of this user alone, for what is read from it is run. */
function home(at = join(tmpdir(), 'almagest-twin-code')) {
  mkdirSync(at, { recursive: true, mode: 0o700 });
  const found = lstatSync(at);
  if (!found.isDirectory() || found.uid !== process.getuid?.() || found.mode & 0o077) throw Error('Another user can write in ' + at);
  return at;
}
const unless = (code, call) => { try { return call(); } catch (error) { if (error.code !== code) throw error; } };
const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };

function prune(at) {
  for (const name of readdirSync(at)) unless('ENOENT', () => { if (Date.now() - statSync(join(at, name)).mtimeMs > KEPT_MS) rmSync(join(at, name), { recursive: true, force: true }); });
}

/** What `make` gives for this source, made once for all processes: one makes it, the others wait for it, and a file has its name only when it is whole. What read a file outside the sum (`outside`) is not kept. */
export async function keptCode(asked, make, at = home()) {
  const folder = join(at, sourceSum()), stem = join(folder, createHash('sha256').update(JSON.stringify(asked)).digest('hex').slice(0, 24)), lock = stem + '.making';
  mkdirSync(folder, { recursive: true });
  const read = () => unless('ENOENT', () => { const map = readFileSync(stem + '.map', 'utf8'), code = readFileSync(stem + '.mjs'); utimesSync(folder, new Date(), new Date()); return { code, map }; });
  for (const until = Date.now() + BUILD_MS; ;) {
    const held = read();
    if (held) return held;
    if (unless('EEXIST', () => { writeFileSync(lock, String(process.pid), { flag: 'wx' }); return true; })) break;
    const owner = Number(unless('ENOENT', () => readFileSync(lock, 'utf8')));
    if (owner && !alive(owner)) rmSync(lock, { force: true });
    if (Date.now() > until) return make();
    await pause(100);
  }
  try {
    const held = read();
    if (held) return held;
    prune(at);
    const made = await make();
    if (made.outside?.length) return made;
    for (const [end, bytes] of [['.mjs', made.code], ['.map', made.map]]) { writeFileSync(stem + end + process.pid, bytes); renameSync(stem + end + process.pid, stem + end); }
    return made;
  } finally { rmSync(lock, { force: true }); }
}
