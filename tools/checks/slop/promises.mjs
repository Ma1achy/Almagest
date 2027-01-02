// No promise may fail unheard (eslint.config.mjs). A run of its own and a step in CI, not part of the build: a missing lint tool must not stop one. The places of the day the rule came are in promises.json; that list may only shrink:
//   npm run promises              fails for a place that is not on the list, and for one on the list that is mended
//   npm run promises -- --less    takes the mended ones off; it never adds
// A place is known by its own text and not by its file, so that moving code changes nothing.
import { fork } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, totalmem } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** `list` and `found` are [{ text, file }]. New places, and lines of the list that no place answers to any more. */
export function against(list, found) {
  const left = [...list], fresh = [];
  for (const f of found) { const i = left.findIndex(l => l.text === f.text); if (i < 0) fresh.push(f); else left.splice(i, 1); }
  return { fresh, mended: left };
}

// source: measured on 23 MB in 4298 files, 2.3 GB of heap for a part of 2.5 MB after 1.8 GB for the program itself.
const PART_BYTES = 4e6;
const HEAP_MB = 4096;

export function filesOf(root) {
  const inSrc = readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true });
  return inSrc.filter(d => d.isFile() && d.name.endsWith('.ts')).map(d => relative(root, join(d.parentPath, d.name)).split(sep).join('/')).sort();
}

/** Neighbouring files stand in one part, so that a part opens few types it does not check. */
export function partsOf(files, bytesOf, most = PART_BYTES) {
  const parts = [];
  let bytes = Infinity;
  for (const file of files) {
    const own = bytesOf(file);
    if (bytes + own > most) { parts.push([]); bytes = 0; }
    parts.at(-1).push(file);
    bytes += own;
  }
  return parts;
}

/** What the parts found together. A file that no part read is an error, never a silent pass. */
export function joined(files, answers) {
  const read = new Map();
  for (const { files: own } of answers) for (const file of own) read.set(file, (read.get(file) ?? 0) + 1);
  const missed = files.filter(file => read.get(file) !== 1);
  if (missed.length) throw Error(`${missed.length} files were not read once by the lint tool, ${missed[0]} among them. Read each file of src in one part.`);
  return answers.flatMap(answer => answer.found);
}

async function lint(root, files) {
  const { ESLint } = await import('eslint').catch(() => { throw Error('ESLint is not installed in this tree: npm install'); });
  const eslint = new ESLint({ cwd: root }), found = [], done = [];
  for (const path of files) for (const r of await eslint.lintFiles([path])) {
    const file = relative(root, r.filePath).split(sep).join('/');
    done.push(file);
    if (!r.messages.length) continue;
    const lines = readFileSync(r.filePath, 'utf8').split('\n');
    // Warnings are about comments that switch rules off: they have no effect here.
    for (const m of r.messages.filter(m => m.severity === 2)) {
      // A file that it could not read.
      if (!m.ruleId) throw Error(`${file}:${m.line}: ${m.message}`);
      const cut = lines.slice(m.line - 1, m.endLine ?? m.line);
      if (m.endColumn) cut[cut.length - 1] = cut.at(-1).slice(0, m.endColumn - 1);
      cut[0] = cut[0].slice(m.column - 1);
      found.push({ file, line: m.line, text: cut.join(' ').replace(/\s+/g, ' ').trim() });
    }
  }
  return { files: done, found };
}

function inOwnProcess(root, files) {
  return new Promise((done, stop) => {
    const child = fork(fileURLToPath(import.meta.url), ['--part'], { cwd: root, execArgv: [`--max-old-space-size=${HEAP_MB}`] });
    let answer;
    child.on('message', message => { answer = message; });
    child.on('error', stop);
    child.on('exit', code => { if (answer && code === 0) done(answer); else stop(Error(`The part from ${files[0]} to ${files.at(-1)} ended with ${code ?? 'a signal'}. Make PART_BYTES smaller if it ran out of memory.`)); });
    child.send({ root, files });
  });
}

export async function places(root) {
  const files = filesOf(root), parts = partsOf(files, file => statSync(join(root, file)).size), answers = [];
  // Each part keeps the types of what it reads. Its process gives them back.
  const hands = Math.max(1, Math.min(parts.length, availableParallelism() - 1, Math.floor(totalmem() / (HEAP_MB * 1.25 * 2 ** 20))));
  let next = 0;
  await Promise.all(Array.from({ length: hands }, async () => {
    while (next < parts.length) { const i = next++; answers[i] = await inOwnProcess(root, parts[i]); }
  }));
  return joined(files, answers);
}

const started = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (started && process.argv.includes('--part')) {
  process.once('message', async ({ root, files }) => { const answer = await lint(root, files); process.send(answer, () => process.disconnect()); });
} else if (started) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..'), path = join(root, 'tools/checks/slop/promises.json'), less = process.argv.includes('--less');
  const list = JSON.parse(readFileSync(path, 'utf8')), found = await places(root), { fresh, mended } = against(list, found);
  if (less && mended.length) writeFileSync(path, `${JSON.stringify(list.filter(l => !mended.includes(l)), null, 1)}\n`);
  for (const f of fresh) console.error(`${f.file}:${f.line}: a promise whose failure nobody hears. Await it, or answer it with .catch: ${f.text.slice(0, 140)}`);
  if (!less) for (const m of mended) console.error(`Mended, take it off the list with npm run promises -- --less: ${m.file}: ${m.text.slice(0, 140)}`);
  console.log(`${found.length} places, ${list.length - (less ? mended.length : 0)} on the list, ${fresh.length} new`);
  if (fresh.length || mended.length && !less) process.exitCode = 1;
}
