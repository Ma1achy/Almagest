import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

export function runCommand(root, command, args, options = {}) {
  return spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 ** 2, ...options });
}

export function revision(root, ref) {
  const told = runCommand(root, 'git', ['--no-optional-locks', 'rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]);
  if (told.status !== 0) return { ok: false, error: { kind: 'unknown-ref', ref,
    reason: told.error?.message ?? told.stderr.trim(), next: 'node tools/cli/inspect/join-check.mjs --base main' } };
  return { ok: true, value: told.stdout.trim() };
}

export async function withRevision(root, commit, work) {
  const directory = mkdtempSync(join(root, '.join-review-'));
  try {
    const tar = join(directory, 'tree.tar'), fd = openSync(tar, 'wx');
    let pack;
    try {
      pack = runCommand(root, 'git', ['--no-optional-locks', 'archive', '--format=tar', commit], { stdio: ['ignore', fd, 'pipe'] });
    } finally { closeSync(fd); }
    if (pack.status !== 0) return { ok: false, error: { kind: 'cannot-archive', commit, reason: pack.error?.message ?? pack.stderr.trim() } };
    const unpacked = runCommand(directory, 'tar', ['-xf', tar]);
    if (unpacked.status !== 0) return { ok: false, error: { kind: 'cannot-read-archive', commit, reason: unpacked.error?.message ?? unpacked.stderr.trim() } };
    rmSync(tar);
    symlinkSync(join(root, 'node_modules'), join(directory, 'node_modules'), 'dir');
    return { ok: true, value: await work(directory) };
  } catch (error) {
    return { ok: false, error: { kind: 'cannot-check-revision', commit, reason: String(error) } };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
