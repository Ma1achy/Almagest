/** One function says what a picture is developed on (observe/which-film.ts): a film the visitor picked, that of the old picture, the curve for what a sun lights, or the look. A case for each, and the places of their numbers in the meter. */
import { expect, it } from 'vitest';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { installLook } from '../../src/graph/observe';
import { LOOKS, OLD_FILMS, filmOf } from '../../src/graph/looks';
import type { BodyFrame } from '../../src/photometric/body/frame';
import { UNLIT } from '../../src/photometric/body/develop';
import type { BodyScene } from '../../src/photometric/body/scene';
import { besideLook, filmMeter, lookIn } from '../../src/photometric/observe/scene-exposure';
import { whichFilm } from '../../src/photometric/observe/which-film';
import { bandRedshift, channelBands } from '../../src/photometric/spectra';
import type { ObsState } from '../../src/photometric/types';
import { defaultSessionState } from '../../src/session/renderer-session';
import { NAMED } from '../../src/ui/by-name';
import { lookOf } from '../../src/ui/scene-look';
import { systemOf } from '../../src/photometric/body/living/scenes';
import renderer from '../../src/photometric/renderer.ts?raw';
import bins from '../../src/shaders/photometric/meter-bins.wgsl?raw';

const camera = { ...defaultCamera(800, 500), fovYDeg: 50, mode: 'fly' as const } as CameraState, first = (more: Partial<ObsState> = {}): ObsState => ({ ...defaultSessionState(800, 500).obs, ...more });
const bandsOf = (o: ObsState) => ({ channels: channelBands(o), z: bandRedshift(o) }), ASKED = { litExposure: true, litFilm: true } as const;
/** An eye on the ground of a world in the sun. */
const frame = (() => { const pairs = new Float32Array(16); pairs.set([1e8, .3e8, 0, 7e5], 4); return { order: [{ id: 'world', radiusM: 3.39e6, albedo: .2 }, { id: 'sun', radiusM: 7e8 }], eyeKm: [[0, -3390.5, 0], [1e8, .3e8, -1e8]], pairs, sourceRow: [1] } as unknown as BodyFrame; })();
const which = (scene: BodyScene | null, o: ObsState) => whichFilm(scene, frame, camera, o, bandsOf(o));
const globe = systemOf('mars-globe')!, old = NAMED.find(n => n.id === 'ground-valley')!.make(0n);

