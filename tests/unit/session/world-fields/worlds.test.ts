import { beforeAll, describe, expect, it } from 'vitest';
import { CELLS, direction, nodeAt } from '../../../../src/core/math/cube';
import type { V3 } from '../../../../src/core/light/sunlight';
import { FlatScene } from '../../../../src/engine/debug-picture/scene';
import { worldFor } from '../../../../src/engine/fields/near';
import { surfaceOf } from '../../../../src/engine/worlds/system/index';
import { gasAt } from '../../../../src/kinds/planet/giants/profile';
import { crustCause } from '../../../../src/kinds/planet/living/ground/crust';
import { WORLDS, type Planet } from '../../../../src/kinds/planet/living/record';
import { sampleGasPatch, samplePatch, type Patch } from '../../../../src/kinds/planet/land/ground/patch';
import type { Land, World } from '../../../../src/kinds/planet/land/ground/relief';
import { drawCausePanel, formatCauseLines } from '../../../../src/session/inquiry/cause-panel';
import { causeChainAt } from '../../../../src/session/inquiry/causes';
import * as draw from '../../../../src/session/field/draw';
import { FieldPointer } from '../../../../src/session/field/pointer';
import { FieldScale } from '../../../../src/session/field/scale';
import { SIDE } from '../../../../src/session/bare/ground';
import { faceOf } from '../../../../src/core/math/cube';
import { defaultCamera } from '../../../../src/core/camera/state';
import { fieldsWith, groundOfCell } from '../../../../src/engine/fields/near';
import { causeLevel } from '../../../../src/kinds/planet/living/ground/causes';
import { growthOf } from '../../../../src/makers/flora/sites/grown';
import { fieldOf, readField } from '../../../../src/search/fields';
import { fieldPage } from '../../../../src/search/field/page';
import { fieldSite, type FieldHost } from '../../../../src/search/field/site';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import { GLYPHS } from '../../../../src/ui/drawing/dots';
import { makeSystem } from '../../../../src/universe/systems/make';
import { AU, EARTH_KG, EARTH_M, type Body, type StarSystem } from '../../../../src/universe/systems/record';

const SCALAR_FIELDS = [
  'heightM', 'slope', 'warmthK', 'rainMYear', 'craterAge',
  'plateSpeedMmYr', 'floorAgeMyr', 'volcanicHeatWm2',
  'waterDepthM', 'riverFlowM3S', 'ice', 'soil',
  'bands', 'windMS', 'cloudHeightKm',
] as const;

const CAT_FIELDS = ['plate', 'biome', 'life'] as const;

function assertPatchEqual(a: Patch, b: Patch, label: string) {
  expect(a.names, label).toEqual(b.names);
  expect(Array.from(a.shares), label + ' shares').toEqual(Array.from(b.shares));
  for (const k of SCALAR_FIELDS) {
    const va = a[k], vb = b[k];
    expect(!!va, `${label} ${k} presence`).toBe(!!vb);
    if (va && vb) {
      expect(va.length, `${label} ${k} len`).toBe(vb.length);
      for (let i = 0; i < va.length; i++) {
        if (Number.isNaN(va[i]!)) expect(Number.isNaN(vb[i]!), `${label} ${k}[${i}]`).toBe(true);
        else expect(va[i], `${label} ${k}[${i}]`).toBe(vb[i]);
      }
    }
  }
  for (const k of CAT_FIELDS) {
    const va = a[k], vb = b[k];
    expect(!!va, `${label} ${k} presence`).toBe(!!vb);
    if (va && vb) expect(Array.from(va), `${label} ${k}`).toEqual(Array.from(vb));
  }
}

function findMatchingFaceEdges(side: number) {
  const edges: { faceA: number; xA: number; yA: number; faceB: number; xB: number; yB: number; dir: V3 }[] = [];
  const step = CELLS / side;
  const pts: { face: number; x: number; y: number; d: V3 }[] = [];
  for (let face = 0; face < 6; face++) {
    for (let y = 0; y <= side; y++) for (let x = 0; x <= side; x++) {
      if (x !== 0 && x !== side && y !== 0 && y !== side) continue;
      pts.push({ face, x, y, d: direction(face, nodeAt(0, x * step), nodeAt(0, y * step)) });
    }
  }
  for (let a = 0; a < pts.length; a++) {
    for (let b = a + 1; b < pts.length; b++) {
      if (pts[a]!.face === pts[b]!.face) continue;
      const da = pts[a]!.d, db = pts[b]!.d;
      if (Math.hypot(da[0] - db[0], da[1] - db[1], da[2] - db[2]) < 1e-12) {
        edges.push({
          faceA: pts[a]!.face, xA: pts[a]!.x, yA: pts[a]!.y,
          faceB: pts[b]!.face, xB: pts[b]!.x, yB: pts[b]!.y,
          dir: da,
        });
      }
    }
  }
  return edges;
}

