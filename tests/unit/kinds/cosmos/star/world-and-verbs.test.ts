import { describe, expect, it } from 'vitest';
import { solarMassKg } from '../../../../../src/core/physics/constants';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { CONE_PARTS, coneSamples } from '../../../../../src/core/physics/light/filters/cones';
import { failed, succeeded } from '../../../../../src/core/result';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import type { Sight } from '../../../../../src/engine/render/picture/projection';
import type { Sphere } from '../../../../../src/engine/simulate/worlds/scene';
import type { Take } from '../../../../../src/universe/address/faces';
import { DAY, SUN_K, SUN_M } from '../../../../../src/universe/systems/record';
import { steps } from '../../../../../src/universe/time/clock';
import { inspectStellarLook, inspectStellarVariable } from '../../../../../src/kinds/cosmos/star/inspect-look';
import { StarTableCache } from '../../../../../src/kinds/cosmos/star/picture/cache';
import { packHAlphaThreadPass } from '../../../../../src/kinds/cosmos/star/picture/corona-pack';
import { packStars, STAR_FLAG_HALPHA, STAR_FLAG_SUN, STAR_FLAG_THREADS, type StarInput } from '../../../../../src/kinds/cosmos/star/picture/pack';
import { pulsarWebFromCompact, starRecordFromSphere, type StarSpace } from '../../../../../src/kinds/cosmos/star/picture/records';
import { prominences } from '../../../../../src/kinds/cosmos/star/corona/prominences';
import { sunNow } from '../../../../../src/kinds/cosmos/star/sun/sunspots';
import { starWorld } from '../../../../../src/kinds/cosmos/star/levels';

const AXES = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const;

const EYE_BANDS: Bands = {
  channels: [coneSamples(0, CONE_PARTS), coneSamples(1, CONE_PARTS), coneSamples(2, CONE_PARTS)],
  z: 0,
};
const HALPHA_BANDS: Bands = {
  channels: [[[0.65628, 1]], [[0.65628, 1]], [[0.65628, 1]]],
  widths: [1.5e-4, 1.5e-4, 1.5e-4],
  z: 0,
};

function lookAt(eye: readonly [number, number, number], target: readonly [number, number, number] = [0, 0, 0]): Sight {
  const fx = target[0] - eye[0], fy = target[1] - eye[1], fz = target[2] - eye[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  const fwd: [number, number, number] = [fx / fl, fy / fl, fz / fl];
  const ref: [number, number, number] = Math.abs(fwd[2]) < 0.95 ? [0, 0, 1] : [1, 0, 0];
  const rx = fwd[1] * ref[2] - fwd[2] * ref[1];
  const ry = fwd[2] * ref[0] - fwd[0] * ref[2];
  const rz = fwd[0] * ref[1] - fwd[1] * ref[0];
  const rl = Math.hypot(rx, ry, rz) || 1;
  const right: [number, number, number] = [rx / rl, ry / rl, rz / rl];
  const up: [number, number, number] = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  return {
    eye: [eye[0], eye[1], eye[2]],
    camera: v => [
      v[0] * right[0] + v[1] * right[1] + v[2] * right[2],
      -(v[0] * up[0] + v[1] * up[1] + v[2] * up[2]),
      v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2],
    ],
    ray: ({ width, height, focalPx }, x, y) => {
      const rx0 = right[0] * (x + 0.5 - width / 2) - up[0] * (y + 0.5 - height / 2) + fwd[0] * focalPx;
      const ry0 = right[1] * (x + 0.5 - width / 2) - up[1] * (y + 0.5 - height / 2) + fwd[1] * focalPx;
      const rz0 = right[2] * (x + 0.5 - width / 2) - up[2] * (y + 0.5 - height / 2) + fwd[2] * focalPx;
      const l = Math.hypot(rx0, ry0, rz0) || 1;
      return [rx0 / l, ry0 / l, rz0 / l];
    },
  };
}

