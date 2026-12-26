import { beforeAll, describe, expect, it } from 'vitest';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { convert, convertVector } from '../../src/core/frames';
import { USUAL_UNIVERSE } from '../../src/names/universe';
import { numberOf, readNumber } from '../../src/names/number';
import { openCatalogue, keyOf, NOW } from '../../src/universe/catalogue';
import { ETA_NOW } from '../../src/universe/cosmology';
import { UniverseClock } from '../../src/universe/clock';
import { FarStars } from '../../src/search/far';
import { specOf } from '../../src/search/find';
import { galaxyScene } from '../../src/session/galaxy-scene';
import { StarSystemHost } from '../../src/session/star-system';
import { ensureParamDefaults, makeDefaultObs } from '../../src/session/defaults';
import { drawnSeed } from '../../src/universe/address';
import { makeSystem } from '../../src/universe/systems/make';
import { livingPlanet } from '../../src/kinds/planet/living/of-body';
import { wet } from '../../src/kinds/planet/living/record';
import { grows, world, groundHeight } from '../../src/kinds/planet/land/relief';
import { systemFrames, type BodyScene } from '../../src/engine/body/scene';
import { flightFrames } from '../../src/universe/scene-frames';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import { SCENE_RD } from '../../src/core/dynamics-units';
import { faceOf } from '../../src/core/cube';
import { tree } from '../../src/kinds/tree/index';
import { herb } from '../../src/kinds/herb/index';
import { CELL, treesIn } from '../../src/kinds/tree/sown';
import { fieldsWith, groundOfCell } from '../../src/engine/fields/near';
import { cellLevel, placeContext, type NearGround } from '../../src/engine/place';
import type { Cell } from '../../src/engine/kind';
import type { ProceduralGalaxyParams } from '../../src/makers/galaxy/types';
import {
  UNIVERSE_PLACES,
  drawnResolution,
  findPlace,
  fpsSummary,
  stillLoading,
} from '../../src/app/bench/places';
import {
  BENCH_FLIGHT_POSES,
  BENCH_HOLD_POSES,
  BENCH_REVERSE_POSES,
  loadUniversePlace,
  placeTrajectory,
  type PlaceSession,
} from '../../src/app/bench/load-place';
import { SCENES as BENCH_SCENES } from '../../src/app/bench/scenarios';
import { SCENES as MEASURE_SCENES, cameraAt } from '../../src/app/measure/scenes';

/** Real StarSystemHost-backed PlaceSession with no GPU required. */
function makeSessionHost(): PlaceSession & { bodies: BodyScene | null } {
  const params = ensureParamDefaults({} as ProceduralGalaxyParams);
  const camera: CameraState = defaultCamera(1280, 720);
  const obs = makeDefaultObs();
  const clock = new UniverseClock();
  let systemOf: BodyScene | null = null;
  let sysFrames: ReturnType<typeof systemFrames> | undefined;

  const host: PlaceSession & {
    bodies: BodyScene | null;
    renderer: { bodies: BodyScene | null; prepareBodies(): void; getStructureAnchors(): never[]; structure: null };
    showSystem(scene: BodyScene, shown: boolean): void;
  } = {
    params,
    camera,
    obs,
    qualityTier: 'desktop_96k',
    clock,
    bodies: null,
    starSystem: null as unknown as StarSystemHost,
    renderer: {
      bodies: null,
      prepareBodies() {},
      getStructureAnchors: () => [],
      structure: null,
    },
    showSystem(scene: BodyScene, shown: boolean) {
      host.bodies = shown ? scene : null;
      host.renderer.bodies = host.bodies;
      systemOf = scene;
      sysFrames = systemFrames(scene);
    },
    setBodies(scene: BodyScene | null) {
      host.bodies = scene;
      host.renderer.bodies = scene;
      systemOf = scene;
      sysFrames = scene ? systemFrames(scene) : undefined;
    },
    setObs(patch) { Object.assign(host.obs, patch); },
    setCamera(patch) { Object.assign(host.camera, patch); },
    markModelDirty() {},
    markDirty() {},
    flightFrames() {
      if (systemOf) sysFrames = systemFrames(systemOf);
      return flightFrames(galaxyScale(host.params), sysFrames);
    },
  };
  host.starSystem = new StarSystemHost(host as never);
  return host;
}

