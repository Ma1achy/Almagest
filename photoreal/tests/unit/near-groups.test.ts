import { expect, it } from 'vitest';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { SCENARIO_BY_ID } from '../../src/photometric/presets';
import { NearGroups, NEAR_CAP, keep, memberPlace } from '../../src/photometric/subsystems/near-groups';
import { defaultSessionState } from '../../src/session/renderer-session';
import { NEAR_ROWS } from '../../src/photometric/stellar-volume';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, Word } from '../../src/photometric/types';

const h = Math.SQRT1_2, FACES: [number, number, number, number][] = [[0, 0, 0, 1], [0, 1, 0, 0], [h, 0, 0, h], [-h, 0, 0, h], [0, h, 0, h], [0, -h, 0, h]];

it('gives the points the light the field gives up, from any place', () => {
  const ctx = generateProceduralSplats(SCENARIO_BY_ID.get('milky_way')!.params).structureCtx;
  const { camera } = defaultSessionState(1024, 1024, 'milky_way'), k = keep();
  Object.assign(camera, { mode: 'fly', fovYDeg: 90, sensorShortMm: undefined, focalLength_mm: undefined });
  const errors: number[] = [];
  let sum = [0, 0];
  // The Sun, over it, along the ring towards an arm, inside.
  for (const eye of [[1.7346, 0, .0044], [1.7346, 0, .06], [1.7346, 0, .2], [1.7346, 0, .35], [1.5, .87, 0], [1.3, -.9, 0], [1, .5, .01], [-1.1, .3, 0], [0, -1.4, .05]]) {
    // Real stars off: they would take the brightest near the Sun. A star on two faces counts once.
    const near = new NearGroups({ ...ctx, params: { ...ctx.params, solarNeighbourhood: false } }), seen = new Map<number, number>();
    let points = 0, n = 0, most = 0, first = 0, next = 0;
    for (const flyQuat of FACES) {
      Object.assign(camera, { flyQuat, flyPos: eye });
      const t = performance.now(), r = near.project(camera);
      first += performance.now() - t;
      const words = new Uint32Array(r.buffer, r.byteOffset, r.length);
      for (let i = 0; i < r.length; i += STRIDE) seen.set(words[i + Word.seed_id]!, Math.log1p(Math.exp(r[i + Word.log_amp]!)));
      n += r.length / STRIDE; most = Math.max(most, r.length / STRIDE);
      Object.assign(camera, { flyPos: [eye[0]! + 1e-5, eye[1]!, eye[2]!] });
      const u = performance.now(); near.project(camera); next += performance.now() - u;
    }
    seen.forEach(l => { points += l; });
    const groups = (near as any).near as { x: number; y: number; z: number; light: number; logAge: number }[], reach = 1 / near.inverseReach;
    let taken = 0, all = 0;
    for (const g of groups) {
      const x = Math.hypot(g.x - eye[0]!, g.y - eye[1]!, g.z - eye[2]!) / reach * (NEAR_ROWS - 1), i = Math.min(Math.floor(x), NEAR_ROWS - 2), c = g.logAge < 7 ? 0 : 1;
      if (x >= NEAR_ROWS - 1) continue;
      all += g.light;
      taken += g.light * (1 - (k[4 * i + c]! + (x - i) * (k[4 * i + 4 + c]! - k[4 * i + c]!)));
    }
    console.log(`eye ${eye} groups ${groups.length} light ${all.toExponential(2)} from field ${taken.toExponential(3)} points ${points.toExponential(3)} ratio ${(points / taken).toFixed(3)} | ${n} points, most ${most} a face | ms first ${(first / 6).toFixed(1)} next ${(next / 6).toFixed(1)}`);
    errors.push(points / taken - 1); sum[0]! += points; sum[1]! += taken;
    expect(most).toBeLessThan(NEAR_CAP);
  }
  console.log('field keeps, knots / skirt:', Array.from({ length: NEAR_ROWS }, (_, i) => `${k[4 * i]!.toFixed(2)}/${k[4 * i + 1]!.toFixed(2)}`).join(' '));
  // Stars are drawn one by one: a place has the luck of its few brightest, the mean has not.
  errors.forEach(e => expect(Math.abs(e)).toBeLessThan(.1));
  expect(Math.abs(sum[0]! / sum[1]! - 1)).toBeLessThan(.03);
}, 60000);

it('hands stars over smoothly on the way to a group', () => {
  const ctx = generateProceduralSplats(SCENARIO_BY_ID.get('milky_way')!.params).structureCtx, near = new NearGroups(ctx);
  const { camera } = defaultSessionState(1024, 1024, 'milky_way');
  Object.assign(camera, { mode: 'fly', fovYDeg: 90, sensorShortMm: undefined, focalLength_mm: undefined, flyQuat: [.5, -.5, .5, .5] });
  // Apparent light of each star, 2 pc a step for .1 kpc.
  let before = new Map<number, number>(), worst = 0;
  for (let s = 0; s < 50; s++) {
    const eye = [1.7346 - s * 2e-3 / 4.727, 0, .0044];
    Object.assign(camera, { flyPos: eye });
    const r = near.project(camera), words = new Uint32Array(r.buffer, r.byteOffset, r.length), now = new Map<number, number>();
    for (let i = 0; i < r.length; i += STRIDE) now.set(words[i + Word.seed_id]!, Math.log1p(Math.exp(r[i + Word.log_amp]!)) / ((r[i]! - eye[0]!) ** 2 + (r[i + 1]! - eye[1]!) ** 2 + (r[i + 2]! - eye[2]!) ** 2));
    // A star that was not there is at most this bright beside the faintest full point (r = 11).
    const full = 1e-6 * 10 ** (.4 * (4.65 - 11 + 10)) * 4.727 ** 2 * 1;
    if (s) now.forEach((f, id) => { if (!before.has(id)) worst = Math.max(worst, f / full); });
    before = now;
  }
  console.log('brightest newcomer over an r = 11 star without dust', worst);
  expect(worst).toBeLessThan(.5);
}, 60000);

it('places members in clumps of unit scatter that wash out with age', () => {
  const at: [number, number, number] = [0, 0, 0];
  // Pairs closer than a fifth of the scatter, within a group.
  const close = (age: number) => {
    let v = 0, pairs = 0;
    for (let id = 0; id < 200; id++) {
      const p: number[][] = [];
      for (let j = 0; j < 50; j++) { memberPlace(5, id, j, 20, age, at); v += at[0] ** 2 / 10000; p.push([...at]); }
      p.forEach((a, i) => { for (let j = 0; j < i; j++) if (Math.hypot(...a.map((x, k) => x - p[j]![k]!)) < .2) pairs++; });
    }
    expect(v).toBeGreaterThan(.8);
    expect(v).toBeLessThan(1.2);
    return pairs;
  };
  console.log('close pairs at 2 and 90 Myr', close(2), close(90));
  // A smooth group has 184 such pairs: 4/3 pi .2^3 / (4 pi)^1.5 of 200 x 1225.
  expect(close(2)).toBeGreaterThan(2 * 184);
  expect(close(90)).toBeLessThan(1.15 * 184);
});
