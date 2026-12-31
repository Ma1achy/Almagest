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