describe('star world, verbs, H-alpha layers, and multi-star isolation', () => {
  it('yields only stars in starWorld picture level and keeps imagined star-life off by default', () => {
    let lifeAsked = 0;
    const host = {
      how: { imagined: false },
      take: async (face: string) => {
        if (face === 'star-life') lifeAsked++;
        return failed({ kind: 'not-loaded', face, why: 'off' } as const);
      },
      wake: () => {},
    };
    const world = starWorld(host as never);
    expect(world.roots).toContain('stellar/pictures');

    const withoutPicture = world.levels({ request: { picture: false, time: 0n, debug: { system: null } } } as never);
    expect(withoutPicture['stellar/pictures']).toBeUndefined();

    const withPicture = world.levels({ request: { picture: true, time: 0n, debug: { system: null } } } as never);
    const level = withPicture['stellar/pictures']!;
    expect(level).toBeDefined();

    const frame = { id: 'sys-1', offset: [0, 0, 0] as [number, number, number], parent: { id: 'gal-1', offset: [0, 0, 0] as [number, number, number], parent: null } };
    const spheres: Sphere[] = [
      { id: 'A', position: [0, 0, 0], radiusM: SUN_M, temperatureK: SUN_K, star: { seed: 3, day: 25 * DAY, gravity: 274, axes: [...AXES] } },
      { id: 'b', position: [1e11, 0, 0], radiusM: 6e6, temperatureK: 290, albedo: 0.3 },
      { id: 'H', position: [-1e11, 0, 0], radiusM: 3e4, temperatureK: 1, hole: { mass: 10 * solarMassKg } as never },
    ];
    const parent = {
      address: 'gal-1>sys-1',
      materialize: () => ({ scene: { frame, spheres, time: 0n, of: [1, 2, 3, 4, 5] as const } }),
    };
    const eye = { address: 'gal-1', frames: { scene: { id: 'gal-1' } }, at: { frame, offset: [0, -1e10, 0] } };

    world.begin?.({ picture: true, time: 0n, debug: { system: null } } as never);
    const cells = [...level.here(parent as never, eye as never)];
    expect(cells).toHaveLength(1);
    const cell = cells[0]!;
    const out: { spaces: StarSpace[]; space: () => number } = { spaces: [{ frame } as unknown as StarSpace], space: () => 0 };
    level.flat(cell, eye as never, out as never, { picture: true, time: 0n, debug: { system: null } } as never, 0);
    expect(out.spaces[0]!.stars).toHaveLength(1);
    expect(out.spaces[0]!.stars![0]!.id).toBe('A');
    expect(out.spaces[0]!.stars![0]!.traits.starLife).toBeUndefined();
    expect(lifeAsked).toBe(0);
  });

  it('answers stellar variable and look verbs with structured Result values', async () => {
    const mockBody = {
      id: 'A',
      kind: 'star' as const,
      make: 'star' as const,
      mass: 5 * solarMassKg,
      radius: 40 * SUN_M,
      temperature: 6100,
      day: 12 * DAY,
      seed: 42,
      about: null,
      orbit: null,
      tilt: 0,
      lean: 0,
      turn: 0,
      air: 0,
      warmth: 6100,
    };
    const take: Take = (async (face: string) => {
      if (face === 'ages') {
        return succeeded({
          of: async () => succeeded({ stage: 'giant', body: mockBody, ageGyr: 0.1 }),
        });
      }
      if (face === 'star-life') return failed({ kind: 'part-not-in-yet', what: 'star-life' } as const);
      return failed({ kind: 'part-not-in-yet', what: face } as const);
    }) as Take;

    const noAddr = await inspectStellarVariable(take, null, 0n);
    expect(noAddr.ok).toBe(false);
    if (!noAddr.ok) expect(noAddr.error.kind).toBe('usage');

    const badAddr = await inspectStellarVariable(take, 'not-an-address', 0n);
    expect(badAddr.ok).toBe(false);
    if (!badAddr.ok) expect(badAddr.error.kind).toBe('nothing-there');

    const addr = '1/2/3/4/0>8/9/10/0/1>A';
    const variable = await inspectStellarVariable(take, addr, steps(2 * DAY));
    expect(variable.ok).toBe(true);
    if (variable.ok) {
      const v = variable.value as { variable: boolean; classes: string[]; radiusScale: number; why: string };
      expect(v.variable).toBe(true);
      expect(v.classes).toContain('Classical Cepheid');
      expect(v.radiusScale).toBeGreaterThan(0.8);
      expect(v.why).toContain('Classical Cepheid');
    }

    const look = await inspectStellarLook(take, addr, steps(2 * DAY));
    expect(look.ok).toBe(true);
    if (look.ok) {
      const l = look.value as { activeTraits: string[]; starLifeActive: boolean; reachRadii: number };
      expect(l.activeTraits.length).toBeGreaterThan(0);
      expect(l.starLifeActive).toBe(false);
      expect(l.reachRadii).toBeGreaterThanOrEqual(1);
    }
  });

  it('packs layered H-alpha fibrils, spicules and prominence curtains and isolates STAR_FLAG_THREADS per star', () => {
    const sphere: Sphere = {
      id: 'sol',
      position: [0, 0, 0],
      radiusM: SUN_M,
      temperatureK: SUN_K,
      star: { seed: 12, day: 25.38 * DAY, gravity: 274, axes: [...AXES] },
    };
    const moment = steps(100 * DAY);
    const now = sunNow(sphere, moment);
    const prom = prominences(sphere, moment).sort((a, b) => b.high - a.high)[0]!;
    const pMid = prom.mid;
    const pDot = prom.ax[0] * pMid[0] + prom.ax[1] * pMid[1] + prom.ax[2] * pMid[2];
    const pAx = [prom.ax[0] - pMid[0] * pDot, prom.ax[1] - pMid[1] * pDot, prom.ax[2] - pMid[2] * pDot];
    const sRaw: [number, number, number] = [
      pMid[1] * pAx[2]! - pMid[2] * pAx[1]!,
      pMid[2] * pAx[0]! - pMid[0] * pAx[2]!,
      pMid[0] * pAx[1]! - pMid[1] * pAx[0]!,
    ];
    const sl = Math.hypot(...sRaw) || 1;
    const side: [number, number, number] = [sRaw[0] / sl, sRaw[1] / sl, sRaw[2] / sl];
    const eyeR: [number, number, number] = [pMid[0] * 1.15 + side[0] * 0.9, pMid[1] * 1.15 + side[1] * 0.9, pMid[2] * 1.15 + side[2] * 0.9];
    const sight = lookAt([eyeR[0] * SUN_M, eyeR[1] * SUN_M, eyeR[2] * SUN_M], [pMid[0] * SUN_M, pMid[1] * SUN_M, pMid[2] * SUN_M]);

    const haCh = channelsOf(HALPHA_BANDS);
    if (!haCh.ok) throw new Error('HALPHA_BANDS invalid');

    const recA = starRecordFromSphere(sphere, 'g>s>A', 'g', moment);
    const recB = starRecordFromSphere({ ...sphere, id: 'B', position: [0, 0, 5 * SUN_M] }, 'g>s>B', 'g', moment);
    const cache = new StarTableCache();
    const packed = packStars(
      [
        { record: recA, sight, emitterId: 1 },
        { record: recB, sight, emitterId: 2 },
      ],
      { width: 320, height: 200, focalPx: 900 },
      haCh.value,
      cache,
      true,
    );
    expect(packed.ok).toBe(true);
    if (!packed.ok) return;
    expect(packed.value.starCount).toBe(2);
    expect(packed.value.threadPass?.kind).toBe('halpha');
    expect(packed.value.threadPass?.layers?.length).toBeGreaterThanOrEqual(3);
    expect(packed.value.threadPass?.layers?.some(l => l.limbMod)).toBe(true);
    expect(packed.value.threadPass?.overEye).toBeDefined();

    const u32 = new Uint32Array(packed.value.headers.buffer);
    const flags0 = u32[11]!;
    const flags1 = u32[16 * 4 + 11]!;
    expect(flags0 & STAR_FLAG_HALPHA).not.toBe(0);
    expect(flags0 & STAR_FLAG_SUN).not.toBe(0);
    expect(flags0 & STAR_FLAG_THREADS).not.toBe(0);
    expect(flags1 & STAR_FLAG_THREADS).toBe(0);

    // Direct packHAlphaThreadPass call returns deterministic layered pass
    const direct = packHAlphaThreadPass(sphere, now, moment, [-eyeR[0], -eyeR[1], -eyeR[2]], v => [v[0]!, v[1]!, v[2]!], 320, 200, 900);
    expect(direct?.layers?.length).toBeGreaterThanOrEqual(2);
  });

  it('scales star LOD continuously from unresolved to close and gates pulsar web by spin-down power and age', () => {
    const sphere: Sphere = {
      id: 'sol',
      position: [0, 0, 0],
      radiusM: SUN_M,
      temperatureK: SUN_K,
      star: { seed: 3, day: 25.38 * DAY, gravity: 274, axes: [...AXES] },
    };
    const rec = starRecordFromSphere(sphere, 'g>s>sol', 'g', 0n);
    const eyeCh = channelsOf(EYE_BANDS);
    if (!eyeCh.ok) throw new Error('EYE_BANDS invalid');
    const cache = new StarTableCache();

    const radiiPx: number[] = [];
    for (const distR of [120, 30, 8, 2]) {
      const input: StarInput = { record: rec, sight: lookAt([0, -distR * SUN_M, 0]), emitterId: 1 };
      const packed = packStars([input], { width: 640, height: 640, focalPx: 1400 }, eyeCh.value, cache, true);
      expect(packed.ok).toBe(true);
      if (packed.ok) {
        expect(packed.value.starCount).toBe(1);
        radiiPx.push(packed.value.headers[19]!);
      }
    }
    const beside = lookAt([0, -120 * SUN_M, 0], [100 * SUN_M, -120 * SUN_M, 0]);
    const outside = packStars([{ record: rec, sight: beside, emitterId: 1 }], { width: 640, height: 640, focalPx: 1400 }, eyeCh.value, cache, true);
    expect(outside.ok && outside.value.starCount).toBe(0);
    expect(radiiPx[0]!).toBeLessThan(radiiPx[1]!);
    expect(radiiPx[1]!).toBeLessThan(radiiPx[2]!);
    expect(radiiPx[2]!).toBeLessThan(radiiPx[3]!);

    const young = pulsarWebFromCompact(
      { star: { kind: 'neutron star', pole: 2e6, belt: 1.5e6, field: 3.8e12, lean: 0.9, leanAt: 0.5, caps: [] }, seed: 1, day: 0.033, mass: 1.4 * solarMassKg, axes: [...AXES], still: [...AXES], since: 0n },
      1e-6,
      0n,
    );
    expect(young).toBeDefined();
    expect(young!.count).toBeGreaterThanOrEqual(105);

    const old = pulsarWebFromCompact(
      { star: { kind: 'neutron star', pole: 2e5, belt: 1.5e5, field: 1e11, lean: 0.9, leanAt: 0.5, caps: [] }, seed: 1, day: 1.5, mass: 1.4 * solarMassKg, axes: [...AXES], still: [...AXES], since: 0n },
      0.1,
      0n,
    );
    expect(old).toBeUndefined();
  });
});
