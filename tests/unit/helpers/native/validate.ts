import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const NAGA = process.env.NAGA ?? join(homedir(), '.cargo/bin/naga');

export function validateWgsl(name: string, code: string) {
  const dir = mkdtempSync(join(tmpdir(), 'almagest-wgsl-'));
  const file = join(dir, name + '.wgsl');
  try {
    writeFileSync(file, code);
    execFileSync(NAGA, [file], { stdio: 'pipe' });
  } catch (cause) {
    const detail = cause instanceof Error && 'stderr' in cause ? String((cause as { stderr?: Buffer }).stderr) : String(cause);
    throw new Error(`naga rejected ${name}:\n${detail}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
