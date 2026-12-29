import { expect, it } from 'vitest';
import { catalogueKey } from '../../../src/photometric/renderer';
import { ALL_SCENARIOS } from '../../../src/photometric/presets';
import { decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../../../src/photometric/export';
import type { SavedView } from '../../../src/ui/engine';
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
