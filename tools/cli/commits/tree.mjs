import { fileURLToPath } from 'node:url';
import { runCommand, revision, withRevision } from '../../measure/proof/revision.mjs';

const LONGEST_MS = 60 * 60 * 1000;

export function git(root, ...args) {
  const told = runCommand(root, 'git', ['--no-optional-locks', ...args], { maxBuffer: 1 << 28 });
  return told.status === 0 ? { ok: true, value: told.stdout.trim() } : { ok: false, error: { kind: 'git', reason: told.stderr?.trim() || String(told.error) } };
}

function fitted(root, tree, commit, tools) {
  const base = git(root, 'merge-base', commit, tools);
  if (!base.ok) return base;
  const change = git(root, 'diff', '--no-color', '--no-ext-diff', base.value, tools, '--', 'src', 'tools');
  if (!change.ok || !change.value) return change;
  const told = runCommand(tree, 'patch', ['-p1', '--forward', '--batch', '--silent'], { input: change.value + '\n' });
  return told.status === 0 ? { ok: true } : { ok: false, error: { kind: 'tools-do-not-fit', reason: `The tools of ${tools} do not fit ${commit.slice(0, 9)}: ${(told.stdout + told.stderr).trim().split('\n')[0]}` } };
}

export async function visited(root, ref, asked, tools) {
  const commit = revision(root, ref);
  if (!commit.ok) return commit;
  const read = await withRevision(root, commit.value, tree => {
    if (tools) { const fits = fitted(root, tree, commit.value, tools); if (!fits.ok) return fits; }
    const told = runCommand(tree, process.execPath, [fileURLToPath(new URL('./visit.mjs', import.meta.url))], { input: JSON.stringify(asked), timeout: LONGEST_MS, maxBuffer: 1 << 28 });
    const line = told.stdout?.trim().split('\n').at(-1);
    return line?.startsWith('{') ? { ok: true, value: JSON.parse(line) } : { ok: false, error: { kind: 'visit-failed', reason: (told.error?.message ?? told.stderr).trim().slice(-600) } };
  });
  return read.ok ? read.value.ok ? { ok: true, value: { commit: commit.value, ...read.value.value } } : read.value : read;
}