const unit = (v: readonly number[]): [number, number, number] => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

describe('one universe benchmark places (seed 1)', () => {
  let sky: ReturnType<typeof openCatalogue>;
  let far: FarStars;

  beforeAll(() => {
    sky = openCatalogue({ seed: USUAL_UNIVERSE });
    far = new FarStars(sky, USUAL_UNIVERSE);
  }, 60000);

  it('uses the same eight real places in both page and tool benchmarks with no old scenes', () => {
    const expectedIds = ['disc', 'galaxy', 'cluster', 'merger', 'system', 'planet', 'ground', 'plants'];
    expect(UNIVERSE_PLACES.map(p => p.id)).toEqual(expectedIds);
    expect(BENCH_SCENES.map(s => s.id)).toEqual(expectedIds);
    expect(MEASURE_SCENES.map(s => s.id)).toEqual(expectedIds);

    for (const oldId of ['triple', 'antennae', 'minor', 'several', 'sun', 'arm', 'i60', 'nebula', 'hole']) {
      expect(() => findPlace(oldId)).toThrow();
    }
    for (const p of UNIVERSE_PLACES) {
      expect(p.seed).toBe(USUAL_UNIVERSE);
      expect(p.number).toBe(numberOf(p.where));
      const parsed = readNumber(p.number);
      expect('wrong' in parsed, `${p.id}: ${p.number}`).toBe(false);
    }
  });

  it('disc: exists in seed 1 as a spiral disc and loads inside its disc', async () => {
    const p = findPlace('disc');
    const r = sky.recordNow(p.where.galaxy, ETA_NOW);
    expect(['spiral', 'barred spiral']).toContain(r.galaxy.kind);
    expect(r.galaxy.bulge).toBeLessThan(0.5);

    const session = makeSessionHost();
    const loaded = await loadUniversePlace(session, p, { sky });
    expect(session.obs.enableDeepField).toBe(true);
    expect(session.obs).not.toHaveProperty('universeSky');
    expect(session.obs.universeAt).toBe(keyOf(p.where.galaxy));
    expect(loaded.start.mode).toBe('fly');
    const [x, y, z] = loaded.start.flyPos!;
    const radial = Math.hypot(x, y);
    expect(radial).toBeGreaterThan(SCENE_RD);
    expect(radial).toBeLessThan(3 * SCENE_RD);
    expect(Math.abs(z)).toBeLessThan(0.05);
  });

  it('galaxy: exists in seed 1 as an isolated spiral and loads outside it', async () => {
    const p = findPlace('galaxy');
    const r = sky.recordNow(p.where.galaxy, ETA_NOW);
    expect(['spiral', 'barred spiral']).toContain(r.galaxy.kind);
    const largeNear = sky.around(r.place, 4, NOW, 1e11);
    let largeCount = 0;
    for (let i = 0; i < largeNear.count; i++) {
      const addr = {
        level: largeNear.address[7 * i]!,
        cell: [largeNear.address[7 * i + 1]!, largeNear.address[7 * i + 2]!, largeNear.address[7 * i + 3]!] as [number, number, number],
        path: [...largeNear.address.subarray(7 * i + 4, 7 * i + 7)].filter(v => v >= 0),
      };
      if (sky.recordNow(addr, largeNear.eta[i]!).galaxy.stars > 2e10) largeCount++;
    }
    expect(largeCount).toBe(1);

    const session = makeSessionHost();
    const loaded = await loadUniversePlace(session, p, { sky });
    expect(loaded.start.mode).toBe('orbit');
    expect(loaded.to.azDeg).not.toBe(loaded.start.azDeg);
  });

  it('cluster: exists in seed 1 as a rich cluster with many real galaxies in view', async () => {
    const p = findPlace('cluster');
    const r = sky.recordNow(p.where.galaxy, ETA_NOW);
    expect(Math.log10(r.galaxy.host)).toBeGreaterThanOrEqual(14.5);
    const neighbours = sky.around(r.place, 2, NOW, 1e10);
    expect(neighbours.count).toBeGreaterThan(200);

    const session = makeSessionHost();
    const loaded = await loadUniversePlace(session, p, { sky });
    expect(loaded.start.mode).toBe('fly');
    expect(Math.hypot(...loaded.start.flyPos!)).toBeGreaterThan(10);
    expect(Math.hypot(...loaded.to.flyPos!)).toBeLessThan(Math.hypot(...loaded.start.flyPos!));
  });

  it('merger: exists in seed 1 as a real merging galaxy pair', async () => {
    const p = findPlace('merger');
    const r = sky.recordNow(p.where.galaxy, ETA_NOW);
    expect(r.galaxy.kind).toBe('merger');
    expect(r.galaxy.disturbed).toBeGreaterThan(0.35);
    const params = galaxyScene(r.galaxy, drawnSeed(USUAL_UNIVERSE, p.where.galaxy));
    expect(params.mergerActive).toBe(true);

    const session = makeSessionHost();
    const loaded = await loadUniversePlace(session, p, { sky });
    expect(session.params.mergerActive).toBe(true);
    expect(loaded.start.mode).toBe('orbit');
  });

  it('system: star exists in seed 1 with multiple planets and loads via StarSystemHost', async () => {
    const p = findPlace('system');
    const resolved = far.star(p.where.galaxy, p.where.star!.in!);
    expect(resolved).not.toBeNull();
    expect(resolved!.seed).toBe(p.where.star!.seed);

    const sys = makeSystem(specOf(resolved!));
    expect(sys.bodies.filter(b => b.kind === 'star').length).toBeGreaterThanOrEqual(1);
    expect(sys.bodies.filter(b => b.kind === 'planet').length).toBeGreaterThanOrEqual(3);

    const session = makeSessionHost();
    const loaded = await loadUniversePlace(session, p, { sky });
    expect(session.starSystem.system?.spec.seed).toBe(resolved!.seed);
    expect(session.starSystem.scene?.spheres.length).toBeGreaterThanOrEqual(4);
    expect(loaded.start.place?.at.frame.id).toContain(`system-${resolved!.seed}`);
  });

  it('planet: ocean world exists in seed 1 and loads in sunlit orbit over it', async () => {
    const p = findPlace('planet');
    const resolved = far.star(p.where.galaxy, p.where.star!.in!);
    expect(resolved?.seed).toBe(p.where.star!.seed);

    const session = makeSessionHost();
    const loaded = await loadUniversePlace(session, p, { sky });
    const scene = session.starSystem.scene!;
    const sun = scene.spheres.find(s => s.id === 'A')!;
    const ball = scene.spheres.find(s => s.id === p.where.body)!;
    expect(ball).toBeDefined();
    expect(ball.planet).toBeDefined();
    expect(ball.air).toBeDefined();

    // Camera stands in orbit over the sunlit hemisphere.
    const camInSys = convert(loaded.start.place!.at, session.starSystem.frame!).offset;
    const rel = [camInSys[0] - ball.position[0], camInSys[1] - ball.position[1], camInSys[2] - ball.position[2]];
    const alt = Math.hypot(...rel) - ball.radiusM;
    expect(alt).toBeGreaterThan(ball.radiusM);
    expect(alt).toBeLessThan(3 * ball.radiusM);
    const sunDir = unit([sun.position[0] - ball.position[0], sun.position[1] - ball.position[1], sun.position[2] - ball.position[2]]);
    expect(dot(unit(rel), sunDir)).toBeGreaterThan(0.4);
  });

  it('ground: rocky world exists in seed 1 and loads a sunlit low flight over procedural ground', async () => {
    const p = findPlace('ground');
    const resolved = far.star(p.where.galaxy, p.where.star!.in!);
    expect(resolved?.seed).toBe(p.where.star!.seed);

    const session = makeSessionHost();
    const loaded = await loadUniversePlace(session, p, { sky });
    const scene = session.starSystem.scene!;
    const sun = scene.spheres.find(s => s.id === 'A')!;
    const ball = scene.spheres.find(s => s.id === p.where.body)!;
    expect(ball.land).toBeDefined();

    const frames = session.flightFrames();
    const solid = frames.solid!.find(s => s.frame.id.endsWith(`/${p.where.body}`))!;
    const w = world(ball.land!, ball.radiusM);
    const gh = groundHeight(w, 6);

    const startGround = convert(loaded.start.place!.at, solid.ground).offset;
    const endGround = convert(loaded.to.place!.at, solid.ground).offset;
    const startDir = unit(startGround);
    const startAlt = Math.hypot(...startGround) - ball.radiusM - gh(startDir);
    expect(startAlt).toBeGreaterThan(100);
    expect(startAlt).toBeLessThan(250);
    // Flight travels ~1200 m over the terrain.
    const dist = Math.hypot(endGround[0] - startGround[0], endGround[1] - startGround[1], endGround[2] - startGround[2]);
    expect(dist).toBeGreaterThan(900);
    expect(dist).toBeLessThan(1500);

    // Sunlit terrain at clock = 0n.
    const sunDirSys = unit([sun.position[0] - ball.position[0], sun.position[1] - ball.position[1], sun.position[2] - ball.position[2]]);
    const sunDirGround = unit(convertVector(sunDirSys, session.starSystem.frame!, solid.ground));
    expect(dot(startDir, sunDirGround)).toBeGreaterThan(0.45);
  });

  it('plants: living world exists in seed 1 with real trees & herbs and loads at eye height among them', async () => {
    const p = findPlace('plants');
    const resolved = far.star(p.where.galaxy, p.where.star!.in!);
    expect(resolved?.seed).toBe(p.where.star!.seed);

    const sys = makeSystem(specOf(resolved!));
    const body = sys.bodies.find(b => b.id === p.where.body)!;
    const lp = livingPlanet(sys, body);
    expect(wet(lp)).toBe(true);
    expect(lp.gases.o2 ?? 0).toBeGreaterThan(0.02);

    const session = makeSessionHost();
    const loaded = await loadUniversePlace(session, p, { sky });
    const scene = session.starSystem.scene!;
    const sun = scene.spheres.find(s => s.id === 'A')!;
    const ball = scene.spheres.find(s => s.id === p.where.body)!;
    expect(grows(ball.land)).toBe(true);
    expect(tree.wanted!(scene as never)).not.toBeNull();
    expect(herb.wanted!(scene as never)).not.toBeNull();

    const frames = session.flightFrames();
    const solid = frames.solid!.find(s => s.frame.id.endsWith(`/${p.where.body}`))!;
    const startGround = convert(loaded.start.place!.at, solid.ground).offset;
    const dir = unit(startGround);

    // Sunlit spot at clock = 0n.
    const sunDirSys = unit([sun.position[0] - ball.position[0], sun.position[1] - ball.position[1], sun.position[2] - ball.position[2]]);
    const sunDirGround = unit(convertVector(sunDirSys, session.starSystem.frame!, solid.ground));
    expect(dot(dir, sunDirGround)).toBeGreaterThan(0.45);

    // Real trees actually grow in the cell around the camera.
    const lv = cellLevel(ball.radiusM, CELL), n = 2 ** lv, a = faceOf(dir);
    const cell: Cell = { frame: solid.ground.id, level: lv, at: [a.face, Math.floor((a.u + 1) / 2 * n), Math.floor((a.v + 1) / 2 * n)] };
    const ng: NearGround = { body: ball.id, frame: solid.ground.id, radiusM: ball.radiusM, gravity: ball.gravity ?? 9.8, seed: lp.seed, eyeM: [0, 0, 0], land: ball.land };
    const fields = fieldsWith([tree], groundOfCell(ng.land, ball.radiusM, cell));
    const ctx = placeContext(tree, cell, ng, fields, { amount: 1, sorts: 'oak' });
    const standingTrees = [...treesIn(ctx, cell)];
    expect(standingTrees.length).toBeGreaterThanOrEqual(20);

    // Eye height is ~1.7 m above the local ground height and walks ~8 m.
    const localGround = fields.at('land.height', { body: ball.id, dir, radiusM: ball.radiusM });
    const eyeHeight = Math.hypot(...startGround) - ball.radiusM - localGround;
    expect(eyeHeight).toBeGreaterThan(0.5);
    expect(eyeHeight).toBeLessThan(4.5);
    const endGround = convert(loaded.to.place!.at, solid.ground).offset;
    const walk = Math.hypot(endGround[0] - startGround[0], endGround[1] - startGround[1], endGround[2] - startGround[2]);
    expect(walk).toBeGreaterThan(5);
    expect(walk).toBeLessThan(15);
  }, 120000);

  it('builds deterministic camera paths for every place in both bench and measure runners', async () => {
    const session = makeSessionHost();
    for (const p of UNIVERSE_PLACES) {
      const loaded = await loadUniversePlace(session, p, { sky });
      const seq = placeTrajectory(loaded, 1280, 720);
      expect(seq, p.id).toHaveLength(BENCH_FLIGHT_POSES + BENCH_HOLD_POSES + BENCH_REVERSE_POSES);
      expect(JSON.stringify(seq[0]!.pose), p.id).not.toBe(JSON.stringify(seq[BENCH_FLIGHT_POSES - 1]!.pose));
      // Measure's cameraAt('travel', ...) produces the exact same pose deterministically.
      const m0 = cameraAt('travel', 0, loaded.start, loaded.to, loaded.cut, 60, t => loaded.at(t));
      const m1 = cameraAt('travel', 59, loaded.start, loaded.to, loaded.cut, 60, t => loaded.at(t));
      expect(JSON.stringify(m0), p.id).not.toBe(JSON.stringify(m1));
      expect(cameraAt('travel', 25, loaded.start, loaded.to, loaded.cut, 60, t => loaded.at(t))).toEqual(
        cameraAt('travel', 25, loaded.start, loaded.to, loaded.cut, 60, t => loaded.at(t)),
      );
    }
  }, 120000);
});

