import { compose } from '../../../../../../src/makers/land/planet-sites/land/ground/compose';
import { world, type Sheet } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { CELLS, finestLevel } from '../../../../../../src/core/math/geometry/cube';
import { passageMesh, roofs } from '../../../../../../src/kinds/land/rock-roof/passage';
import { passageFloor } from '../../../../../../src/makers/land/planet-sites/land/ground/bore';
import { expect, it } from 'vitest';
import { direction, nodeAt } from '../../../../../../src/core/math/geometry/cube';
import { len, unit, type Vector3 } from '../../../../../../src/core/math/vec';
import { Space } from '../../../../../../src/engine/simulate/solid/space';
import { STAND, STEPS, STILL, step, visitor } from '../../../../../../src/engine/simulate/solid/visitor';
import { hollow } from '../../../../../../src/kinds/land/planet/land/passages';
import type { ClimateSample } from '../../../../../../src/makers/land/climate/sample';
import type { PlaceMatterRecord } from '../../../../../../src/makers/land/minerals/place';
import type { ReliefPart } from '../../../../../../src/makers/land/terrain/landforms/erosion/profiles';
import { drainedFlow, passageAt } from '../../../../../../src/makers/land/terrain/landforms/water/channels/passage';
import type { WaterReading } from '../../../../../../src/makers/land/waters/face';

const radiusM = 6.2e6;
const water = { bodyKind: 'ground-water', liquid: 'water', present: true, surfacePresent: false, waterTableM: 0,
  warmthK: 295, flowVectorBodyMS: [0, 1, 0] } as WaterReading;
const limestone = { minerals: { calcite: 0.9 }, formation: { crustAgeGyr: 4 } } as PlaceMatterRecord;
const climate = { annualRunoffMYr: 1 } as ClimateSample;
const ledge = (d: Vector3) => d[1] * radiusM < 10 ? 12 : 0;
const ridge = (d: Vector3) => Math.abs(d[1] * radiusM) < 10 ? 12 : 0;

it('cuts soluble rock at flowing groundwater, leaving a second mouth only where the ridge ends', () => {
  const make = (wet: WaterReading, rock: PlaceMatterRecord, h = ledge) => passageAt([1, 0, 0], radiusM, wet, rock, climate, h);
  expect(make(water, limestone)?.kind).toBe('cave');
  expect(make(water, limestone, ridge)?.kind).toBe('arch');
  expect(make(water, limestone, () => 12)).toBeUndefined();
  expect(make({ ...water, liquid: 'methane' }, limestone)).toBeUndefined();
  expect(make({ ...water, flowVectorBodyMS: [0, 0, 0] }, limestone)).toBeUndefined();
  expect(make(water, { ...limestone, minerals: { quartz: 1 } })).toBeUndefined();
});

it('opens into the first exposed gully and leaves the rock beyond it whole', () => {
  const notched = (d: Vector3) => {
    const alongM = d[1] * radiusM;
    return alongM > 10 && alongM < 17 ? 0 : 12;
  };
  const passage = passageAt([1, 0, 0], radiusM, water, limestone, climate, notched);
  expect(passage?.kind).toBe('cave');
  expect(passage?.cause).toEqual({ kind: 'groundwater dissolution', liquid: 'water', carbonateShare: 0.9,
    runoffMYr: 1, crustAgeGyr: 4, waterTableM: 0, warmthK: 295, tangentSpeedMS: 1 });
  expect(passage!.a[1]).toBeGreaterThan(10);
  expect(passage!.a[1] + passage!.radiusM).toBeLessThan(17);
  expect(passage!.b[1]).toBeLessThan(0);
});

it('opens each mouth with its floor at the height of the ground there, however steep the side of the hill', () => {
  let seed = 11, mouths = 0, steep = 0, most = 0, under = 0;
  const forms = new Set<string>();
  const chance = () => (seed = seed * 48271 % 2147483647) / 2147483647, flow = { id: 'flow', reliefM: 14, ageGyr: .01, along: [0, 1, 0] as Vector3 } as unknown as ReliefPart;
  for (let n = 0; n < 2000; n++) {
    type Side = { awayM: number; overM: number; deepM: number };
    const [left, right] = [0, 1].map(() => ({ awayM: 3 + 19 * chance(), overM: .5 + 8 * chance(), deepM: 14 + 16 * chance() })) as [Side, Side], wave = chance() * 6.28;
    const heightM = (d: Vector3) => { const alongM = d[1] * radiusM, side = alongM < 0 ? left : right; return 12 - side.deepM * Math.min(1, Math.max(0, (Math.abs(alongM) - side.awayM) / side.overM)) + .15 * Math.sin(1.7 * alongM + wave) - .15 * Math.sin(wave); };
    for (const made of [passageAt([1, 0, 0], radiusM, water, limestone, climate, heightM), passageAt([1, 0, 0], radiusM, water, { ...limestone, minerals: { waterIce: 1 } }, { ...climate, glacierIce: 1 } as ClimateSample, heightM), drainedFlow([1, 0, 0], radiusM, flow, heightM)]) {
      if (!made) continue;
      forms.add(made.form);
      for (const place of made.kind === 'arch' ? [made.a, made.b] : [made.a]) {
        const overM = len(place) - radiusM - made.radiusM - heightM(unit(place));
        mouths++;
        steep += Number((place[1] < 0 ? left : right).overM < 2);
        most = Math.max(most, overM);
        under = Math.min(under, overM);
      }
    }
  }
  console.log({ mouths, steep, mostM: most, underM: under });
  expect([...forms].sort()).toEqual(['cave', 'ice cave', 'lava tube']);
  expect(mouths).toBeGreaterThan(2000);
  expect(steep).toBeGreaterThan(200);
  expect(under, 'no mouth lies under the ground').toBeGreaterThan(-1e-6);
  // the search ends 2 mm along the tube from the true place, and the steepest sides here fall 30 m within half a metre, so that 2 mm are 13 cm of height; on a side of one in one they are 2 mm
  expect(most, 'half the step that one takes').toBeLessThan(.19);
});

