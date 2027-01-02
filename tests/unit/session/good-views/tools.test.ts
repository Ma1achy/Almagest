import { describe, expect, it, vi } from 'vitest';
import { clamp, dot, PI, unit } from '../../../../src/core/math/vec';
import type { Frame, Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../src/core/result';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../src/engine/render/frame/choice';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import type { Ground } from '../../../../src/kinds/land/planet/land/ground/gives';
import type { LightOf } from '../../../../src/makers/shared/light/gives';
import { goodViewsDoctor } from '../../../../src/session/good-views/doctor';
import { goodViewsFace } from '../../../../src/session/good-views/face';
import { goodViewFields } from '../../../../src/session/good-views/field';
import goodViewsPlug from '../../../../src/session/good-views/plug';
import { goodViewsVerb } from '../../../../src/session/good-views/verb';
import { goodViewsWorld } from '../../../../src/session/good-views/world';
import type { Plug, VerbAsk, Visit } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import { parse } from '../../../../src/ui/verbs.mjs';
import type { Answer, Face, FaceName, Faces, Take } from '../../../../src/universe/address/faces';
import { placeKey } from '../../../../src/universe/address/place-key';
import { NONE } from '../../../../src/universe/common';
import { steps } from '../../../../src/universe/time/clock';

const WORLD = placeKey({ galaxy: '10/263/248/270/0', star: [0, 0, 0, 0, 24222], body: 'C5' });
const STAR_ONLY = placeKey({ galaxy: '10/263/248/270/0', star: [0, 0, 0, 0, 24222] });
const RADIUS_M = 6_371_000;
const BASE_MOMENT = steps(36_000);

function syntheticGround(): Ground {
  const heightOf = (d: Vec3): number => {
    const lat = Math.asin(clamp(d[2], -1, 1));
    const lon = Math.atan2(d[1], d[0]);
    return 450 + 680 * Math.sin(lon * 7) * Math.cos(lat * 5) + 220 * Math.cos(lon * 19 + lat * 13);
  };
  return {
    radiusM: RADIUS_M,
    at({ direction }): Answer<ReturnType<Ground['at']> extends Answer<infer T> ? T : never> {
      const d = unit(direction);
      const h = heightOf(d);
      const eps = 1e-4;
      const hx = heightOf(unit([d[0] + eps, d[1], d[2]]));
      const hy = heightOf(unit([d[0], d[1] + eps, d[2]]));
      const hz = heightOf(unit([d[0], d[1], d[2] + eps]));
      const grad: Vec3 = [(hx - h) / (eps * RADIUS_M), (hy - h) / (eps * RADIUS_M), (hz - h) / (eps * RADIUS_M)];
      const tang = [grad[0] - dot(grad, d) * d[0], grad[1] - dot(grad, d) * d[1], grad[2] - dot(grad, d) * d[2]] as Vec3;
      const normal = unit([d[0] - tang[0], d[1] - tang[1], d[2] - tang[2]]);
      return succeeded({
        reliefM: h,
        figureRiseM: 0,
        normal,
        rockId: 'granite',
        looseM: 0.2,
        incisionM: Math.max(0, 60 * Math.sin(d[0] * 17)),
      });
    },
  };
}

function syntheticLightFace(): Face<LightOf> {
  return {
    async of(asked): Promise<Answer<LightOf>> {
      const phase = (Number(asked.moment >> 32n) / 86_400) * 2 * PI;
      const sun = unit([Math.cos(phase), Math.sin(phase), 0.35]);
      const light: LightOf = {
        incident({ direction }) {
          const d = unit(direction);
          const elev = dot(sun, d);
          const direct = Math.max(0, elev);
          return succeeded({
            sun,
            angularRadiusRad: 0.00465,
            directNmgy: [direct * 1.3, direct * 1.0, direct * 0.85],
            skyNmgy: [0.15, 0.18, 0.24],
            shadow: elev > 0 ? 0 : 1,
            path: { transmission: [0.85, 0.82, 0.78], scatteredNmgySr: [0.02, 0.03, 0.05] },
          });
        },
        gives: () => failed({ kind: 'part-not-in-yet', what: 'gives' }),
        takes: () => failed({ kind: 'part-not-in-yet', what: 'takes' }),
        sources: () => succeeded({
          observerPositionM: [RADIUS_M, 0, 0],
          moment: asked.moment,
          band: { id: 'visible', label: 'Visible', nuLoHz: 4e14, nuHiHz: 7.9e14, umLo: 0.38, umHi: 0.75, evLo: 1.65, evHi: 3.26 },
          strong: [],
          hidden: [],
          background: { countMerged: 0, totalIrradianceWm2: 0, spectralFluxWm2Hz: 0, netFluxVectorWm2: [0, 0, 0], meanDirection: null, anisotropy: 0, skyDiffuseWm2: 0 },
          totalIrradianceWm2: 0,
        }),
        at: () => succeeded(light),
      };
      return succeeded(light);
    },
  };
}

function makeTake(map: Partial<{ [K in FaceName]: Faces[K] }>): Take {
  return async <F extends FaceName>(face: F) => {
    const found = map[face];
    return found ? succeeded(found) : failed({ kind: 'not-in-yet', face, asker: 'good-views' });
  };
}

function makeFullTestTake(): Take {
  const synth: Plug = {
    id: 'synth-world',
    name: 'Synthetic test world',
    ticket: 'test',
    gives: {
      ground: { open: async () => ({ of: async () => succeeded(syntheticGround()) }) },
      light: { open: async () => syntheticLightFace() },
      weather: { open: async () => ({ of: async asked => failed({ kind: 'nothing-there', address: asked.address, what: 'an atmosphere' }) }) },
      waters: { open: async () => ({ of: async asked => failed({ kind: 'nothing-there', address: asked.address, what: 'surface water' }) }) },
      things: { open: async () => ({ of: async () => succeeded({ near: () => succeeded([]), solids: () => succeeded([]), ground: syntheticGround() }) }) },
      ages: { open: async () => ({ of: async () => succeeded({ phase: 'living', stage: 'rock', ageGyr: 4.5, born: 0n, changes: [] }) }) },
    },
  };
  return facesFor([synth, goodViewsPlug], { seed: 7, how: NONE })(goodViewsPlug);
}

describe('good-views face, field, verb, doctor, and overlay', () => {
  it('returns not-in-yet when ground is absent and records missing optional faces without fabricating light', async () => {
    const missingGround = goodViewsFace(makeTake({}), { seed: 7, how: NONE });
    const groundFail = await missingGround.of({ address: WORLD, moment: BASE_MOMENT });
    expect(groundFail).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'ground' } });

    const onlyGround = goodViewsFace(
      makeTake({ ground: { of: async () => succeeded(syntheticGround()) } }),
      { seed: 7, how: NONE },
    );
    const nonBody = await onlyGround.of({ address: STAR_ONLY, moment: BASE_MOMENT });
    expect(nonBody).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });

    const opened = await onlyGround.of({ address: WORLD, moment: BASE_MOMENT });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.value.unavailable.map(u => u.face)).toContain('light');
    const offers = await opened.value.offers({ most: 4 });
    expect(offers.ok).toBe(true);
    if (!offers.ok) return;
    expect(offers.value).toHaveLength(4);
    for (const mark of offers.value) {
      expect(mark.score.light).toBeNull();
      expect(mark.hour.solarElevationDeg).toBeNull();
    }
  });

  it('answers all verb actions with units and never calls visit movement or mutation methods', async () => {
    const parsedCli = parse(['good-views', 'offers', WORLD, '--most', '5', '--at', '3600', '--span', '24']);
    expect(parsedCli.name).toBe('good-views');
    expect(parsedCli.args).toEqual(['offers', WORLD]);

    const lookSpy = vi.fn();
    const goSpy = vi.fn();
    const momentSpy = vi.fn();
    const changeSpy = vi.fn();
    const visit: Visit = {
      camera: () => defaultCamera(),
      look: lookSpy,
      go: goSpy,
      setMoment: momentSpy,
      change: changeSpy,
    };
    const take = makeFullTestTake();
    const baseAsk: Omit<VerbAsk, 'args' | 'flags'> = {
      seed: 7,
      how: NONE,
      moment: BASE_MOMENT,
      address: WORLD,
      take,
      visit,
    };

    const offersRes = await goodViewsVerb({ ...baseAsk, args: ['offers'], flags: { most: '5' } });
    expect(offersRes.ok).toBe(true);
    if (offersRes.ok) {
      const data = offersRes.value as { offers: readonly unknown[]; unavailable: readonly unknown[] };
      expect(data.offers).toHaveLength(5);
      expect(data.unavailable).toEqual([]);
    }

    const scoreRes = await goodViewsVerb({ ...baseAsk, args: ['score', WORLD, '15', '40'], flags: { bearing: '90', fov: '42' } });
    expect(scoreRes.ok).toBe(true);

    const whyRes = await goodViewsVerb({ ...baseAsk, args: ['why', WORLD, '15', '40'], flags: {} });
    expect(whyRes.ok).toBe(true);
    if (whyRes.ok) {
      const data = whyRes.value as { reason: string; causes: readonly unknown[] };
      expect(data.reason.length).toBeGreaterThan(10);
      expect(data.causes).toHaveLength(6);
    }

    const hoursRes = await goodViewsVerb({ ...baseAsk, args: ['hours', WORLD, '15', '40'], flags: { span: '24' } });
    expect(hoursRes.ok).toBe(true);
    if (hoursRes.ok) {
      const data = hoursRes.value as { readings: readonly unknown[] };
      expect(data.readings).toHaveLength(12);
    }

    const checkRes = await goodViewsVerb({ ...baseAsk, args: ['check'], flags: { most: '5' } });
    expect(checkRes.ok).toBe(true);
    if (checkRes.ok) {
      const data = checkRes.value as { movedVisitor: boolean; changedLight: boolean; offerCount: number };
      expect(data.movedVisitor).toBe(false);
      expect(data.changedLight).toBe(false);
      expect(data.offerCount).toBe(5);
    }

    const badAction = await goodViewsVerb({ ...baseAsk, args: ['move-eye'], flags: {} });
    expect(badAction).toMatchObject({ ok: false, error: { kind: 'usage' } });

    expect(lookSpy).not.toHaveBeenCalled();
    expect(goSpy).not.toHaveBeenCalled();
    expect(momentSpy).not.toHaveBeenCalled();
    expect(changeSpy).not.toHaveBeenCalled();
  });

  it('samples planet.goodView field through the good-views face', async () => {
    const field = goodViewFields[0]!;
    expect(field.id).toBe('planet.goodView');
    const take = makeFullTestTake();
    const sampler = await field.from!({ address: WORLD, moment: BASE_MOMENT }, take);
    expect(sampler.ok).toBe(true);
    if (!sampler.ok) return;
    const value = sampler.value({
      body: () => ({ radius: RADIUS_M }),
      point: { dir: [1, 0, 0], groundLevel: 6 },
    } as Parameters<typeof sampler.value>[0]);
    expect(typeof value).toBe('number');
    expect(value as number).toBeGreaterThanOrEqual(0);
    expect(value as number).toBeLessThanOrEqual(1);
  });

  it('reports doctor status cleanly for missing address, healthy world, and law failures', async () => {
    const take = makeFullTestTake();
    const noWorld = await goodViewsDoctor({ seed: 7, how: NONE, moment: BASE_MOMENT, address: null }, take);
    expect(noWorld.state).toBe('late');

    const healthy = await goodViewsDoctor({ seed: 7, how: NONE, moment: BASE_MOMENT, address: WORLD }, take);
    expect(healthy.state).toBe('healthy');

    const brokenTake: Take = async () => succeeded({
      of: async () => failed({ kind: 'outside-law', law: 'good-views', says: 'planted fault' }),
    } as never);
    const failing = await goodViewsDoctor({ seed: 7, how: NONE, moment: BASE_MOMENT, address: WORLD }, brokenTake);
    expect(failing.state).toBe('fails');
  });

  it('keeps zero cost when overlay is off and draws marks plus panel when good-views/marks is active', async () => {
    const takeSpy = vi.fn(makeFullTestTake());
    let listener: ((moved: readonly string[]) => void) | undefined;
    const baseTake = makeFullTestTake();
    const takeWithMoved: Take = async face => {
      const res = await takeSpy(face);
      if (face === 'good-views' && res.ok) {
        const inner = res.value;
        return succeeded({
          of: inner.of,
          moved: (hear: (moved: readonly string[]) => void) => {
            listener = hear;
            return () => { listener = undefined; };
          },
        } as typeof inner);
      }
      return res;
    };
    expect(baseTake).toBeDefined();

    const wake = vi.fn();
    const world = goodViewsWorld({ seed: 7, how: NONE, take: takeWithMoved, cause: () => 0, wake });
    expect(world.roots).toEqual([]);
    const groundFrame: Frame = {
      id: WORLD,
      kind: 'body',
      unitPc: 1 / 3.085677581491367e16,
      parent: null,
      cellSize: 1,
      cell: [0, 0, 0],
      offset: [0, 0, 0],
      rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      radius: RADIUS_M,
    };
    const offRequest: BareRequest = {
      address: WORLD,
      time: BASE_MOMENT,
      camera: defaultCamera(),
      frames: { scene: groundFrame, known: [groundFrame] },
      viewChanged: true,
      debug: { ...DEBUG },
    };
    world.begin!(offRequest);
    expect(takeSpy).not.toHaveBeenCalled();
    expect(world.late).toEqual([]);

    const onRequest: BareRequest = {
      ...offRequest,
      debug: { ...DEBUG, system: 'good-views/marks' },
    };
    world.begin!(onRequest);
    await vi.waitFor(() => { expect(world.late).toEqual([]); }, 10_000);
    expect(world.faults).toEqual([]);
    expect(world.about!(WORLD)).toBeDefined();

    const scene = new FlatScene({ '?': '###/#.#/###' });
    world.drawView!(scene, 'marks', onRequest);
    expect(scene.marks.count).toBeGreaterThan(0);
    expect(scene.lines.count).toBeGreaterThan(0);
    expect(scene.patches.count).toBeGreaterThan(0);

    listener?.([WORLD]);
    expect(wake).toHaveBeenCalled();
  });
});
