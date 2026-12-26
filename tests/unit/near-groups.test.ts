import { afterEach, expect, it, vi } from 'vitest';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { SCENARIO_BY_ID, withGenerator } from '../../src/makers/galaxy/presets';
import { faintest, NearGroups, nearInput, NearStars, NEAR_CAP, keep, memberPlace, pictureLimit, pointShare, wholeSky, type NearView } from '../../src/makers/galaxy/subsystems/near-groups';
import { NEAR_ROWS } from '../../src/engine/volume/stellar-volume';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, Word } from '../../src/makers/galaxy/types';
import { half } from '../../src/makers/galaxy/scene/young-map';
import { bandLight, drawnShares, K_R } from '../../src/makers/galaxy/subsystems/near-field';
import { compileBandLut } from '../../src/makers/galaxy/spectra';
import { makeDefaultObs } from '../../src/session/defaults';
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// These tests hold the thread for a minute; vitest gives up on a worker that does not answer in between.
const breathe = () => new Promise<void>((done) => { setTimeout(done); });
afterEach(breathe);

const sameLight = (generator: 'accepted' | 'measured') => () => {
  const ctx = generateProceduralSplats(withGenerator(SCENARIO_BY_ID.get('milky_way')!.params, generator)).structureCtx, k = keep();
  const errors: number[] = [];
  let sum = [0, 0];
  // The Sun, over it, along the ring towards an arm, inside.
  for (const eye of [[1.7346, 0, .0044], [1.7346, 0, .06], [1.7346, 0, .2], [1.7346, 0, .35], [1.5, .87, 0], [1.3, -.9, 0], [1, .5, .01], [-1.1, .3, 0], [0, -1.4, .05]]) {
    // Real stars off: they would take the brightest near the Sun.
    const input = nearInput(ctx)!, near = new NearStars({ ...input, real: false }), t = performance.now(), first = near.list(wholeSky(eye));
    const made = performance.now() - t, r = first.records, u = performance.now();
    let points = 0;
    for (let i = 0; i < first.count * STRIDE; i += STRIDE) points += Math.log1p(Math.exp(r[i + Word.log_amp]!));
    near.list(wholeSky([eye[0]! + 1e-3, eye[1]!, eye[2]!]));
    const again = performance.now() - u;
    let taken = 0, all = 0;
    for (const g of near.near) {
      const x = Math.sqrt(Math.hypot(g.x - eye[0]!, g.y - eye[1]!, g.z - eye[2]!) / input.reach) * (NEAR_ROWS - 1), i = Math.min(Math.floor(x), NEAR_ROWS - 2), c = g.logAge < 7 ? 1 : 2;
      if (x >= NEAR_ROWS - 1) continue;
      all += g.light;
      taken += g.light * (1 - (k[4 * i + c]! + (x - i) * (k[4 * i + 4 + c]! - k[4 * i + c]!)));
    }
    console.log(`eye ${eye} groups ${near.near.length} light ${all.toExponential(2)} from field ${taken.toExponential(3)} points ${points.toExponential(3)} ratio ${(points / taken).toFixed(3)} | ${first.count} points | worker ms first ${made.toFixed(0)}, 5 pc on ${again.toFixed(1)}`);
    errors.push(points / taken - 1); sum[0]! += points; sum[1]! += taken;
    expect(near.lost).toBe(0);
    expect(first.count).toBeLessThan(.8 * NEAR_CAP);
  }
  console.log('field keeps, knots / skirt:', Array.from({ length: NEAR_ROWS }, (_, i) => `${k[4 * i + 1]!.toFixed(2)}/${k[4 * i + 2]!.toFixed(2)}`).join(' '));
  // Stars are drawn one by one: a place has the luck of its few brightest, the mean has not.
  errors.forEach(e => expect(Math.abs(e)).toBeLessThan(.1));
  expect(Math.abs(sum[0]! / sum[1]! - 1)).toBeLessThan(.03);
};
it('gives the points the light the field gives up, from any place', sameLight('measured'), 60000);

