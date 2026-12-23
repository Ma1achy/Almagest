import { expect, it, vi } from 'vitest';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { SCENARIO_BY_ID } from '../../src/photometric/presets';
import { NearGroups, nearInput, NearStars, NEAR_CAP, keep, memberPlace } from '../../src/photometric/subsystems/near-groups';
import { NEAR_ROWS } from '../../src/photometric/stellar-volume';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, Word } from '../../src/photometric/types';

it('gives the points the light the field gives up, from any place', () => {
  const ctx = generateProceduralSplats(SCENARIO_BY_ID.get('milky_way')!.params).structureCtx, k = keep();
  const errors: number[] = [];
  let sum = [0, 0];
  // The Sun, over it, along the ring towards an arm, inside.
  for (const eye of [[1.7346, 0, .0044], [1.7346, 0, .06], [1.7346, 0, .2], [1.7346, 0, .35], [1.5, .87, 0], [1.3, -.9, 0], [1, .5, .01], [-1.1, .3, 0], [0, -1.4, .05]]) {
    // Real stars off: they would take the brightest near the Sun.
    const input = nearInput(ctx)!, near = new NearStars({ ...input, real: false }), t = performance.now(), first = near.list(eye);
    const made = performance.now() - t, r = first.records, u = performance.now();
    let points = 0;
    for (let i = 0; i < first.count * STRIDE; i += STRIDE) points += Math.log1p(Math.exp(r[i + Word.log_amp]!));
    near.list([eye[0]! + 1e-3, eye[1]!, eye[2]!]);
    const again = performance.now() - u;
    let taken = 0, all = 0;
    for (const g of near.near) {
      const x = Math.hypot(g.x - eye[0]!, g.y - eye[1]!, g.z - eye[2]!) / input.reach * (NEAR_ROWS - 1), i = Math.min(Math.floor(x), NEAR_ROWS - 2), c = g.logAge < 7 ? 0 : 1;
      if (x >= NEAR_ROWS - 1) continue;
      all += g.light;
      taken += g.light * (1 - (k[4 * i + c]! + (x - i) * (k[4 * i + 4 + c]! - k[4 * i + c]!)));
    }
    console.log(`eye ${eye} groups ${near.near.length} light ${all.toExponential(2)} from field ${taken.toExponential(3)} points ${points.toExponential(3)} ratio ${(points / taken).toFixed(3)} | ${first.count} points | worker ms first ${made.toFixed(0)}, 5 pc on ${again.toFixed(1)}`);
    errors.push(points / taken - 1); sum[0]! += points; sum[1]! += taken;
    expect(near.lost).toBe(0);
    expect(first.count).toBeLessThan(.8 * NEAR_CAP);
  }
  console.log('field keeps, knots / skirt:', Array.from({ length: NEAR_ROWS }, (_, i) => `${k[4 * i]!.toFixed(2)}/${k[4 * i + 1]!.toFixed(2)}`).join(' '));
  // Stars are drawn one by one: a place has the luck of its few brightest, the mean has not.
  errors.forEach(e => expect(Math.abs(e)).toBeLessThan(.1));
  expect(Math.abs(sum[0]! / sum[1]! - 1)).toBeLessThan(.03);
}, 60000);

it('keeps stars and glow in step while a list is on its way', () => {
  const ctx = generateProceduralSplats(SCENARIO_BY_ID.get('milky_way')!.params).structureCtx;
  const posted: any[] = [];
  let answer!: (e: { data: unknown }) => void;
  vi.stubGlobal('Worker', class { set onmessage(f: typeof answer) { answer = f; } postMessage(m: unknown) { posted.push(m); } terminate() {} });
  vi.stubGlobal('GPUBufferUsage', { COPY_DST: 8, COPY_SRC: 4 });
  const copies: number[][] = [], device = { createBuffer: (d: { size: number }) => ({ size: d.size, destroy() {} }), queue: { writeBuffer() {}, submit() {} },
    createCommandEncoder: () => ({ copyBufferToBuffer: (_a: unknown, _b: number, _t: unknown, at: number, n: number) => copies.push([at / 64, n / 64]), finish() {} }) } as unknown as GPUDevice;
  const target = {} as GPUBuffer, weights = new Float32Array(100000), near = new NearGroups(ctx), sun = [1.7346, 0, .0044];
  near.update(sun, false);
  // Nothing yet: all of the light is glow.
  expect(near.inverseReach).toBe(0); expect(near.pending).toBe(true); expect(posted.length).toBe(2);
  near.update(sun, false); expect(posted.length).toBe(2);
  const reply = (count: number) => answer({ data: { records: new Float32Array(count * STRIDE), count } });
  reply(100); near.update(sun, false);
  expect(near.inverseReach).toBeGreaterThan(0); expect(near.pending).toBe(false);
  expect(near.upload(device, target, 10, weights)).toBe(100);
  // Turning the camera costs nothing; another place in the frame's list costs one copy.
  near.update(sun, false); near.upload(device, target, 10, weights); expect(copies).toEqual([[10, 100]]);
  near.upload(device, target, 12, weights); expect(copies.length).toBe(2);
  // Flying: the last list stays until the next is there.
  near.update([1.73, 0, .0044], false); expect(near.inverseReach).toBeGreaterThan(0); expect(near.pending).toBe(true); expect(posted.length).toBe(3);
  // A jump: glow alone, and a list for a place left behind is not shown.
  near.update([1, .5, 0], false); expect(near.inverseReach).toBe(0);
  reply(50); near.update([1, .5, 0], false); expect(near.inverseReach).toBe(0); expect(posted.length).toBe(4);
  reply(70); near.update([1, .5, 0], false); expect(near.upload(device, target, 12, weights)).toBe(70);
  vi.unstubAllGlobals();
});

it('hands stars over smoothly on the way to a group', () => {
  const ctx = generateProceduralSplats(SCENARIO_BY_ID.get('milky_way')!.params).structureCtx, near = new NearStars(nearInput(ctx)!);
  // Apparent light of each star, 2 pc a step for .1 kpc.
  let before = new Map<number, number>(), worst = 0;
  for (let s = 0; s < 50; s++) {
    const eye = [1.7346 - s * 2e-3 / 4.727, 0, .0044];
    const { records: r, count } = near.list(eye), words = new Uint32Array(r.buffer), now = new Map<number, number>();
    for (let i = 0; i < count * STRIDE; i += STRIDE) now.set(words[i + Word.seed_id]!, Math.log1p(Math.exp(r[i + Word.log_amp]!)) / ((r[i]! - eye[0]!) ** 2 + (r[i + 1]! - eye[1]!) ** 2 + (r[i + 2]! - eye[2]!) ** 2));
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
