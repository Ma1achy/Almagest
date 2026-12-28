import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('records the hand-drawn mark pipelines when comparing moves', () => {
  const folder = mkdtempSync(join(tmpdir(), 'pipelines-'));
  try {
    const out = join(folder, 'record.json');
    const recorded = spawnSync(process.execPath, ['tools/checks/bindings/record.mjs', '.', out], { encoding: 'utf8' });
    expect(recorded.status, recorded.stdout + recorded.stderr).toBe(0);
    expect(JSON.parse(readFileSync(out, 'utf8')).pipelines).toContainEqual(
      expect.objectContaining({ setting: 'drawn by hand', label: 'drawn wanted' }),
    );
  } finally {
    rmSync(folder, { recursive: true });
  }
});