it('walks from open ground into the hollow and meets the far rock wall', () => {
  const cave = hollow(passageAt([1, 0, 0], radiusM, water, limestone, climate, ledge)!);
  const relief = {
    radiusM, most: 12, least: 0, top: () => 12,
    heights(face: number, level: number, x: number, y: number, n: number) {
      return Float64Array.from({ length: (n + 1) ** 2 }, (_, i) =>
        ledge(direction(face, nodeAt(level, x + i % (n + 1)), nodeAt(level, y + Math.floor(i / (n + 1))))));
    },
  };
  const space = new Space({ relief, caves: [cave] });
  const walker = visitor([radiusM + STAND, 18, 0], [0, -1, 0]);
  for (let i = 0; i < 15 * STEPS; i++) step({ space, gravity: 9.81 }, walker, { ...STILL, ahead: 1 });
  expect(walker.eye[1]).toBeLessThan(5);
  expect(walker.eye[0] - radiusM).toBeLessThan(4);
  expect(space.sweep(walker.eye, [0, -50, 0], { r: 0.25, tall: 0, up: [1, 0, 0] })).toBeDefined();
});

it('keeps the ledge above the tunnel and opens only a resolved floor beneath the roof', () => {
  const passage = passageAt([1, 0, 0], radiusM, water, limestone, climate, ledge)!;
  const land = { seed: 24, gravity: 9.81, oldestGyr: 4, passages: [{ ...passage, seed: 54 }] };
  const tiles = [...roofs(land, radiusM, { level: 0, at: [0, 0, 0], frame: 'body' })];
  expect(tiles).toHaveLength(1);
  const tile = tiles[0]!.data;
  expect(passageFloor(passage, radiusM, 2)([1, 0, 0], 12)).toBe(12);
  expect(passageFloor(passage, radiusM, tile.cellM)([1, 0, 0], 12)).toBeCloseTo(0);
  const mesh = passageMesh(tile, 8, ledge), positions = new Float32Array(mesh.words.buffer);
  const section: number[] = [];
  for (let i = 0; i < positions.length; i += 5) {
    if (Math.hypot(positions[i + 1]!, positions[i + 2]!) < 1) section.push(positions[i]! + passage.radiusM);
  }
  expect(Math.max(...section)).toBeCloseTo(12, 1);
  expect(section.some(z => z > 3.5 && z < 4.3)).toBe(true);
  expect(section.some(z => z < 0.6)).toBe(true);
  expect(mesh.words.some((w, i) => i % 5 === 4 && (w >>> 24) > 0)).toBe(true);
});

it('keeps a roof identity when the neighbouring page offers other passages first', () => {
  const p = passageAt([1, 0, 0], radiusM, water, limestone, climate, ledge)!;
  const cave = { ...p, seed: 54 };
  const other = { ...p, seed: 38, a: [radiusM, 24, 100] as Vector3, b: [radiusM, -24, 100] as Vector3 };
  const land = { seed: 24, gravity: 9.81, oldestGyr: 4 };
  const cell = { level: 0, at: [0, 0, 0] as Vector3, frame: 'body' };
  const first = [...roofs({ ...land, passages: [cave] }, radiusM, cell)];
  const second = [...roofs({ ...land, passages: [other, cave] }, radiusM, cell)];
  expect(first[0]!.n).toBe(second[1]!.n);
  expect(first[0]!.n).not.toBe(second[0]!.n);
});

it('melts a stream through ice and retains its discharge, dimensions and exposure age', () => {
  const ice = { ...limestone, minerals: { waterIce: 1 } };
  const wet = { ...water, aquiferDepthM: 1, waterTableM: 0.5 };
  const air = { ...climate, glacierIce: 1 };
  const cave = passageAt([1, 0, 0], radiusM, wet, ice, air, ledge)!;
  expect(cave.form).toBe('ice cave');
  expect(cave.lining).toBe('glacier');
  expect(hollow(cave).stuff).toBe(cave.lining);
  expect(hollow(cave).passage.stream).toBe(cave.stream);
  expect(cave.cause).toMatchObject({ kind: 'melting ice', crustAgeGyr: 4 });
  const level = finestLevel(radiusM);
  const middle = CELLS * 2 ** (level - 1);
  const layer = { x0: middle, y0: middle, nx: 1, ny: 1, h: new Float64Array([12]),
    skin: { depthM: new Float32Array(1), water: new Float32Array(1) } } as Sheet;
  compose(world({ seed: 123, gravity: 9.81, oldestGyr: 4, passages: [{ ...cave, seed: 123 }] }, radiusM), 0, level, layer);
  expect(layer.skin!.depthM[0]).toBeCloseTo(cave.stream!.depthM, 6);
  expect(layer.skin!.water[0]).toBeGreaterThan(0);
  expect(cave.stream!.dischargeM3S).toBeGreaterThan(0);
  expect(cave.stream!.widthM).toBeLessThan(2 * cave.radiusM);
  expect(cave.stream!.levelM - cave.stream!.depthM).toBeCloseTo(passageFloor(cave, radiusM, 0.25)([1, 0, 0], 12), 4);
  expect(passageAt([1, 0, 0], radiusM, { ...wet, warmthK: 245 }, ice, air, ledge)).toBeUndefined();
  expect(passageAt([1, 0, 0], radiusM, wet, limestone, { ...air, glacierIce: 0 }, ledge)!.stream).toEqual(cave.stream);
});