it('keeps stars and glow in step while a list is on its way', () => {
  const ctx = generateProceduralSplats(withGenerator(SCENARIO_BY_ID.get('milky_way')!.params, 'measured')).structureCtx;
  const posted: any[] = [];
  let answer!: (e: { data: unknown }) => void;
  vi.stubGlobal('Worker', class { set onmessage(f: typeof answer) { answer = f; } postMessage(m: unknown) { posted.push(m); } terminate() {} });
  vi.stubGlobal('GPUBufferUsage', { COPY_DST: 8, COPY_SRC: 4 });
  const copies: number[][] = [], device = { createBuffer: (d: { size: number }) => ({ size: d.size, destroy() {} }), queue: { writeBuffer() {}, submit() {} },
    createCommandEncoder: () => ({ copyBufferToBuffer: (_a: unknown, _b: number, _t: unknown, at: number, n: number) => copies.push([at / 64, n / 64]), finish() {} }) } as unknown as GPUDevice;
  const target = {} as GPUBuffer, weights = new Float32Array(100000), near = new NearGroups(ctx), at = (eye: number[], o: Partial<NearView> = {}): NearView => ({ eye, ahead: [1, 0, 0], half: .4, limit: 11, ...o }), sun = at([1.7346, 0, .0044]);
  near.update(sun, false);
  // Nothing yet: all of the light is glow.
  expect(near.inverseReach).toBe(0); expect(near.pending).toBe(true); expect(posted.length).toBe(2);
  near.update(sun, false); expect(posted.length).toBe(2);
  const reply = (count: number) => answer({ data: { records: new Float32Array(count * STRIDE), count, limit: 11 } });
  reply(100); near.update(sun, false);
  expect(near.inverseReach).toBeGreaterThan(0); expect(near.pending).toBe(false);
  expect(near.upload(device, target, 10, weights)).toBe(100);
  // Turning the camera costs nothing; another place in the frame's list costs one copy.
  near.update(sun, false); near.upload(device, target, 10, weights); expect(copies).toEqual([[10, 100]]);
  near.upload(device, target, 12, weights); expect(copies.length).toBe(2);
  // Flying: the last list stays until the next is there.
  near.update(at([1.73, 0, .0044]), false); expect(near.inverseReach).toBeGreaterThan(0); expect(near.pending).toBe(true); expect(posted.length).toBe(3);
  // A jump: glow alone, and a list for a place left behind is not shown.
  near.update(at([1, .5, 0]), false); expect(near.inverseReach).toBe(0);
  reply(50); near.update(at([1, .5, 0]), false); expect(near.inverseReach).toBe(0); expect(posted.length).toBe(4);
  reply(70); near.update(at([1, .5, 0]), false); expect(near.upload(device, target, 12, weights)).toBe(70);
  // Who stands and looks about has them all round: no other list, and every star stays.
  near.update(at([1, .5, 0], { ahead: [Math.cos(.12), Math.sin(.12), 0] }), false); near.update(at([1, .5, 0], { ahead: [0, 1, 0] }), false);
  expect(near.inverseReach).toBeGreaterThan(0); expect(near.pending).toBe(false); expect(posted.length).toBe(4);
  // Through a long lens it is a cone: a turn asks ahead of time and keeps the stars that can be in the picture; past them, glow alone.
  const far = (a: number) => at([1, .5, 0], { half: .1, ahead: [Math.cos(a), Math.sin(a), 0] });
  near.update(far(0), false); expect(posted.length).toBe(5); reply(60); near.update(far(0), false); expect(near.pending).toBe(false);
  near.update(far(.06), false); expect(near.inverseReach).toBeGreaterThan(0); expect(posted.length).toBe(6);
  near.update(far(.25), false); expect(near.inverseReach).toBeGreaterThan(0); near.update(far(.5), false); expect(near.inverseReach).toBe(0);
  vi.unstubAllGlobals();
});

