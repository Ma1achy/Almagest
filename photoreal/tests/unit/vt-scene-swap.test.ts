import { expect, it } from 'vitest';
import { VtHost } from '../../src/photometric/volume/host';

// Scene builds overlap. One that was superseded can finish last, and must
// leave the buffers that every scene shares alone.
it('only the current scene writes the shared buffers, whatever order builds finish in', async () => {
  const log: string[] = [];
  const finish: Record<string, () => void> = {};
  const host = Object.assign(Object.create(VtHost.prototype), {
    scene: null, emptyKey: '', building: '', fills: 0,
    destroyScene: (s: { key: string }) => log.push(`destroy ${s.key}`),
    build: ({ key }: { key: string }) => new Promise(done => {
      finish[key] = () => done({ key, commit: () => log.push(`commit ${key}`) });
    }),
  }) as VtHost;
  const set = (key: string) => host.setScene({ key } as Parameters<VtHost['setScene']>[0]);
  set('old');
  set('new');
  finish.new!();
  await host.whenBuilt();
  finish.old!();
  await new Promise(r => setTimeout(r));
  expect(log).toEqual(['commit new', 'destroy old']);
  expect(host.sceneKey).toBe('new');
});
