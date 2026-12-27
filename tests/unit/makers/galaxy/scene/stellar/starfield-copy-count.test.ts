import { expect, it } from 'vitest';
import type { CameraState } from '../../../../../../src/core/camera/state';
import { f16BitsToF32, generateProceduralSplats, PRESETS } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import { CameraStarfieldRefiner } from '../../../../../../src/makers/galaxy/subsystems/stars/camera-starfield';
import { encodeCellKey53, hashCellKey } from '../../../../../../src/universe/web/lattice';
import {
  packPopulationBits, packSplatFlags, RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype,
  SplatComponent, SplatProvenance, Word,
} from '../../../../../../src/makers/galaxy/types';

it('packs independent coarse and binary cells when reusing the point writer', async () => {
  const { MILKY_WAY_STRUCTURE, MILKY_WAY_FREE, sunPose } = await import('../../../../../../src/makers/galaxy/catalogue/milky-way');
  const model = generateProceduralSplats({ ...PRESETS.spiral, ...MILKY_WAY_STRUCTURE, ...MILKY_WAY_FREE });
  const camera: CameraState = {
    inclDeg: 0, azDeg: 0, paDeg: 0, winding: 1, zoom: 1, width: 1280, height: 860,
    baseScale256: 58.327, panGal: [0, 0, 0], ...sunPose(0, 0, 40), flyPos: [0, 0, 0], nearClip: 1.5e-4,
  };
  const worker = new CameraStarfieldRefiner(true);
  worker.setWorkerContext('centre', model.structureCtx);
  const sample = () => worker.generatePrefetchCellsForPoses([camera], new Set(), 1500);
  const first = sample(), cached = sample();
  let binaries = 0;
  for (const level of [2, 8]) {
    // Any cell touching the eye that is in view.
    const at = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [-(i & 1), -(i >> 1 & 1), -(i >> 2)] as const)
      .find(([x, y, z]) => first.some(c => c.key53 === encodeCellKey53(level, x, y, z) && c.buffer.byteLength))!;
    const key = encodeCellKey53(level, ...at);
    const cell = first.find(c => c.key53 === key)!;
    const words = new Uint32Array(cell.buffer);
    expect(words.length).toBeGreaterThan(0);
    expect(Buffer.from(cell.buffer).equals(Buffer.from(cached.find(c => c.key53 === key)!.buffer))).toBe(true);
    expect(new Int32Array(cell.sourceAnchors!)).toEqual(new Int32Array(words.length / RADIATIVE_SPLAT_3D_FLOATS).fill(-1));
    for (let i = 0; i < words.length; i += RADIATIVE_SPLAT_3D_FLOATS) {
      const rank = (words[i + Word.seed_id]! - hashCellKey(level, ...at)) >>> 0;
      if (rank >= 1500) {
        expect(level).toBe(8);
        binaries++;
      }
      expect(words[i + Word.spec23]).toBe(0);
      expect(words[i + Word.dust_or_neb]).toBe(0);
      const age = f16BitsToF32(words[i + Word.spec01]! & 65535);
      // The class is selected before binary16 rounding.
      if (Math.abs(age - 7.6) < .002) continue;
      const flags = packSplatFlags({ archetype: SplatArchetype.POINT_STAR, hierarchyLevel: Math.min(level, 7) });
      expect(words[i + Word.meta]).toBe(packPopulationBits(
        +(age < 7.6), SplatComponent.DISC, SplatProvenance.PROCEDURAL_SUB_PSF_LOD, flags));
    }
  }
  expect(binaries).toBeGreaterThan(0);
});