it('hands stars over smoothly on the way to a group', () => {
  const ctx = generateProceduralSplats(withGenerator(SCENARIO_BY_ID.get('milky_way')!.params, 'measured')).structureCtx, near = new NearStars(nearInput(ctx)!);
  // Apparent light of each star, 2 pc a step for .1 kpc.
  let before = new Map<number, number>(), worst = 0;
  for (let s = 0; s < 50; s++) {
    const eye = [1.7346 - s * 2e-3 / 4.727, 0, .0044];
    const { records: r, count } = near.list(wholeSky(eye)), words = new Uint32Array(r.buffer), now = new Map<number, number>();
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

const field = (generator: 'accepted' | 'measured' = 'measured') => {
  const made = generateProceduralSplats(withGenerator(SCENARIO_BY_ID.get('milky_way')!.params, generator));
  return { ...nearInput(made.structureCtx, made.splats, made.count)!, real: false };
};
const lightAt = (r: Float32Array, i: number) => Math.log1p(Math.exp(r[i + Word.log_amp]!));

const sunlit = (generator: 'accepted' | 'measured') => () => {
  // Thin disc, light of a cubic parsec in V: .054 Lsun, good to 10 % (Flynn+2006, astro-ph/0608193, table 5: from the
  // Tuorla model of the stars within 200 pc). Ours is all stars but the thick disc, turned from r to V by each age's own
  // spectrum; sunlight has V 4.81 and r 4.65 (AB, Willmer 2018). The young groups are few: their mean within 1 kpc.
  const input = field(generator), pc = input.kpcPerUnit * 1000, sun = [1.7346, 0, .0044] as const, near = new NearStars(input);
  const lut = compileBandLut({ ...makeDefaultObs(), surveyPreset: 'custom_lambda', bandIds: ['custom_r', 'custom_g', 'custom_b'], bandWavelengthsUm: [.6166, .5512, .4381] } as never).lut;
  const toV = (age: number, metals: number) => { const l = bandLight(lut, age, metals); return l[1] / l[0] * 10 ** (.4 * (4.81 - 4.65)); };
  const older = near.field!.density(...sun).map((v, p) => { const k = input.field!.kinds[p]!, n = k.length / 2; let m = 0; for (let i = 0; i < n; i++) m += toV(k[2 * i]!, k[2 * i + 1]!) / n; return v * 1e6 / pc ** 3 * m; });
  near.list(wholeSky(sun));
  let young = 0;
  for (const g of near.near) if (Math.hypot(g.x - sun[0], g.y) * pc < 1000 && Math.abs(g.z - sun[2]) * pc < 50) young += g.light * 1e6 * toV(g.logAge, 0) / (Math.PI * 1e6 * 100);
  console.log('V light at the Sun, Lsun / pc^3: over 1 Gyr, .1-1 Gyr, younger', older[0]!.toFixed(4), older[1]!.toFixed(4), young.toFixed(4));
  expect(Math.abs((older[0]! + older[1]! + young) / .054 - 1)).toBeLessThan(.2);   // twice the error
};
it('has the measured starlight near the Sun', sunlit('measured'), 60000);

it('draws the older stars the field gives up, at three limits', async () => {
  const input = field(), kpc = input.kpcPerUnit, none = { ...input, rows: new Float32Array(0) };
  for (const limit of [8, 8.5, 9]) {
    let sum = 0, want = 0, bright = 0, stars = 0, ms = 0, over = 0, draws = 0;
    for (let e = 0; e < 8; e++) {
      await breathe();
      // The luck of a few giants averages out over places and seeds.
      const a = e * Math.PI / 4, eye = [1.7346 * Math.cos(a), 1.7346 * Math.sin(a), .01 * (e % 3)], near = new NearStars({ ...none, field: { ...none.field!, seed: 100 + e } }), t = performance.now();
      const { records: r, count, limit: held } = near.list(wholeSky(eye, limit));
      ms += performance.now() - t; stars += count; over += near.field!.over; draws += near.field!.draws;
      for (let i = 0; i < count * STRIDE; i += STRIDE) { const l = lightAt(r, i); sum += l; if (l > 5e-5) bright += l * l; }
      // The same volume, by the rule the march uses.
      for (let i = 0; i < 24; i++) for (let j = 0; j < 48; j++) for (let k = 0; k < 60; k++) {
        const u = 2 * (i + .5) / 24 - 1, q = (k + .5) / 60, d = q * q * input.reach, v = Math.sqrt(1 - u * u), f = 2 * Math.PI * (j + .5) / 48;
        const [old, middle] = near.field!.density(eye[0]! + d * v * Math.cos(f), eye[1]! + d * v * Math.sin(f), eye[2]! + d * u), s = pointShare(d * kpc, held);
        want += (old * s[0] + middle * s[3]) * 4 * Math.PI / 24 / 48 * d * d * 2 * q / 60 * input.reach;
      }
      expect(near.lost).toBe(0);
    }
    console.log(`limit ${limit}: ${(stars / 8).toFixed(0)} stars, points over field ${(sum / want).toFixed(4)}, luck ${(Math.sqrt(bright) / want).toFixed(4)}, ${(ms / 8).toFixed(0)} ms, density over bound ${over} of ${draws}`);
    expect(over / draws).toBeLessThan(2e-4);
    expect(Math.abs(sum / want - 1)).toBeLessThan(.01 + 3 * Math.sqrt(bright) / want);
  }
}, 120000);

it('takes the light by rows as by the rule', () => {
  for (const limit of [8, 11, 15]) {
    const k = keep(limit);
    for (let c = 0; c < 4; c++) {
      let rows = 0, rule = 0;
      for (let i = 0; i < 2000; i++) {
        const d = (i + .5) / 2000, x = Math.sqrt(d) * (NEAR_ROWS - 1), j = Math.floor(x);
        rows += k[4 * j + c]! + (x - j) * (k[4 * j + 4 + c]! - k[4 * j + c]!); rule += 1 - pointShare(2 * d, limit)[c as 0]!;
      }
      console.log(`limit ${limit} population ${c}: field keeps ${(rule / 2000).toFixed(4)}, by rows ${(rows / 2000).toFixed(4)}`);
      expect(Math.abs(rows - rule) / 2000).toBeLessThan(.01);
    }
  }
});

it('shows the same star from anywhere, and lets none pop', () => {
  const input = field(), near = new NearStars(input), sun = [1.7346, 0, .0044], view = (x: number, limit: number): NearView => ({ eye: [sun[0]! - x, 0, .0044], ahead: [-1, 0, 0], half: Math.PI, limit });
  const stars = (n: NearStars, v: NearView) => { const { records: r, count, limit } = n.list(v), w = new Uint32Array(r.buffer), out = new Map<string, number[]>(); for (let i = 0; i < count * STRIDE; i += STRIDE) out.set(`${w[i + Word.seed_id]},${r[i]},${r[i + 1]}`, [r[i]!, r[i + 1]!, r[i + 2]!, lightAt(r, i)]); return { out, limit }; };
  const here = stars(near, view(0, 8)), other = new NearStars(input);
  stars(other, view(.2, 8));
  const back = stars(other, view(0, 8));
  expect(back.out.size).toBe(here.out.size);
  for (const [k, v] of back.out) expect(here.out.get(k)).toEqual(v);
  // 2 pc a list, .1 mag a list: how bright a star comes in beside one at the full hand-over (twice the limit).
  let before = here, worst = 0, count = 0;
  for (let s = 1; s < 40; s++) {
    const x = Math.min(s, 20) * 4e-4, now = stars(near, view(x, 8 - .05 * Math.max(0, s - 20))), full = 2e-6 * 10 ** (.4 * (14.65 - now.limit)) * input.kpcPerUnit ** 2;
    for (const [k, v] of now.out) if (!before.out.has(k)) { worst = Math.max(worst, v[3]! / ((v[0]! - sun[0]! + x) ** 2 + v[1]! ** 2 + (v[2]! - sun[2]!) ** 2) / full); count++; }
    before = now;
  }
  console.log(`${here.out.size} stars at limit ${here.limit.toFixed(2)}; ${count} came in, the brightest at ${worst.toFixed(3)} of full`);
  expect(worst).toBeLessThan(.5);
  // A picture 47 degrees across its corner, and a telescope: narrow, and deeper.
  for (const limit of [9, 10, 11]) {
    const t = performance.now(), wide = near.list({ eye: sun, ahead: [-1, 0, 0], half: .58, limit });
    console.log(`limit ${limit}, held to ${wide.limit.toFixed(2)}: ${wide.count} stars, ${near.older} of them older, lost ${near.lost.toExponential(1)}, ${(performance.now() - t).toFixed(0)} ms`);
    expect(near.lost).toBe(0);
  }
  const deep = near.list({ eye: sun, ahead: [-1, 0, 0], half: .01, limit: 18 });
  console.log(`telescope: limit ${deep.limit}, ${deep.count} stars`);
  expect(near.lost).toBe(0);
  // A pixel ten times finer has a hundredth of the sky, so five magnitudes more, whatever the limit is.
  expect(pictureLimit(4.76 ** 2, 1e-20)).toBeCloseTo(wholeSky(sun).limit + 5, 5);
}, 120000);

it('takes from the glow what the points bring, band by band', async () => {
  const none = { ...field(), rows: new Float32Array(0) }, limit = 8.5;
  const luts = ([[.36, .44, .55], [.62, .75, .88], [1.2, 1.6, 2.2]] as const).map(um => compileBandLut({ ...makeDefaultObs(), surveyPreset: 'custom_lambda', bandIds: ['custom_r', 'custom_g', 'custom_b'], bandWavelengthsUm: [...um] } as never));
  // The rule itself; what its 16 rows make of it is tested above.
  const rows = Array.from({ length: 45 }, (_, i) => ((i + .5) / 45) ** 2 * 2);
  const points = luts.map(() => [0, 0, 0]), spread = luts.map(() => [0, 0, 0]), glow = luts.map(() => [0, 0, 0]), whole = luts.map(({ lut }) => none.field!.kinds.map(k => { const w = [0, 0, 0]; for (let i = 0; i < k.length; i += 2) bandLight(lut, k[i]!, k[i + 1]!).forEach((v, c) => { w[c]! += 2 * v / k.length; }); return w; }));
  for (let e = 0; e < 24; e++) {
    await breathe();
    const a = e * Math.PI / 12, eye = [1.7346 * Math.cos(a), 1.7346 * Math.sin(a), .01 * (e % 3)], near = new NearStars({ ...none, field: { ...none.field!, seed: 200 + e } }), { records: r, count, limit: held } = near.list(wholeSky(eye, limit)), w = new Uint32Array(r.buffer);
    const shares = luts.map(({ lut, kExt }) => drawnShares(none.field!.kinds, lut, kExt, rows.map(d => [faintest(d, held), 1 - smooth((d / 2 - .75) / .25)] as const)));
    for (let i = 0; i < count * STRIDE; i += STRIDE) {
      const l = lightAt(r, i), age = half(w[i + Word.spec01]! & 0xffff), z = half(w[i + Word.spec01]! >>> 16), red = half(w[i + Word.spec23]! >>> 16);
      expect(red).toBeGreaterThan(-1);
      luts.forEach(({ lut, kExt }, n) => bandLight(lut, age, z).forEach((v, c) => { const f = l * v * Math.exp(8 * red * (kExt[c]! - K_R)); points[n]![c]! += f; spread[n]![c]! += f * f; }));
    }
    for (let i = 0; i < 96; i++) for (let j = 0; j < 12; j++) for (let k = 0; k < 45; k++) {
      const u = 2 * (i + .5) / 96 - 1, q = (k + .5) / 45, d = q * q * none.reach, v = Math.sqrt(1 - u * u), f = 2 * Math.PI * (j + .5) / 12;
      const n = near.field!.density(eye[0]! + d * v * Math.cos(f), eye[1]! + d * v * Math.sin(f), eye[2]! + d * u), dV = 4 * Math.PI / 96 / 12 * d * d * 2 * q / 45 * none.reach;
      shares.forEach((s, t) => { for (let p = 0; p < 2; p++) for (let c = 0; c < 3; c++) glow[t]![c]! += n[p]! * dV * whole[t]![p]![c]! * s[8 * k + 4 * p + c]!; });
    }
  }
  const ratio = points.map((v, n) => v.map((x, c) => x / glow[n]![c]!));
  console.log('points over the glow they replace, .36 .44 .55 / .62 .75 .88 / 1.2 1.6 2.2 um:', ratio.map(v => v.map(x => x.toFixed(3)).join(' ')).join(' / '));
  // The luck of the draw: a few giants hold much of the red light.
  const luck = spread.map((v, n) => v.map((x, c) => Math.sqrt(x) / glow[n]![c]!));
  console.log('luck of that draw:', luck.map(v => v.map(x => x.toFixed(3)).join(' ')).join(' / '));
  // At .36 um near young stars outshine what their glow has to give: a bound of nothing left, .04 over all.
  ratio.forEach((v, n) => v.forEach((x, c) => expect(Math.abs(x - 1)).toBeLessThan((n + c ? .01 : .05) + 3 * luck[n]![c]!)));
}, 120000);
it('keeps a copy of its stars for a sky read by direction, and asks once also where there are none', () => {
  let answer: (e: object) => void = () => {}; let asked = 0;
  vi.stubGlobal('Worker', class { postMessage(m: { view?: unknown }) { if (m.view) asked++; } terminate() {} set onmessage(f: (e: object) => void) { answer = f; } });
  const ctx = generateProceduralSplats(withGenerator(SCENARIO_BY_ID.get('milky_way')!.params, 'measured')).structureCtx, near = new NearGroups(ctx), view: NearView = { eye: [2.5, 0, 2.9], ahead: [1, 0, 0], half: Math.PI, limit: 11 }, reply = (count: number) => { answer({ data: { records: new Float32Array(count * STRIDE + 40).fill(3), count, limit: 11 } }); near.update(view, false); };
  near.copies = true; near.update(view, false); expect(asked).toBe(1); reply(0); expect(near.copy!.length).toBe(0); expect(near.pending).toBe(false); near.update(view, false); expect(asked).toBe(1);
  // The list is still here: it need not be asked for again.
  near.copies = false; near.update(view, false); expect(near.copy).toBeNull(); near.copies = true; near.update(view, false); expect(near.copy!.length).toBe(0); expect(asked).toBe(1);
});
