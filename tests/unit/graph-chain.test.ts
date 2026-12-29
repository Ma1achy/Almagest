// The camera's node graph as data to edit (engine/camera/graph/chain.ts).
import { expect, it } from 'vitest';
import { OPTIONAL, add, addable, chainOf, connect, faults, lower, move, remove, route, type Chain, type OptionalId } from '../../src/engine/camera/graph/chain';
import { compile, graph, library } from '../../src/engine/camera/graph/observe';
import { RendererSession, defaultSessionState } from '../../src/session/renderer-session';
import { decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../../src/engine/export';

const session = (): RendererSession => Object.assign(Object.create(RendererSession.prototype), defaultSessionState(640, 480, 'spiral'));
const ids = (c: Chain) => c.links.map(l => l.id);

for (const device of library) it('reads and writes the chain of ' + device.name, () => {
  const s = session();
  compile(graph(device)).install(s);
  const c = chainOf(s.obs), before = JSON.stringify(s.obs);
  expect(faults(c)).toEqual([]);
  expect(route(c)).toEqual(ids(c));
  lower(c)(s.obs);
  expect(JSON.stringify(s.obs)).toBe(before);   // writing what was read changes nothing
  // Every stage that can be added can be taken out again, and the state goes round.
  for (const { id } of addable(c)) {
    const more = add(c, id);
    if (more.faults.length) { expect((id === 'Numbers' || id === 'Senses') && ids(c).includes('DarkMatter')).toBe(true); continue; }
    const o = structuredClone(s.obs);
    lower(more.chain)(o);
    expect(ids(chainOf(o))).toEqual(ids(more.chain));
    lower(remove(more.chain, id).chain)(o);
    expect(ids(chainOf(o))).toEqual(ids(c));
  }
});
it('leads the light past the lens in the sky and back', () => {
  const s = session();
  s.obs.enableLensing = true;
  const c = remove(chainOf(s.obs), 'Propagation');
  expect(c.faults).toEqual([]);
  expect(c.chain.links.find(l => l.id === 'Optics')!.source).toBe('Scene');
  lower(c.chain)(s.obs);
  expect(s.obs.enableLensing).toBe(false); expect(s.obs.directRadiance).toBe(true);
  const back = add(chainOf(s.obs), 'Propagation');
  expect(back.faults).toEqual([]);
  lower(back.chain)(s.obs);
  expect(s.obs.directRadiance).toBeUndefined();
});
it('orders what lies over the picture, and the order lasts through a link', () => {
  const s = session();
  let c = add(chainOf(s.obs), 'Drawing').chain;
  c = add(c, 'Numbers').chain;
  expect(ids(c).slice(-3)).toEqual(['Display', 'Drawing', 'Numbers']);
  lower(c)(s.obs);
  expect(s.obs.overlays).toEqual(['Drawing', 'Numbers']);
  const saved = decodeStateFromHash(encodeStateToHash({ ...snapshotViewportState({ version: 'galaxy-jepa-s0-v4', params: s.params, camera: s.camera, obs: s.obs }, null).scene, params: s.params, camera: s.camera, obs: s.obs } as never))!;
  expect(ids(chainOf(saved.obs))).toEqual(ids(c));
  const m = move(c, 'Numbers', 'Display');
  expect(m.faults).toEqual([]); expect(ids(m.chain).slice(-3)).toEqual(['Display', 'Numbers', 'Drawing']);
  lower(m.chain)(s.obs);
  expect(s.obs.overlays).toBeUndefined();
});
it('says what is wrong and never writes it', () => {
  const s = session(), c = chainOf(s.obs), text = (x: { faults: { text: string }[] }) => x.faults.map(f => f.text).join(' ');
  expect(text(connect(c, 'Scene', 'Display'))).toMatch(/Display needs colours; Scene gives light from the sky/);
  expect(text(connect(c, null, 'Exposure'))).toMatch(/Nothing goes into Exposure/);
  expect(text(remove(c, 'Medium'))).toMatch(/cannot be taken out/);
  expect(text(move(c, 'Optics', 'Display'))).toMatch(/keeps its place/);
  expect(text(add(c, 'Optics'))).toMatch(/already/);
  expect(text(add(c, 'Numbers', 'Medium'))).toMatch(/Numbers needs a finished picture/);
  const two = add(add(c, 'Drawing').chain, 'DarkMatter').chain;
  expect(text(connect(two, 'DarkMatter', 'Drawing'))).toMatch(/circle/);
  expect(text(connect(two, 'Display', 'DarkMatter'))).toMatch(/One picture has one way through/);
  expect(text(add(add(c, 'DarkMatter').chain, 'Numbers'))).toMatch(/cover each other/);
  const before = JSON.stringify(s.obs);
  expect(() => lower(connect(c, 'Scene', 'Display').chain)).toThrow(/one way through|One picture|colours/);
  expect(JSON.stringify(s.obs)).toBe(before);
  // An edit leaves the chain it was given alone.
  expect(chainOf(s.obs)).toEqual(c);
  const film = library.find(d => 'film' in d)!, f = session(); compile(graph(film)).install(f);
  expect(addable(chainOf(f.obs)).map(a => a.id)).not.toContain('Numbers');
  expect(text(add(chainOf(f.obs), 'Artefacts'))).toMatch(/does not go with film/);
});
it('knows each stage\'s controls', () => { for (const id of Object.keys(OPTIONAL) as OptionalId[]) expect(OPTIONAL[id].controls.length).toBeGreaterThan(0); });
