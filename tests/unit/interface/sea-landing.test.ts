/** Landing on a world with a sea: one stands on the water, not on its floor kilometres down in the dark. */
import { expect, it } from 'vitest';
import { cameraPlace } from '../../../src/core/camera';
import { convert } from '../../../src/core/frames';
import { AFLOAT } from '../../../src/engine/solid/visitor';
import { rig } from './rig';

const HIGH = 1.7;
/** Of the eye over the sphere, m. */
function over(r: ReturnType<typeof rig>, radiusM: number): number { const g = r.session.flightFrames(), solid = g.solid!.find(x => x.frame.id.endsWith('/world'))!, at = convert(cameraPlace(r.session.camera, g), solid.ground); return Math.hypot(...at.offset) * solid.ground.unitPc * 3.0856775814913673e16 - radiusM; }
function begun(hour: number) {
  const r = rig(), e = r.engine; r.m.attach(e); e.loadScene('wet-world'); e.playing = false; e.toDate(Date.UTC(2026, 11, 25, hour)); r.run(2);
  const state = () => { const s = e.sphere('world')!, solid = r.session.flightFrames().solid!.find(x => x.frame.id.endsWith('/world'))!, at = e.over(s), a = at.lat * Math.PI / 180, o = at.lon * Math.PI / 180, floor = solid.height!([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]); return { ...at, floor, high: over(r, s.radiusM) }; };
  return { r, e, state };
}
it.each([0, 12, 20])('stands on the sea where it comes down over one, at hour %i', hour => {
  const { r, e, state } = begun(hour); e.land(); let least = Infinity;
  for (let i = 0; i < 400 && (i < 5 || e.trip); i++) { r.run(.1); least = Math.min(least, state().high); }
  const s = state(); expect(s.floor).toBeLessThan(-1000); expect(s.high).toBeCloseTo(HIGH, 1); expect(s.height).toBeCloseTo(HIGH, 1); expect(least).toBeGreaterThan(0); expect(e.onGround).toBe(true);
  // As on a small boat, until one steps in: then one swims.
  r.run(2); expect(state().high).toBeCloseTo(HIGH, 1); r.run(3, { forward: 1 }); expect(state().high).toBeCloseTo(AFLOAT, 1);
}, 60000);
it('stands on land where there is some, and comes to a place that is named', () => {
  const { r, e, state } = begun(6); let land: [number, number] | null = null, sea: [number, number] | null = null; const solid = r.session.flightFrames().solid!.find(x => x.frame.id.endsWith('/world'))!;
  for (let lat = -50; lat <= 50; lat += 10) for (let lon = 0; lon < 360; lon += 20) { const a = lat * Math.PI / 180, o = lon * Math.PI / 180, h = solid.height!([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]); if (h > 300) land ??= [lat, lon]; if (h < -2000) sea ??= [lat, lon]; }
  for (const at of [land!, sea!]) { e.land(...at); for (let i = 0; i < 60 && (i < 2 || e.trip); i++) r.run(1); const s = state(); expect(s.high, String(at)).toBeCloseTo(Math.max(s.floor, 0) + HIGH, 0); }
}, 60000);
