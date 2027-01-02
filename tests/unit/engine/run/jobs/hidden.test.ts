import { expect, it, vi } from 'vitest';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { Memory } from '../../../../../src/engine/run/memory/usage';
import { hearPage } from '../../../../../src/engine/run/memory/port';

it('pauses the frame queue even without disk, frees unseen bytes and excludes hidden time', async () => {
  const memory = new Memory(1024, 60000, () => 0);
  const run = vi.fn(async () => new Uint8Array(50));
  const jobs = new Jobs({ size: 2, run, stop() {}, ahead: () => true }, undefined, undefined, memory);
  const { port1, port2 } = new MessageChannel();
  const source = { id: 'world', jobs: { tile: { estimateMs: 2 }, whole: { estimateMs: 200 } } };
  const signal = (state: 'hidden' | 'visible' | 'pressure') => new Promise<void>(done => {
    hearPage(port2, message => { jobs.control(message); done(); }, () => {});
    port1.postMessage({ state });
  });
  try {
    memory.put('a', new Uint8Array(99), { pinned: true });
    memory.put('b', new Uint8Array(100));
    jobs.stamp(0);
    jobs.measures.shown([{ row: jobs.measures.row('land', 'tile', {}), errorPx: 7 }]);
    expect(jobs.control).toBeTypeOf('function');
    await signal('hidden');
    expect(memory.bytes).toBe(101);
    const short = jobs.request(source, 'tile', 0, 'perhaps');
    const long = jobs.request(source, 'whole', 0, 'going');
    expect(run).not.toHaveBeenCalled();
    await signal('visible');
    await Promise.all([short, long]);
    jobs.stamp(300000);
    expect(jobs.status().ahead.latePxS).toBe(0);
    await signal('pressure');
    expect(memory.usage().limitBytes).toBe(512);
  } finally {
    port1.close();
    port2.close();
    jobs.stop();
  }
});
