import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { Hosts, type Host } from '../../../../../src/engine/render/frame/hosts';

it('keeps of each laying whether the things were in it, also when they were not ready or the laying broke off', () => {
  const hosts = new Hosts<object>(), step = { target: { markWritten() {} } } as never;
  let ready = true, breaks = false, laid = 0;
  const host = { name: 'solid', needs: [], bytes: 0, chipMs: null, prepare: () => ready, draw: () => true, destroy() {}, state: () => ({ laid: [], coming: [], refused: [], shaders: {}, counts: {} }),
    encodeSurfaceHits: () => { laid++; return breaks ? failed({ kind: 'outside-law', law: 'solid hits', says: 'too wide' }) : succeeded(undefined); },
    laying: (there: boolean) => there ? { laid: true, says: '4 draws' } : { laid: false, says: 'no row' } } as unknown as Host<object>;
  hosts.add(host);
  for (const [there, broke] of [[true, false], [false, false], [true, true]] as const) { ready = there; breaks = broke; hosts.prepare({}); hosts.encodeSurfaceHits({}, step); }
  expect(laid).toBe(2);
  expect(hosts.states().solid!.layings).toMatchObject([{ ready: true, note: { laid: true } }, { ready: false, note: { laid: false, says: 'no row' } }, { note: { laid: false, says: expect.stringContaining('too wide') } }]);
});

it.each([['surface', 'water'], ['water', 'surface']] as const)('keeps the water in the hits when the newest scene has none ready, laid %s before %s', (...order) => {
  const hosts = new Hosts<object>(), hits = { solid: false, tag: 0 }, step = { target: { markWritten() {} } } as never;
  let ready = true;
  for (const name of order) hosts.add({ name, needs: [], bytes: 0, chipMs: null, prepare: () => name === 'surface' || ready, draw: () => true, destroy() {}, ...name === 'water' && { hitsStand: true },
    encodeSurfaceHits(_: object, { target }: { target: { markWritten(): void } }, preserve: boolean) {
      if (!preserve) Object.assign(hits, { solid: false, tag: 0 });
      Object.assign(hits, name === 'water' ? { tag: -188 } : { solid: true });
      target.markWritten();
      return succeeded(undefined);
    } } as unknown as Host<object>);
  for (const there of [true, false, true, false]) {
    ready = there;
    hosts.prepare({});
    hosts.encodeSurfaceHits({}, step);
    expect(hits).toEqual({ solid: true, tag: -188 });
  }
});
