import { expect, it, vi } from 'vitest';
import { guardPage } from '../../../../tools/cli/gpu-safe/guard.mjs';

vi.mock('node:child_process', () => ({ spawnSync: () => ({ stdout: 'fixture' }) }));
vi.mock('node:fs', async load => ({ ...await load(), existsSync: () => false, appendFileSync: vi.fn() }));

it('asks to end the job once before the first loss handler returns', async () => {
  const listeners = new Map(), end = vi.fn();
  const page = { on: (event, handle) => listeners.set(event, handle), exposeFunction: async () => {}, addInitScript: async () => {} };
  vi.stubEnv('GPU_STOP_FILE', 'fixture');
  vi.stubEnv('GPU_JOB_STOP', undefined);
  try {
    await guardPage(page, { lane: 'test', job: 'blank', build: 'none', probing: true, end });
    listeners.get('console')({ text: () => 'Graphics device lost (unknown): Caused GPU Hang Error' });
    expect(end).toHaveBeenCalledTimes(1);
    listeners.get('crash')();
    expect(end).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllEnvs(); }
});
