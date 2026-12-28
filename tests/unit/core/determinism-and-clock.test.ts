import { valueOf } from '../names/value';
import { describe, expect, it } from 'vitest';
import { addressRow, keyOf, openCatalogue } from '../../../src/universe/catalogue';
import { defaultCosmology } from '../../../src/core/physics/cosmology';
import * as det from '../../../src/core/math/det';
import { type Cone, type FarEntries, type Place } from '../../../src/universe/interface';
import { Pool, type Call, type Post } from '../../../src/universe/web/pool';
import { serve } from '../../../src/universe/serve';
import { galaxySeed, placeOf, starPlace, starSeed, wordOf, type StarPlace } from '../../../src/universe/address';
import { VT_LEVEL_MAX, vtCellSize } from '../../../src/universe/web/lattice';
import { filmMoment, moment, phase, rate, SECOND, steps, turns, UniverseClock, window, YEAR_S } from '../../../src/universe/time/clock';
import { makeSystem } from '../../../src/universe/systems/make';
import { places, turnOf } from '../../../src/universe/systems/orbits/orbit';
import { SKIN, Space } from '../../../src/engine/simulate/solid/space';
import { CELLS, direction } from '../../../src/core/math/cube';
import { advance, STILL, visitor, type Wish, type World } from '../../../src/engine/simulate/solid/visitor';

import { mulberry32 } from '../../../src/makers/cosmos/galaxy/presets/from-votes-photometric';

const cosmos = defaultCosmology();

function sameBytes(a: FarEntries, b: FarEntries) {
  expect(a.count).toBe(b.count);
  expect(a.missing).toBe(b.missing);
  expect(new Uint8Array(a.gpu)).toEqual(new Uint8Array(b.gpu));
  for (const k of ['name', 'light', 'rank', 'eta', 'address', 'offset', 'velocity'] as const) {
    const bytes = (v: ArrayBufferView) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    expect(bytes(a[k]), k).toEqual(bytes(b[k]));
  }
}

function localPool(workers: number, seed: number, found: number[] = []): Pool {
  return new Pool(workers, () => {
    const post: Post = {
      onmessage: null,
      postMessage(m: unknown) {
        void answer(m as Call);
      },
    };
    const answer = serve((reply) => {
      if ('value' in reply) found.push((reply.value as FarEntries).count);
      queueMicrotask(() => post.onmessage?.({ data: reply }));
    });
    return post;
  }, { seed });
}