it('leaves the picture to a film the visitor picked, over any scene and whatever is asked', () => {
  for (const scene of [null, globe, old]) for (const more of [{}, ASKED]) {
    const o = first({ filmDevice: 'portra' as const, lookChosen: true, ...more }), w = which(scene, o); expect(w).toEqual({ by: 'picked', beside: undefined, lit: UNLIT }); expect(w.lit).toBe(UNLIT); expect(lookIn(scene, o, bandsOf(o))).toBeUndefined();
    // The page does not lend it a scene's look either, picked by hand or by a link.
    expect(lookOf('eye', o, null).obs).toBeNull(); expect(lookOf('eye', { ...o, lookChosen: undefined }, null).obs).toBeNull();
    const worlds = first(more); installLook(worlds, 'world'); worlds.lookChosen = true; expect(which(scene, worlds)).toMatchObject({ by: 'picked', beside: undefined }); expect(which(scene, worlds).lit).toBe(UNLIT);
  }
});
it('keeps the film and the exposure of an old picture that opens by name', () => {
  for (const more of [{}, ASKED]) { const o = first(more), w = which(old, o); expect(w.by).toBe('print'); expect(w.lit).toBe(UNLIT); expect((filmOf(w.beside!) as { print?: { kind: string } }).print!.kind).toBe('photo'); expect(filmMeter(old, w.beside, bandsOf(o), null)[0]).toBeGreaterThan(0); }
  // It gives way to a look that was chosen, on which a sun's light is then developed if that is asked.
  const o = first(ASKED); installLook(o, 'gallery'); o.lookChosen = true; expect(which(old, o)).toMatchObject({ by: 'lit', beside: undefined });
});
it('gives what a sun lights its own curve and meter where that is asked and nothing else stands', () => {
  const bare: BodyScene = { ...globe, film: undefined }, w = which(bare, first(ASKED)); expect(w).toMatchObject({ by: 'lit', beside: undefined }); expect(w.lit.film).toMatchObject({ share: 1, metered: true }); expect(w.lit.meter[8]).toBe(1); expect(w.lit.meter).toHaveLength(12);
  // Not with an exposure of its own, nor with the exposure held for the galaxy.
  for (const s of [{ ...bare, exposed: 0 }, { ...bare, greyAt: 1 }]) expect(which(s, first(ASKED)).by).toBe('look'); expect(which(bare, first({ ...ASKED, exposeForGalaxy: true })).by).toBe('look');
});
it('leaves the rest to the look, with the film of worlds beside it, as it was', () => {
  const o = first(), bare: BodyScene = { ...globe, film: undefined }, w = which(bare, o); expect(w).toEqual({ by: 'look', beside: besideLook(bare, o, bandsOf(o)), lit: UNLIT }); expect(w.beside!.film).toBe(LOOKS.world.film);
  expect(which(null, o)).toEqual({ by: 'look', beside: undefined, lit: UNLIT }); expect(lookIn(null, o, bandsOf(o))).toBe(LOOKS.gallery);
  // The film of worlds has no lens and no light of the place in its meter: the numbers are those of before both joined.
  expect('lens' in OLD_FILMS['planet-surfaces']).toBe(false); const m = [...filmMeter(bare, w.beside, bandsOf(o), null)]; expect(m.slice(1, 4)).toEqual([.95, .6, 1].map(Math.fround)); expect(m.slice(4, 8)).toEqual([0, 0, 0, 0]); expect(m.slice(12)).toEqual(Array(8).fill(0));
});
it('takes the curve for what a sun lights over land without being asked, and lets the film of worlds give way by as much', () => {
  const bare: BodyScene = { ...globe, film: undefined }, at = (km: number, s: BodyScene | null, o: ObsState) => whichFilm(s, { ...frame, order: [{ ...frame.order[0], land: {} }, frame.order[1]], eyeKm: [[0, -3390 - km, 0], frame.eyeKm[1]] } as unknown as BodyFrame, camera, o, bandsOf(o));
  const low = at(.5, bare, first()), half = at(10, bare, first()), high = at(40, bare, first());
  expect(low.by).toBe('lit'); expect(low.lit).toMatchObject({ land: 1, film: { share: 1, metered: true } }); expect(low.beside!.film).toBe(LOOKS.world.film);
  expect(half.by).toBe('lit'); expect(half.lit.land).toBeGreaterThan(.1); expect(half.lit.land).toBeLessThan(.9); expect(half.lit.film.share).toBeCloseTo(half.lit.land, 6); expect(half.beside).toBeDefined(); expect(high).toMatchObject({ by: 'look', lit: UNLIT });
  // What was picked, printed or set stands before it.
  expect(at(.5, bare, first({ filmDevice: 'portra', lookChosen: true })).by).toBe('picked'); expect(at(.5, old, first()).by).toBe('print'); expect(at(.5, bare, first({ litExposure: false, litFilm: false })).by).toBe('look');
  expect(at(.5, bare, first(ASKED))).toMatchObject({ by: 'lit', beside: undefined, lit: { land: 0 } }); expect(renderer).toContain('(1 - asked.land) * worldShare(');
});
it('has a place for each number of the meter', () => {
  const rows: Record<string, number> = {}; let at = 0; for (const [, name, type] of bins.slice(bins.indexOf('struct AutoExposureUniform'), bins.indexOf('\n}', bins.indexOf('struct AutoExposureUniform'))).replace(/\/\/.*/g, '').matchAll(/(\w+): (array<vec4f, 2>|vec4(?:f|<f32>)),/g)) { rows[name!] = at; at += type!.startsWith('array') ? 8 : 4; }
  expect(rows).toMatchObject({ times: 28, tone: 36, look: 40, surface: 44, world: 52, world_: 56, world_y: 60, world_at: 64, world_top: 68, sun: 72, sky_side: 76, lit: 80 }); expect(renderer).toContain(`autoExpUniF32 = new Float32Array(${at})`);
  expect(renderer).toContain('ae.set(meter,52);'); expect(renderer).toContain('ae.set(asked.meter, 72);'); expect(filmMeter(null, undefined, bandsOf(first()), null)).toHaveLength(20);
});