it('uploads every changed record when the flux cut moves inside a cell', () => {
  const model = generateProceduralSplats({ ...PRESETS.spiral, seed: 628, nFgStars: 0, gcSwarm: 0.8 });
  const target = model.structureCtx.anchors.find(anchor =>
    anchor.kind === 1 && anchor.lum1e6Lsun > 2 && anchor.x > 0.5,
  )!;
  const camera: CameraState = {
    mode: 'orbit', inclDeg: 22, azDeg: 0, paDeg: 0, winding: 1,
    zoom: 36, width: 1280, height: 1280, baseScale256: 58.32701158731756,
    panGal: [target.x, target.y, target.z],
  };
  const donor = new CameraStarfieldRefiner();
  const refiner = new CameraStarfieldRefiner();
  for (const starfield of [donor, refiner]) {
    starfield.setModel('partial-copy', model.structureCtx, model.resolvedStarLum1e6LsunR);
  }

  const cell = donor.generatePrefetchCellsForPoses([camera], new Set(), 1500).find(
    entry => entry.buffer.byteLength > 0,
  )!;
  const stride = RADIATIVE_SPLAT_3D_FLOATS;
  const pattern = new Float32Array(cell.buffer);
  // Repeated ranks exercise ties at the flux threshold.
  const initialCount = 76000;
  const oversized = new Float32Array((initialCount + 17) * stride);
  for (let i = 0; i < oversized.length; i += pattern.length) {
    oversized.set(pattern.subarray(0, Math.min(pattern.length, oversized.length - i)), i);
  }
  expect(refiner.ingestPrefetchedCells('partial-copy', [{ key53: cell.key53, buffer: oversized.buffer }])).toBe(1);

  const packed = new Float32Array((initialCount + 1) * stride);
  const weights = new Float32Array(initialCount + 1);
  const capture = (count: number) => refiner.updateDynamicOctree(camera, packed, weights, 0, count);
  const shadow = new Uint32Array(packed.length);
  const words = new Uint32Array(packed.buffer);
  for (const limit of [initialCount, 1024, 1025, initialCount + 1, initialCount]) {
    const { dynamicPrimCount: n, unchangedPrefix = 0 } = capture(limit);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(limit);
    expect(unchangedPrefix).toBeLessThanOrEqual(n);
    shadow.set(words.subarray(unchangedPrefix * stride, n * stride), unchangedPrefix * stride);
    expect(Buffer.from(shadow.buffer, 0, n * stride * 4).equals(Buffer.from(words.buffer, 0, n * stride * 4))).toBe(true);
    expect(capture(limit).splatsChanged).toBe(false);
  }
});

it('reuses only seed variates across tier, population and geometry edits', () => {
  const refiner = new CameraStarfieldRefiner();
  function render(seed: number, bar: number, tier: 'desktop_96k' | 'laptop_32k') {
    const model = generateProceduralSplats({
      ...PRESETS.barred, seed, bar, qualityTier: tier, knots: .3 + .5 * bar,
    });
    const {baseStars} = refiner.setModel(JSON.stringify([seed, bar, tier]),
      model.structureCtx, model.resolvedStarLum1e6LsunR);
    return Buffer.from(baseStars.buffer, baseStars.byteOffset, baseStars.byteLength);
  }
  const small = render(1749, .3, 'laptop_32k');
  const large = render(1749, .8, 'desktop_96k');
  expect(large.length).toBeGreaterThan(small.length);
  expect(small.equals(render(1749, .3, 'laptop_32k'))).toBe(true);
  const edited = render(1749, .3, 'desktop_96k');
  expect(large.equals(edited)).toBe(false);
  // Evict both cached seeds, then compare the cold draw byte for byte.
  render(1750, .3, 'laptop_32k');
  render(1751, .3, 'laptop_32k');
  expect(large.equals(render(1749, .8, 'desktop_96k'))).toBe(true);
});

it('reuses gas-backed stars across dust edits only with identical luminosity and anchors', async () => {
  const {MILKY_WAY_STRUCTURE, MILKY_WAY_FREE, sunPose} = await import('../../../../../../src/makers/galaxy/catalogue/milky-way');
  const p = {...PRESETS.spiral, ...MILKY_WAY_STRUCTURE, ...MILKY_WAY_FREE};
  const camera: CameraState = {
    inclDeg: 0, azDeg: 0, paDeg: 0, winding: 1, zoom: 1, width: 1280, height: 800,
    baseScale256: 58.327, panGal: [0, 0, 0], ...sunPose(0, 0),
  };
  const warm = new CameraStarfieldRefiner(true);
  const bytes = (a: Float32Array | Int32Array, n: number) => Buffer.from(a.buffer, a.byteOffset, n * 4);
  function render(refiner: CameraStarfieldRefiner, model: ReturnType<typeof generateProceduralSplats>) {
    const {structureCtx: ctx, resolvedStarLum1e6LsunR: lum} = model;
    const {baseStars} = refiner.setModel(JSON.stringify(ctx.params), ctx, lum);
    const capacity = 76000;
    const dynamic = new Float32Array(capacity * RADIATIVE_SPLAT_3D_FLOATS);
    const weights = new Float32Array(capacity);
    const owners = new Int32Array(capacity);
    const {dynamicPrimCount: n, cellHits} = refiner.updateDynamicOctree(
      camera, dynamic, weights, 0, capacity, false, owners);
    expect(n).toBeGreaterThan(0);
    return {baseStars, cellHits, records: Buffer.concat([bytes(baseStars, baseStars.length),
      bytes(dynamic, n * RADIATIVE_SPLAT_3D_FLOATS), bytes(weights, n), bytes(owners, n)])};
  }
  const original = render(warm, generateProceduralSplats(p));
  const changed = generateProceduralSplats({...p, dust: p.dust * 1.3});
  const edit = render(warm, changed);
  expect(edit.baseStars).toBe(original.baseStars);
  expect(edit.cellHits).toBeGreaterThan(0);
  expect(edit.records.equals(render(new CameraStarfieldRefiner(true), changed).records)).toBe(true);
  const ctx = changed.structureCtx;
  const anchors = ctx.anchors.map(a => a.kind === 1 ? {...a, x: a.x + .01} : a);
  for (const model of [
    {...changed, resolvedStarLum1e6LsunR: changed.resolvedStarLum1e6LsunR * .9},
    changed,
    {...changed, structureCtx: {...ctx, anchors}},
    generateProceduralSplats({...p, seed: p.seed + 1}),
  ]) {
    const actual = render(warm, model);
    expect(actual.cellHits).toBe(0);
    expect(actual.records.equals(render(new CameraStarfieldRefiner(true), model).records)).toBe(true);
  }
});