describe('R1: one endless universe from one seed, order-independent, one clock', () => {
  it('returns bit-identical galaxies at far and negative addresses regardless of query order or save/load', () => {
    const farNegativeCorner: Place = { cell: [-12288, 8192, -4096], offset: [-500000, 500000, -250000] };
    const farDeep: Place = { cell: [9600, -6400, 4800], offset: [123456.75, -432100.5, 99999.25] };
    const nearHome: Place = { cell: [96, 224, 96], offset: [0, 0, 0] };

    const cones: Cone[] = [
      { etaNow: cosmos.etaNowMpc, s: 1, origin: farNegativeCorner, apex: farNegativeCorner, axis: [-0.6, 0.8, 0], cosHalf: Math.cos(0.18), chi: [0, 24], cut: { magnitude: 14.0 } },
      { etaNow: cosmos.etaNowMpc, s: 1, origin: farDeep, apex: farDeep, axis: [0, -0.70710678, 0.70710678], cosHalf: Math.cos(0.18), chi: [0, 24], cut: { magnitude: 14.0 } },
      { etaNow: cosmos.etaNowMpc, s: 0, origin: nearHome, apex: nearHome, axis: [1, 0, 0], cosHalf: Math.cos(0.18), chi: [5, 24], cut: { magnitude: 14.0 } },
    ];

    const skyForward = openCatalogue({ seed: 42 });
    const forward = cones.map(c => skyForward.look(c));
    expect(forward[0]!.count).toBeGreaterThan(0);
    expect(forward[1]!.count).toBeGreaterThan(0);

    const skyReverse = openCatalogue({ seed: 42 });
    const reversed = [...cones].reverse().map(c => skyReverse.look(c)).reverse();

    for (let k = 0; k < cones.length; k++) {
      sameBytes(reversed[k]!, forward[k]!);
    }

    const saved = skyForward.save();
    const skyLoaded = openCatalogue({ seed: 42 });
    skyLoaded.load(saved);
    expect(openCatalogue({ seed: 43 }).load(saved)).toMatchObject({ ok: false, error: { kind: 'universe' } });
    const order = [1, 2, 0];
    const loaded: FarEntries[] = [];
    for (const idx of order) loaded[idx] = skyLoaded.look(cones[idx]!);
    for (let k = 0; k < cones.length; k++) {
      sameBytes(loaded[k]!, forward[k]!);
    }

    const addr = addressRow(forward[0]!, 0);
    const recA = valueOf(skyForward.recordNow(addr, forward[0]!.eta[0]!));
    const recB = valueOf(skyReverse.recordNow(addr, forward[0]!.eta[0]!));
    expect(recA).toEqual(recB);
    expect(recA.galaxy.name).toEqual({ hi: forward[0]!.name[0], lo: forward[0]!.name[1] });
    expect(Math.fround(recA.galaxy.seen.r)).toBe(forward[0]!.light[4]);
  }, 180_000);

  it('produces bit-identical catalogue entries across 1 worker vs 4 sharded workers', async () => {
    const place: Place = { cell: [-1024, -2048, 3072], offset: [250000, -500000, 125000] };
    const cone: Cone = {
      etaNow: cosmos.etaNowMpc, s: 1, origin: place, apex: place,
      axis: [0.57735027, -0.57735027, 0.57735027], cosHalf: Math.cos(1.4),
      chi: [0, 25], cut: { magnitude: 13.0 },
    };
    const p1 = localPool(1, 77);
    const shares: number[] = [], p4 = localPool(4, 77, shares);
    try {
      const [e1, e4] = await Promise.all([p1.look(cone), p4.look(cone)]);
      expect(e1.count).toBeGreaterThan(0);
      sameBytes(e4, e1);
      expect(shares).toHaveLength(4);
      expect(shares.filter(count => count > 0).length).toBeGreaterThan(2);
    } finally {
      p1.close();
      p4.close();
    }
  }, 180_000);

  it('recovers exact star addresses and 53-bit seeds across 32-bit float cell-border rounding', () => {
    const gSeed = galaxySeed(1, { level: 10, cell: [-4096, 8192, -16384], path: [3, 1] });
    const rng = mulberry32(0x9e3779b9);

    for (let level = 1; level <= VT_LEVEL_MAX; level++) {
      const edge = vtCellSize(level);
      for (const [cx, cy, cz] of [[-513, 1024, -1], [0, -1, 0], [4095, -4096, 2047]] as const) {
        const rank = Math.floor(rng() * 228);
        const truePlace: StarPlace = [level, cx, cy, cz, rank];
        const word = wordOf(truePlace);
        const seed = starSeed(gSeed, truePlace);

        const rawPos = [cx * edge + 1e-11 * edge, (cy + 1) * edge - 1e-11 * edge, (cz + 0.5) * edge];
        const f32Crossed = Float32Array.from(rawPos, (x, idx) => {
          const f = Math.fround(x);
          const ulp = Math.max(Math.abs(f) * 2 ** -23, 2 ** -149);
          return idx === 0 ? f - 0.5 * ulp : idx === 1 ? f + 0.5 * ulp : f;
        });

        expect(starPlace(word, [...f32Crossed])).toEqual(truePlace);
        expect(placeOf(gSeed, seed, [...f32Crossed])).toEqual(truePlace);
      }
    }
  });

  it('distinguishes address text even beyond the 32-bit range of the seed index', () => {
    const near = { level: 10, cell: [17, -5, 9] as [number, number, number], path: [3, 1] };
    const far = { ...near, cell: [17 + 2 ** 32, -5, 9] as [number, number, number] };
    expect(galaxySeed(2, near)).not.toBe(galaxySeed(1, near));
    expect(keyOf(near)).not.toBe(keyOf(far));
    expect(galaxySeed(1, near)).toBe(galaxySeed(1, far));
  });

  it('holds 96-bit sub-nanosecond clock arithmetic across +-290 Gyr and arbitrary jump histories', () => {
    const GYR_S = 1e9 * YEAR_S;
    const bigBang = steps(-13.787 * GYR_S);
    const farFuture = steps(290 * GYR_S);
    const farPast = steps(-290 * GYR_S);
    const fastSpin = rate(0.0015578065);

    const dPhaseZero = phase(1n, fastSpin) - phase(0n, fastSpin);
    const dPhaseFuture = phase(farFuture + 1n, fastSpin) - phase(farFuture, fastSpin);
    const dPhasePast = phase(farPast + 1n, fastSpin) - phase(farPast, fastSpin);

    const wrap = (d: number) => d < 0 ? d + 1 : d;
    expect(Math.abs(wrap(dPhaseFuture) - dPhaseZero)).toBeLessThan(1e-12);
    expect(Math.abs(wrap(dPhasePast) - dPhaseZero)).toBeLessThan(1e-12);
    expect(turns(farFuture + steps(0.0015578065 * 1000), fastSpin) - turns(farFuture, fastSpin)).toBe(1000n);

    const rng = mulberry32(0x5eedc10c);
    const cWalk = new UniverseClock(bigBang);
    let sum = 0n;
    for (let i = 0; i < 500; i++) {
      const delta = BigInt(Math.trunc((rng() - 0.48) * 1e18));
      sum += delta;
      cWalk.now = moment(cWalk.now + delta);
    }
    expect(cWalk.now).toBe(moment(bigBang + sum));
    expect(window(cWalk.now, SECOND * 3600n)).toEqual(window(bigBang + sum, SECOND * 3600n));
    expect(filmMoment(cWalk.now, 30, 7)).toBe(filmMoment(bigBang + sum, 30, 7));

    const limit = (1n << 95n) - 1n;
    expect(moment(limit)).toBe(limit);
    expect(moment(-limit - 1n)).toBe(-limit - 1n);
    expect(() => moment(limit + 1n)).toThrow(RangeError);
    expect(() => moment(-limit - 2n)).toThrow(RangeError);
  });

  it('replays multi-star positions and spins at 10 Gyr after 200 out-of-order seeks', () => {
    const sysA = makeSystem({ seed: 9021042, mass: 1.15, age: 4.5, metals: 0.05, stars: 2 });
    const sysB = makeSystem({ seed: 9021042, mass: 1.15, age: 4.5, metals: 0.05, stars: 2 });
    expect(sysA).toEqual(sysB);
    expect(sysA.bodies.length).toBeGreaterThan(2);

    const tEpoch = steps(10e9 * YEAR_S);

    const rng = mulberry32(0x778899aa);
    for (let i = 0; i < 200; i++) {
      const t = BigInt(Math.trunc((rng() - 0.5) * 1e26));
      places(sysA, t);
    }
    const posA = places(sysA, tEpoch);
    const posB = places(sysB, tEpoch);
    expect([...posA.entries()]).toEqual([...posB.entries()]);

    for (const body of sysA.bodies) {
      expect(turnOf(sysA, body, tEpoch)).toEqual(turnOf(sysB, body, tEpoch));
    }
  });

  it('matches irregular batches of 720 ground steps and stops a 50 km dive', () => {
    const R = 3_389_500;
    const heightAt = (u: readonly [number, number, number]) => 120 * det.sin(7 * u[0]) * det.cos(5 * u[1]);
    const space = new Space({
      relief: {
        radiusM: R,
        least: -200,
        most: 200,
        block: 1,
        heights(face, level, i, j) {
          const m = CELLS * (1 << level);
          return Float64Array.of(heightAt(direction(face, 2 * i / m - 1, 2 * j / m - 1)));
        },
        top: () => 200,
      },
    });
    const world: World = { space, gravity: 3.71 };
    const wishFor = (step: number): Wish => ({
      ...STILL,
      ahead: step <= 480 ? 1 : 0,
      aside: step > 120 && step <= 360 ? 0.4 : 0,
      run: step > 60 && step <= 300,
      jump: step === 180,
      turn: step % 15 === 0 ? 0.02 : 0,
    });

    const startEye: [number, number, number] = [0, 0, R + 1.8];
    const startAhead: [number, number, number] = [1, 0, 0];

    const vOne = visitor(startEye, startAhead, 'walk', 0);
    advance(world, vOne, 720, wishFor);

    const vIrregular = visitor(startEye, startAhead, 'walk', 0);
    const rng = mulberry32(0x2468ace0);
    let cursor = 0;
    while (cursor < 720) {
      cursor = Math.min(720, cursor + 1 + Math.floor(rng() * 17));
      advance(world, vIrregular, cursor, wishFor);
    }
    expect(vIrregular).toEqual(vOne);

    const highStart: [number, number, number] = [0, 0, R + 5000];
    const hit = space.sweep(highStart, [0, 0, -50000], { r: 0.25, tall: 0, up: [0, 0, 1] });
    expect(hit).not.toBeUndefined();
    expect(hit!.t).toBeGreaterThan(0);
    expect(hit!.t).toBeLessThan(0.2);
    const stoppedZ = highStart[2] - 50000 * hit!.t;
    const groundZ = R + heightAt([0, 0, 1]);
    expect(stoppedZ - groundZ).toBeGreaterThanOrEqual(0.25 - 2 * SKIN);
  });

  it('checks the deterministic functions against sampled host math values', () => {
    for (const x of [-80, -12.345, -1e-9, 0, 1e-9, Math.PI, 42.125, 100]) {
      if (Math.abs(x) <= 80) {
        expect(Math.abs(det.exp(x) / Math.exp(x) - 1)).toBeLessThan(2e-14);
      }
      expect(Math.abs(det.sin(x) - Math.sin(x))).toBeLessThan(2e-14);
      expect(Math.abs(det.cos(x) - Math.cos(x))).toBeLessThan(2e-14);
    }
    for (const y of [1e-30, 1e-6, 0.5, 1, 2.718281828459045, 1e18]) {
      expect(Math.abs(det.log(y) - Math.log(y))).toBeLessThan(2e-14);
    }
  });
});