const FACE_EDGES = findMatchingFaceEdges(SIDE);

const SOLID = ['ground.height', 'ground.slope', 'ground.surfaceWarmth', 'ground.rain', 'ground.matter', 'ground.exposure',
  'planet.plate', 'planet.plates', 'planet.age', 'ground.volcanicHeat', 'ground.water', 'ground.riverFlow', 'ground.ice',
  'ground.loose', 'ground.biome', 'ground.life'];
const GAS = ['planet.bands', 'planet.gasWind', 'planet.gasWarmth', 'planet.cloudHeight'];

/** What the register asks of a host, for a body that is in no catalogue. */
function hostOf(system: StarSystem, body: Body, world?: World, planet?: Planet, land?: Land): FieldHost {
  const ground = (dir: V3, level = causeLevel(body.radius)) => {
    const { face, u, v } = faceOf(dir), side = 2 ** level, cell = (x: number) => Math.min(side - 1, Math.floor((x + 1) * side / 2));
    const made = groundOfCell(land, body.radius, { frame: body.id, level, at: [face, cell(u), cell(v)] });
    return { fields: fieldsWith([], made), point: { body: body.id, radiusM: body.radius, dir } };
  };
  return {
    address: { seed: 1, ticks: '0' }, system: () => system, body: () => body, world: () => world, living: () => world?.living,
    climate: () => world?.living?.globe.seasonal,
    planet: () => planet, land: () => land, plants: () => world?.living?.grown ? growthOf(world.living) : undefined,
    disc: () => undefined, ground,
  } as unknown as FieldHost;
}

/** One field on the six faces of a ball, drawn as the views draw it. */
function drawn(host: FieldHost, id: string, depthBar?: number) {
  const pages = [0, 1, 2, 3, 4, 5].map(face => fieldPage(host, id, { side: SIDE + 1, face, centre: { depthBar } }));
  const scale = new FieldScale(), scene = new FlatScene(GLYPHS), frame = scene.space(sceneFrame(1));
  const pointer = new FieldPointer(defaultCamera(640, 480), { scene: sceneFrame(1), known: [] } as never, 0n);
  for (const page of pages) scale.add(page);
  for (const page of pages) draw.face({ scene, frame, centre: [0, 0, 0], scale, pointer, name: id, unit: fieldOf(id).unit }, page, 1, 0);
  return { pages, scale, scene };
}

function fixtureWorlds(): { system: StarSystem; bodies: Record<string, Body> } {
  const base = makeSystem({ seed: 11, mass: 1, age: 4.6, metals: 0 });
  const sun = base.bodies.find(b => b.kind === 'star')!;
  const orbit = (au: number) => ({ a: au * AU, e: 0.01, inc: 0, node: 0, peri: 0, phase: 0 });
  const common = { kind: 'planet' as const, about: sun.id, temperature: 0, day: 86400, tilt: 0.35, lean: 0, turn: 0, locked: false };
  const bodies: Record<string, Body> = {
    sea: { ...common, id: 'sea', name: 'Ocean world', make: 'sea', orbit: orbit(1.0), mass: EARTH_KG, radius: EARTH_M, warmth: 288, air: 101325, seed: 501 },
    dry: { ...common, id: 'dry', name: 'Dry rock', make: 'rock', orbit: orbit(1.5), mass: 0.15 * EARTH_KG, radius: 0.55 * EARTH_M, warmth: 215, air: 700, seed: 502 },
    moon: { ...common, id: 'moon', name: 'Airless rock', make: 'rock', orbit: orbit(1.1), mass: 0.012 * EARTH_KG, radius: 1.74e6, warmth: 250, air: 0, seed: 503 },
    ice: { ...common, id: 'ice', name: 'Ice world', make: 'ice', orbit: orbit(4.5), mass: 0.08 * EARTH_KG, radius: 1.56e6, warmth: 110, air: 0, seed: 504 },
    cloud: { ...common, id: 'cloud', name: 'Cloud world', make: 'cloud', orbit: orbit(0.72), mass: 0.85 * EARTH_KG, radius: 6.05e6, warmth: 450, air: 2e6, seed: 505 },
    giant: { ...common, id: 'giant', name: 'Gas giant', make: 'giant', orbit: orbit(5.2), mass: 318 * EARTH_KG, radius: 7e7, warmth: 130, air: 0, seed: 506 },
    neptune: { ...common, id: 'neptune', name: 'Ice giant', make: 'neptune', orbit: orbit(20), mass: 17 * EARTH_KG, radius: 2.46e7, warmth: 72, air: 0, seed: 507 },
    soot: { ...common, kind: 'comet', id: 'soot', name: 'Soot comet', make: 'soot', orbit: orbit(3.0), mass: 3.6e15, radius: 12000, warmth: 180, air: 0, seed: 508 },
  };
  return { system: { ...base, bodies: [sun, ...Object.values(bodies)] }, bodies };
}

