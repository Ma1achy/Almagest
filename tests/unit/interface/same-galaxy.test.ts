import { describe, expect, it } from 'vitest';
import { catalogueKey } from '../../../src/engine/renderer';
import { ALL_SCENARIOS } from '../../../src/makers/galaxy/presets';
import { decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../../../src/engine/export';
import type { SavedView } from '../../../src/ui/engine';
import old from './old-links.json';
import { rig } from './rig';

/** The engine makes a galaxy anew when this key changes, and draws nothing new until it has: a kept picture must bring back the very same. */
it('brings back the same galaxy in every scene, to the last parameter', () => {
  for (const { id } of ALL_SCENARIOS) {
    const r = rig(720, 450, id); r.m.attach(r.engine);
    const was = structuredClone(r.session.params), view = JSON.parse(JSON.stringify(r.engine.saved())) as SavedView, zoom = r.session.camera.zoom;
    r.engine.look(160, 60); r.run(.2); expect(r.engine.restore(view), id).toBe(true);
    expect(r.session.params, id).toEqual(was); expect(catalogueKey(r.session.params), id).toBe(catalogueKey(was)); expect(r.session.camera.zoom, id).toBeCloseTo(zoom, 9);
    // And in a new visit, from another scene.
    const later = rig(720, 450, 'spiral'); later.m.attach(later.engine); later.engine.restore(view); expect(catalogueKey(later.session.params), id).toBe(catalogueKey(was));
  }
}, 120_000);
it('keeps a galaxy made by chance, a scale set by hand, and the galaxies of a group', () => {
  const r = rig(); r.m.attach(r.engine);
  for (let i = 0; i < 8; i++) { r.engine.surprise(); const k = catalogueKey(r.session.params), v = r.engine.saved(); r.engine.loadScene('barred'); r.engine.restore(v); expect(catalogueKey(r.session.params)).toBe(k); }
  const s = r.session, state = () => ({ version: 'galaxy-jepa-s0-v4' as const, params: s.params, camera: s.camera, obs: s.obs });
  s.params.kpcPerUnit = 7.5; expect(decodeStateFromHash(encodeStateToHash(state(), true))!.params.kpcPerUnit).toBe(7.5); delete s.params.kpcPerUnit;
  s.params.placements = [{ centre: [0, 0, 0], angleDeg: 0, scale: 1 }, { centre: [40, -12, 3], angleDeg: 70, scale: .6, redshiftZ: .01 }];
  const { scene } = snapshotViewportState(state(), null); expect(scene.params.placements).toEqual(s.params.placements); expect(scene.params.placements).not.toBe(s.params.placements);
});
// A scene may have been tuned since a link was made: every value the link states stays, and only what it lacks is its scene's of today.
// (Keys that no galaxy has any more are dropped on reading.)
const said = (hash: string): object => Object.fromEntries(Object.entries((JSON.parse(Buffer.from(hash.slice('#state='.length), 'base64url').toString()) as { params: object }).params).filter(([k]) => !['photometricLit', 'boxyA4'].includes(k)));
describe('links written before every parameter was kept', () => {
  const open = (hash: string) => { const r = rig(720, 450, 'spiral'); r.m.attach(r.engine); r.m.openPicture({ hash, moment: '0', name: 'Kept', when: 0 }); return r; };
  const fresh = (id: string) => structuredClone(rig(720, 450, id).session.params);
  it('open on the very galaxy of their scene', () => { for (const id of ['milky_way', 'antennae_merger'] as const) { const r = open(old[id]); expect(r.session.params, id).toEqual({ ...fresh(id), ...said(old[id]) }); expect(r.m.told, id).toMatchObject({ text: 'Back at Kept', colour: 'green' }); } });
  it('keep what was changed by hand', () => { const r = open(old['milky_way changed']); expect(r.session.params).toEqual({ ...fresh('milky_way'), ...said(old['milky_way changed']), dust: .9 }); expect(r.m.told!.colour).toBe('green'); });
  it('say so where the scene is not known, and invent nothing', () => { const r = open(old['milky_way other seed']); expect(r.session.params.seed).toBe(4321); expect(r.session.params.localIsm).toBeUndefined(); expect(r.m.told).toMatchObject({ text: 'Some values were not kept', colour: 'amber' }); });
  it('are told from new ones, which are never filled in', () => {
    const r = rig(720, 450, 'milky_way'); r.m.attach(r.engine); delete r.session.params.localIsm; const v = r.engine.saved(); r.engine.loadScene('barred'); r.m.openPicture(v);
    expect(r.session.params.localIsm).toBeUndefined(); expect(r.m.told!.colour).toBe('green');
    r.engine.setSeed(4321); const w = r.engine.saved(); r.m.openPicture(w); expect(r.m.told!.colour).toBe('green');
  });
});