it('publishes the same disc cut on a cold jump, a prefetched flight and a revisit', async () => {
  const { MILKY_WAY_STRUCTURE, MILKY_WAY_FREE, sunPose } = await import('../../../../../../src/makers/galaxy/catalogue/milky-way');
  const { trajectory } = await import('../../../../../motion-paths');
  const model = generateProceduralSplats({ ...PRESETS.spiral, ...MILKY_WAY_STRUCTURE, ...MILKY_WAY_FREE });
  const flight = trajectory('disc', {
    inclDeg: 0, azDeg: 0, paDeg: 0, winding: 1, zoom: 1, width: 1280, height: 860,
    baseScale256: 58.327, panGal: [0, 0, 0], ...sunPose(0, 0, 40),
  });
  const target = flight[85]!.pose;
  const capacity = 76000;
  const packed = new Float32Array(capacity * RADIATIVE_SPLAT_3D_FLOATS);
  const weights = new Float32Array(capacity);
  const take = (refiner: CameraStarfieldRefiner, pose: CameraState) => {
    const { dynamicPrimCount: n } = refiner.updateDynamicOctree(pose, packed, weights, 0, capacity);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(capacity);
    return Buffer.concat([Buffer.from(packed.buffer, 0, 4*n*RADIATIVE_SPLAT_3D_FLOATS),
      Buffer.from(weights.buffer, 0, 4*n)]);
  };
  const cold = new CameraStarfieldRefiner(), warm = new CameraStarfieldRefiner();
  for (const r of [cold, warm]) r.setModel('disc', model.structureCtx, model.resolvedStarLum1e6LsunR);
  const worker = new CameraStarfieldRefiner();
  worker.setWorkerContext('disc', model.structureCtx);
  const cells = worker.generatePrefetchCellsForPoses([target], new Set(), 200);
  expect(warm.ingestPrefetchedCells('disc', cells)).toBeGreaterThan(0);
  const expected = take(cold, target);
  for (const i of [80, 90]) {
    take(warm, flight[i]!.pose);
    expect(take(warm, target).equals(expected)).toBe(true);
  }

  // Simultaneous primary/bulge coverage. Crossing the primary cell wall
  // must preserve the bulge ranks even when a small pool is saturated.
  for (const limit of [capacity, 2000]) {
    const cut = (x: number) => {
      const pose: CameraState = { ...target, flyPos: [x, 0, .0044] };
      const { dynamicPrimCount: n } = warm.updateDynamicOctree(pose, packed, weights, 0, limit);
      const values = new Map<string, number>();
      for (let i = 0; i < n; i++) {
        const o = i * RADIATIVE_SPLAT_3D_FLOATS;
        if (weights[i]) values.set(packed.subarray(o, o + 3).join(','), weights[i]!);
      }
      expect(values.size).toBeGreaterThan(1000);
      return values;
    };
    for (const edge of [.25, .4, .6, .8, 1.2, 1.6]) {
      const a = cut(edge - 1e-7), b = cut(edge + 1e-7);
      let jump = 0;
      for (const id of new Set([...a.keys(), ...b.keys()])) {
        jump = Math.max(jump, Math.abs((a.get(id) ?? 0) - (b.get(id) ?? 0)));
      }
      expect(jump).toBeLessThan(.002);
    }
  }
});