describe('all world kinds through the one register and patch sampler', () => {
  const { system, bodies } = fixtureWorlds();
  let crustedWorld: World;
  let crustedPlanet: Planet;

  beforeAll(() => {
    const base = { ...WORLDS.wet, seed: 5 } as Planet;
    crustedPlanet = { ...base, tectonics: crustCause(base) };
    const land: Land = { seed: crustedPlanet.seed, gravity: crustedPlanet.gravity, oldestGyr: 3.9, close: true, planet: crustedPlanet };
    crustedWorld = worldFor(land, EARTH_M);
  }, 120000);

  it('produces order-independent, seam-free patches across all 6 faces, levels, and poles for solid worlds', () => {
    const solidCases: { name: string; world: World; body: Body; has: string[]; lacks: string[] }[] = [
      { name: 'crusted ocean world', world: crustedWorld, body: bodies.sea!, has: ['ground.height', 'ground.slope', 'ground.surfaceWarmth', 'ground.matter', 'ground.loose', 'ground.biome', 'ground.life', 'ground.rain', 'planet.plate', 'planet.plates', 'planet.age', 'ground.volcanicHeat', 'ground.water', 'ground.riverFlow', 'ground.ice'], lacks: ['ground.exposure'] },
      { name: 'dry rock', world: worldFor(surfaceOf(system, bodies.dry!).land!, bodies.dry!.radius), body: bodies.dry!, has: ['ground.height', 'ground.slope', 'ground.surfaceWarmth', 'ground.matter', 'ground.loose', 'ground.biome', 'ground.life', 'ground.exposure'], lacks: ['ground.rain', 'planet.plate', 'planet.plates', 'ground.water', 'ground.riverFlow', 'planet.age'] },
      { name: 'airless moon', world: worldFor(surfaceOf(system, bodies.moon!).land!, bodies.moon!.radius), body: bodies.moon!, has: ['ground.height', 'ground.slope', 'ground.surfaceWarmth', 'ground.matter', 'ground.loose', 'ground.biome', 'ground.life', 'ground.exposure'], lacks: ['ground.rain', 'planet.plate', 'planet.plates', 'ground.water', 'ground.riverFlow'] },
      { name: 'ice world', world: worldFor(surfaceOf(system, bodies.ice!).land!, bodies.ice!.radius), body: bodies.ice!, has: ['ground.height', 'ground.slope', 'ground.surfaceWarmth', 'ground.matter', 'ground.loose', 'ground.biome', 'ground.life', 'ground.exposure', 'ground.ice'], lacks: ['ground.rain', 'planet.plate', 'planet.plates', 'ground.water', 'ground.riverFlow'] },
      { name: 'cloud/lava world', world: worldFor(surfaceOf(system, bodies.cloud!).land!, bodies.cloud!.radius), body: bodies.cloud!, has: ['ground.height', 'ground.slope', 'ground.surfaceWarmth', 'ground.matter', 'ground.loose', 'ground.biome', 'ground.life', 'ground.volcanicHeat'], lacks: ['ground.rain', 'planet.plate', 'planet.plates', 'ground.water', 'ground.riverFlow'] },
      { name: 'soot comet', world: worldFor(surfaceOf(system, bodies.soot!).land!, bodies.soot!.radius), body: bodies.soot!, has: ['ground.height', 'ground.slope', 'ground.surfaceWarmth', 'ground.matter', 'ground.loose', 'ground.biome', 'ground.life', 'ground.exposure'], lacks: ['ground.rain', 'planet.plate', 'planet.plates', 'ground.water', 'ground.riverFlow'] },
    ];

    for (const { name, world, body, has, lacks } of solidCases) {
      // 1. Order independence across faces
      const forward = [0, 1, 2, 3, 4, 5].map(face => samplePatch(world, { face, level: 0, i: 0, j: 0 }, SIDE));
      const reverse = [5, 4, 3, 2, 1, 0].map(face => samplePatch(world, { face, level: 0, i: 0, j: 0 }, SIDE)).reverse();
      for (let f = 0; f < 6; f++) assertPatchEqual(forward[f]!, reverse[f]!, `${name} face ${f}`);

      // Every non-optional number is finite (floorAgeMyr may be NaN on continents)
      for (let f = 0; f < 6; f++) {
        const p = forward[f]!;
        for (let i = 0; i < p.shares.length; i++) expect(Number.isFinite(p.shares[i]!), `${name} shares`).toBe(true);
        for (const k of SCALAR_FIELDS) {
          if (k === 'floorAgeMyr') continue;
          const arr = p[k];
          if (arr) for (let i = 0; i < arr.length; i++) expect(Number.isFinite(arr[i]!), `${name} ${k}`).toBe(true);
        }
        // Small bodies never dip below centre
        for (let i = 0; i < p.heightM.length; i++) expect(world.radiusM + p.heightM[i]!, `${name} positive radius`).toBeGreaterThan(0);
      }

      // 2. The register has a value where the world has one, and none where it has not; on ground, the patches' own.
      const land = world.living ? { seed: crustedPlanet.seed, gravity: crustedPlanet.gravity, oldestGyr: 3.9, close: true, planet: crustedPlanet } : surfaceOf(system, body).land!;
      const host = hostOf(system, { ...body, radius: world.radiusM }, world, world.living?.planet, land);
      const at = [0, 1, 2, 3, 4, 5].flatMap(face => [0, 1, 2, 3, 4].map(k => fieldSite(host, { dir: direction(face, k / 3 - .6, .7 - k / 2.9), groundLevel: 0 })));
      const valued = (id: string) => at.some(site => readField(fieldOf(id), site) !== null);
      for (const id of has) expect(valued(id), `${name} ${id}`).toBe(true);
      for (const id of [...lacks, ...GAS]) expect(valued(id), `${name} ${id}`).toBe(false);
      for (let n = 1; n < SIDE; n++) {
        const site = fieldSite(host, { dir: direction(0, nodeAt(0, n * CELLS / SIDE), nodeAt(0, n * CELLS / SIDE)), groundLevel: 0 });
        const i = n * (SIDE + 1) + n, p = forward[0]!;
        expect(readField(fieldOf('ground.surfaceWarmth'), site) as number, `${name} warmth at a node`).toBeCloseTo(p.warmthK![i]!, 3);
        expect(readField(fieldOf('ground.loose'), site) as number, `${name} loose at a node`).toBeCloseTo(p.soil![i]!, 3);
        // The patches hand the law of what lies there their own spacing, the register the level's: the names agree, not always the largest.
        const mix = fieldOf('ground.matter').mix!(site)!;
        expect(mix.names).toEqual(p.names);
        expect(mix.names).toContain(readField(fieldOf('ground.matter'), site));
      }

      // 3. No seam between the 6 faces
      for (const e of FACE_EDGES) {
        const pA = forward[e.faceA]!, pB = forward[e.faceB]!;
        const iA = e.yA * (SIDE + 1) + e.xA, iB = e.yB * (SIDE + 1) + e.xB;
        expect(pA.heightM[iA]!, `${name} height face ${e.faceA}/${e.faceB}`).toBeCloseTo(pB.heightM[iB]!, 3);
        expect(pA.warmthK![iA]!, `${name} warmth face ${e.faceA}/${e.faceB}`).toBeCloseTo(pB.warmthK![iB]!, 2);
        if (pA.rainMYear) expect(pA.rainMYear[iA]!, `${name} rain face seam`).toBeCloseTo(pB.rainMYear![iB]!, 3);
        if (pA.volcanicHeatWm2) expect(pA.volcanicHeatWm2[iA]!, `${name} heat face seam`).toBeCloseTo(pB.volcanicHeatWm2![iB]!, 2);
        if (pA.waterDepthM) expect(pA.waterDepthM[iA]!, `${name} water face seam`).toBeCloseTo(pB.waterDepthM![iB]!, 3);
        if (pA.riverFlowM3S) expect(pA.riverFlowM3S[iA]!, `${name} river face seam`).toBeCloseTo(pB.riverFlowM3S![iB]!, 3);
        if (pA.plate) expect(pA.plate[iA]!, `${name} plate face seam`).toBe(pB.plate![iB]!);
        if (pA.plateSpeedMmYr) expect(pA.plateSpeedMmYr[iA]!, `${name} plateSpeed face seam`).toBeCloseTo(pB.plateSpeedMmYr![iB]!, 3);
        if (pA.ice) expect(pA.ice[iA]!, `${name} ice face seam`).toBeCloseTo(pB.ice![iB]!, 3);
        if (pA.craterAge) expect(pA.craterAge[iA]!, `${name} craterAge face seam`).toBeCloseTo(pB.craterAge![iB]!, 3);
      }

      // 4. Continuity between level 0 and level 1 child patch at shared nodes
      const child = samplePatch(world, { face: 0, level: 1, i: 0, j: 0 }, SIDE);
      // Node (x=0, y=0) and (x=2, y=2) on level 0 match (x=0, y=0) and (x=4, y=4) on level 1 (i=0,j=0)
      for (const [lx0, ly0, lx1, ly1] of [[0, 0, 0, 0], [2, 2, 4, 4]] as const) {
        const i0 = ly0 * (SIDE + 1) + lx0, i1 = ly1 * (SIDE + 1) + lx1;
        expect(Math.abs(forward[0]!.warmthK![i0]! - child.warmthK![i1]!), `${name} level warmth`).toBeLessThan(15);
        if (forward[0]!.plate) expect(forward[0]!.plate[i0], `${name} level plate`).toBe(child.plate![i1]);
        if (forward[0]!.plateSpeedMmYr) expect(forward[0]!.plateSpeedMmYr[i0]!, `${name} level plateSpeed`).toBeCloseTo(child.plateSpeedMmYr![i1]!, 3);
      }

      // 5. Pole continuity (face 4 centre = north pole [0,0,1], face 5 centre = south pole [0,0,-1])
      for (const poleFace of [4, 5]) {
        const mid = (SIDE / 2) * (SIDE + 1) + (SIDE / 2);
        const p = forward[poleFace]!;
        expect(Number.isFinite(p.heightM[mid]!)).toBe(true);
        expect(Number.isFinite(p.slope![mid]!)).toBe(true);
        expect(Number.isFinite(p.warmthK![mid]!)).toBe(true);
      }

      // 6. A ball's own field carries its range, a kind its names, a plate the way it moves.
      if (world.living) {
        const plates = drawn(host, 'planet.plate'), speed = drawn(host, 'planet.plates');
        expect(plates.scale.labels.length, 'a colour a plate').toBeGreaterThan(1);
        expect(speed.scale.high).toBeGreaterThan(speed.scale.low);
        for (const { scale, scene } of [plates, speed]) {
          expect(scale.fastest).toBeGreaterThan(0);
          expect(scene.lines.count).toBeGreaterThan(6);
        }
        expect(drawn(host, 'planet.age').scene.lines.count).toBe(0);
      }
    }
  }, 60000);

  it('produces order-independent, seam-free depth-selectable patches for gas giants and ice giants', () => {
    for (const id of ['giant', 'neptune'] as const) {
      const b = bodies[id]!;
      const planet = surfaceOf(system, b).planet!;
      expect(planet.giant).toBe(true);

      const shallow = [0, 1, 2, 3, 4, 5].map(face => sampleGasPatch(planet, b.radius, { face, level: 0, i: 0, j: 0 }, SIDE, 0.2));
      const deep = [0, 1, 2, 3, 4, 5].map(face => sampleGasPatch(planet, b.radius, { face, level: 0, i: 0, j: 0 }, SIDE, 10));
      const reversed = [5, 4, 3, 2, 1, 0].map(face => sampleGasPatch(planet, b.radius, { face, level: 0, i: 0, j: 0 }, SIDE, 10)).reverse();

      // Order independence
      for (let f = 0; f < 6; f++) assertPatchEqual(deep[f]!, reversed[f]!, `${id} face ${f}`);

      // Selectable depth physically warms deeper layers and shifts cloud height
      expect(deep[0]!.warmthK![0]!).toBeGreaterThan(shallow[0]!.warmthK![0]! * 1.5);
      expect(deep[0]!.cloudHeightKm![0]!).toBeGreaterThan(shallow[0]!.cloudHeightKm![0]!);

      // Only the gas fields have values
      const host = hostOf(system, b, undefined, planet);
      const site = fieldSite(host, { dir: direction(0, .2, .3), depthBar: 10, groundLevel: 0 });
      for (const id of GAS) expect(readField(fieldOf(id), site), id).not.toBeNull();
      for (const id of SOLID) expect(readField(fieldOf(id), site), id).toBeNull();

      // Zero seam across all 6 faces
      for (const e of FACE_EDGES) {
        const pA = deep[e.faceA]!, pB = deep[e.faceB]!;
        const iA = e.yA * (SIDE + 1) + e.xA, iB = e.yB * (SIDE + 1) + e.xB;
        expect(pA.bands![iA]!, `${id} bands face seam`).toBeCloseTo(pB.bands![iB]!, 6);
        expect(pA.windMS![iA]!, `${id} wind face seam`).toBeCloseTo(pB.windMS![iB]!, 5);
        expect(pA.warmthK![iA]!, `${id} warmth face seam`).toBeCloseTo(pB.warmthK![iB]!, 5);
        expect(pA.cloudHeightKm![iA]!, `${id} cloudHeight face seam`).toBeCloseTo(pB.cloudHeightKm![iB]!, 5);
      }

      // Zero seam between level 0 and level 1
      const child = sampleGasPatch(planet, b.radius, { face: 0, level: 1, i: 0, j: 0 }, SIDE, 10);
      for (const [lx0, ly0, lx1, ly1] of [[0, 0, 0, 0], [2, 2, 4, 4]] as const) {
        const i0 = ly0 * (SIDE + 1) + lx0, i1 = ly1 * (SIDE + 1) + lx1;
        expect(deep[0]!.bands![i0]!).toBeCloseTo(child.bands![i1]!, 6);
        expect(deep[0]!.windMS![i0]!).toBeCloseTo(child.windMS![i1]!, 6);
        expect(deep[0]!.warmthK![i0]!).toBeCloseTo(child.warmthK![i1]!, 6);
        expect(deep[0]!.cloudHeightKm![i0]!).toBeCloseTo(child.cloudHeightKm![i1]!, 6);
      }

      // Smooth at both poles: wind tapers to 0, warmth/bands/cloudHeight continuous around pole
      for (const zSign of [1, -1]) {
        const pole = gasAt(planet, [0, 0, zSign], 1);
        expect(pole.windEastMS).toBe(0);
        for (const a of [0, 1, 2, 3, 4, 5]) {
          const eps = 1e-4, d: V3 = [eps * Math.cos(a), eps * Math.sin(a), zSign * Math.sqrt(1 - eps * eps)];
          const near = gasAt(planet, d, 1);
          expect(near.warmthK).toBeCloseTo(pole.warmthK, 2);
          expect(near.bands).toBeCloseTo(pole.bands, 2);
          expect(near.cloudHeightKm).toBeCloseTo(pole.cloudHeightKm, 2);
        }
      }

      // The register's pages say the pressure they were read at, and draw the winds as lines.
      for (const id of GAS) {
        const { pages, scale, scene } = drawn(host, id, 10);
        expect(scale.depthBar).toBe(10);
        expect(pages[0]!.depthBar).toBe(10);
        expect(scene.patches.count).toBeGreaterThan(0);
        expect(scene.lines.count > 0, id).toBe(id === 'planet.gasWind');
      }
      expect(drawn(host, 'planet.gasWarmth', 10).scale.low).toBeGreaterThan(drawn(host, 'planet.gasWarmth', .2).scale.high);
    }
  });

  it('builds and draws the 8-step chain of causes panel for every body make', () => {
    const expectedStages = ['Star & distance', 'Warmth', 'Air', 'Water', 'Rock', 'Climate', 'Soil', 'May grow'];
    for (const body of Object.values(bodies)) {
      const chain = causeChainAt(system, body, [0.8, 0.4, 0.4472], { depthBar: 2 });
      expect(chain.steps.map(s => s.stage)).toEqual(expectedStages);
      for (const step of chain.steps) {
        expect(step.value.length).toBeGreaterThan(0);
        expect(step.value).not.toContain('NaN');
        expect(step.value).not.toContain('undefined');
        expect(step.from.length).toBeGreaterThan(0);
      }
      const lines = formatCauseLines(chain);
      expect(lines.length).toBe(9);
      const scene = new FlatScene(GLYPHS);
      drawCausePanel(scene, { width: 1200, height: 700 }, chain);
      expect(scene.letters.count).toBeGreaterThan(20);
      expect(scene.patches.count).toBe(6);
    }
  });
});
