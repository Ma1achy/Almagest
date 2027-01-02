import { woodland } from './woodland';
import { expect, it } from 'vitest';
import { CELLS, direction, nodeAt, texelM } from '../../../../src/core/math/geometry/cube';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { causeLevel } from '../../../../src/makers/land/planet-sites/living/ground/slope-warmth';
import type { Field, FieldValue } from '../../../../src/search/field';
import { fields, readField } from '../../../../src/search/fields';
import { fieldSite, type FieldPoint } from '../../../../src/search/field/site';
import { mpcOf } from '../../../../src/universe/catalogue/index';

const KNOWN: string[] = [];

// source: a step across a border far below the finest texel of ground
const HAIR = 1e-9;
// source: ESTIMATE, the next level adds the waves shorter than its texel, not a tenth as high as a texel is wide
const DETAIL = 0.1;
const BOUNDED = new Set(['share', 'surface share', 'cover', 'index', 'weight']);
const LEAST: Record<string, number> = { K: 0, '°C': -273.15, kg: 0, 'kg/m³': 0, Pa: 0 };
const EITHER_WAY = new Set(['planet.flows', 'planet.weatherPressureAnomaly']);

function points(host: ReturnType<typeof woodland>) {
  const radiusKpc = host.record()!.galaxy.discScale, level = causeLevel(host.body()!.radius), side = 2 ** level;
  const at = host.where()!.get(host.body()!.id)!, mpc = mpcOf(host.record()!.place);
  // source: the wooded patch of UnS 27M W14-6012S-A1-V on face 1 at (.75, -.75).
  const face = 1, cell = Math.floor(.875 * side);
  const v = nodeAt(level, (side - cell) * CELLS + CELLS / 4);
  const node = direction(face, nodeAt(level, cell * CELLS + CELLS / 2), v);
  const border = 2 * cell / side - 1;
  const seams = { 'patch border': (off: number) => direction(face, border + off, v), 'face edge': (off: number) => direction(0, 1 + off, .31) };
  const edges = Object.values(seams).flatMap(direction => [direction(-HAIR), direction(HAIR)]);
  const by: Partial<Record<Field['shape'], FieldPoint[]>> = {
    web: [0, 1, 2].map(i => ({ webMpc: [mpc[0] + i * 1.7, mpc[1] - i, mpc[2] + .3 * i] })),
    disc: [1, 2, 3].map(i => ({ discKpc: [radiusKpc * i, .4 * i, .02 * i] })),
    space: [.5, 1, 2].map(k => ({ systemM: at.map(x => x * k) as Vec3 })),
    globe: [node, ...edges].map(dir => ({ dir })),
    ground: [node, ...edges].map(dir => ({ dir, groundLevel: level })),
  };
  return { by, seams, node, level };
}

type Host = ReturnType<typeof woodland>;
const read = (host: Host, field: Field, point: FieldPoint) => readField(field, fieldSite(host, point));

function wrong(field: Field, value: FieldValue) {
  if (typeof value === 'string') return;
  if (Array.isArray(field.range) && (value < field.range[0]! || value > field.range[1]!)) return 'stated range';
  if (BOUNDED.has(field.unit) && (value < 0 || value > 1)) return 'unit ' + field.unit;
  if (!EITHER_WAY.has(field.id) && value < (LEAST[field.unit] ?? -Infinity)) return 'unit ' + field.unit;
}

it('reads every field finite, inside its range, the same in any order and without a jump at a border', async () => {
  const first = woodland(), second = woodland(), { by, seams, node, level } = points(first), failed = new Set<string>();
  expect(first.body()?.make).toBe('sea');
  expect(first.system()!.belts.some(b => b.id === first.address.belt)).toBe(true);
  let valued = 0;
  const sampled = fields.filter(f => f.sample);
  const forward = new Map<string, (FieldValue | null | string)[]>();
  const all = (host: Host, field: Field) => (by[field.shape] ?? [{}]).map(point => {
    try { return read(host, field, point); }
    catch (error) { failed.add(`${field.id}: ${error instanceof Error && /non-finite/.test(error.message) ? 'not finite' : 'throws'}`); return 'failed'; }
  });
  for (const field of sampled) {
    await new Promise<void>(resolve => setImmediate(resolve));
    const values = all(first, field);
    forward.set(field.id, values);
    if (values.some(v => v !== null)) valued++;
    for (const value of values) {
      const why = value === null || value === 'failed' ? undefined : wrong(field, value);
      if (why) failed.add(`${field.id}: ${why}`);
    }
  }
  for (const field of [...sampled].reverse()) {
    await new Promise<void>(resolve => setImmediate(resolve));
    const again = all(second, field).reverse(), was = [...forward.get(field.id)!].reverse();
    if (JSON.stringify(again) !== JSON.stringify(was)) failed.add(`${field.id}: order`);
  }
  for (const field of sampled) {
    if (field.shape !== 'globe' && field.shape !== 'ground') continue;
    await new Promise<void>(resolve => setImmediate(resolve));
    const at = (dir: Vec3, groundLevel = level) => read(first, field, { dir, ...field.shape === 'ground' && { groundLevel } });
    const values = forward.get(field.id)!.filter((v): v is number => typeof v === 'number');
    const slack = 1e-4 * Math.max(1e-12, ...values.map(Math.abs));
    const differ = (a: FieldValue | null, b: FieldValue | null, detail = 0) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) > slack + detail : a !== b;
    for (const [name, dir] of Object.entries(seams)) {
      const [a, insideA, insideB, b] = [-HAIR, -HAIR / 2, HAIR / 2, HAIR].map(off => at(dir(off)));
      // source: linear extrapolation of each side to the shared direction, for a steep place is no jump
      const [left, right] = [[a, insideA], [b, insideB]].map(([far, near]) => typeof far === 'number' && typeof near === 'number' ? 2 * near - far : near!);
      if (differ(left!, right!)) failed.add(`${field.id}: ${name}`);
    }
    if (field.shape === 'ground' && differ(at(node), at(node, level + 1), field.unit === 'm' ? DETAIL * texelM(first.body()!.radius, level) : 0)) failed.add(`${field.id}: level join`);
  }
  console.log(`${sampled.length} fields sampled, ${valued} with a value at these points\n` + [...failed].sort().join('\n'));
  expect(valued).toBeGreaterThan(300);
  expect([...failed].sort()).toEqual(KNOWN);
}, 900000);