describe('benchmark result metrics (fps, drawn resolution, still loading)', () => {
  it('computes median and worst hundredth pictures a second', () => {
    // 100 frames: 99 at 16 ms (62.5 fps) and 1 slow spike at 50 ms (20 fps).
    const frames = [...Array<number>(99).fill(16), 50];
    expect(fpsSummary(frames)).toEqual({ median: 62.5, worstHundredth: 20 });
    // 200 frames: worst hundredth is mean of slowest 2 frames (40 and 60 -> 50 ms -> 20 fps).
    const twoHundred = [...Array<number>(198).fill(10), 40, 60];
    expect(fpsSummary(twoHundred)).toEqual({ median: 100, worstHundredth: 20 });
    expect(fpsSummary([])).toEqual({ median: null, worstHundredth: null });
  });

  it('reads resolution really drawn from gpu.shown, renderScale, or canvas', () => {
    expect(drawnResolution({
      camera: { width: 3024, height: 1890 },
      renderer: { gpu: { shown: { width: 1512, height: 945 } }, telemetry: { renderScale: 0.5 } },
    }, { width: 3024, height: 1890 })).toEqual({ width: 1512, height: 945 });

    expect(drawnResolution({
      camera: { width: 1920, height: 1080 },
      renderer: { telemetry: { renderScale: 0.75 } },
    })).toEqual({ width: 1440, height: 810 });

    expect(drawnResolution({
      camera: { width: 1920, height: 1080 },
      renderer: {},
    }, { width: 1280, height: 720 })).toEqual({ width: 1280, height: 720 });
  });

  it('reports every engine part still loading and empty when settled', () => {
    expect(stillLoading({ lastTelemetry: null })).toEqual([]);
    expect(stillLoading({
      lastTelemetry: {
        held: true,
        dustAccumulating: true,
        opticsPending: true,
        unfinished: true,
        hierarchy: { spawnsThisFrame: 12 } as never,
      } as never,
      universe: { ready: true, depth: 18 },
      flightFrames: () => ({ solid: [{ waits: true }] }) as never,
    })).toEqual(['shaders', 'dust', 'stars', 'optics', 'surface', 'ground', 'catalogue']);
  });
});
