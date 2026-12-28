// No promise may fail unheard (eslint.config.mjs). A run of its own and a step in CI, not part of the build: a missing lint tool must not stop one. The places of the day the rule came are in promises.json; that list may only shrink:
//   npm run promises              fails for a place that is not on the list, and for one on the list that is mended
//   npm run promises -- --less    takes the mended ones off; it never adds
// A place is known by its own text and not by its file, so that moving code changes nothing.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** `list` and `found` are [{ text, file }]. New places, and lines of the list that no place answers to any more. */
export function against(list, found) {
  const left = [...list], fresh = [];
  for (const f of found) { const i = left.findIndex(l => l.text === f.text); if (i < 0) fresh.push(f); else left.splice(i, 1); }
  return { fresh, mended: left };
}

export async function places(root) {
  const { ESLint } = await import('eslint').catch(() => { throw Error('ESLint is not installed in this tree: npm install'); });
  const all = await new ESLint({ cwd: root }).lintFiles(['src/**/*.ts']);
  return all.flatMap(r => {
    if (!r.messages.length) return [];
    const lines = readFileSync(r.filePath, 'utf8').split('\n'), file = relative(root, r.filePath);
    // Warnings are about comments that switch rules off: they have no effect here.
    return r.messages.filter(m => m.severity === 2).map(m => {
      // A file that it could not read.
      if (!m.ruleId) throw Error(`${file}:${m.line}: ${m.message}`);
      const cut = lines.slice(m.line - 1, m.endLine ?? m.line);
      if (m.endColumn) cut[cut.length - 1] = cut.at(-1).slice(0, m.endColumn - 1);
      cut[0] = cut[0].slice(m.column - 1);
      return { file, line: m.line, text: cut.join(' ').replace(/\s+/g, ' ').trim() };
    });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..'), path = join(root, 'tools/checks/slop/promises.json'), less = process.argv.includes('--less');
  const list = JSON.parse(readFileSync(path, 'utf8')), found = await places(root), { fresh, mended } = against(list, found);
  if (less && mended.length) writeFileSync(path, `${JSON.stringify(list.filter(l => !mended.includes(l)), null, 1)}\n`);
  for (const f of fresh) console.error(`${f.file}:${f.line}: a promise whose failure nobody hears. Await it, or answer it with .catch: ${f.text.slice(0, 140)}`);
  if (!less) for (const m of mended) console.error(`Mended, take it off the list with npm run promises -- --less: ${m.file}: ${m.text.slice(0, 140)}`);
  console.log(`${found.length} places, ${list.length - (less ? mended.length : 0)} on the list, ${fresh.length} new`);
  if (fresh.length || mended.length && !less) process.exitCode = 1;
}
