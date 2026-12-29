import { expect, it } from 'vitest';
import { CELLS, direction, nodeAt } from '../../src/core/cube';
import type { Vec3 } from '../../src/core/frames';
import { causeLevel } from '../../src/kinds/planet/living/causes';
import type { Field, FieldValue } from '../../src/search/field';
import { fields, readField } from '../../src/search/fields';
import { FieldSource, fieldSite, type FieldPoint } from '../../src/search/field-site';
import { mpcOf } from '../../src/universe/catalogue';

/** What fails today, as `field: check`. The list only shrinks: mend the field, then take its line out. */
const KNOWN: string[] = [
  // What lies on the ground follows the steepness at a level's own texel.
  'ground.matter1: level join', 'ground.matter2: level join', 'ground.matter3: level join', 'ground.matter4: level join', 'ground.matter5: level join',
  // The plants' causes are laid out face by face (makers/flora).
  'ground.slope: face edge',
];

// source: the world of field-views.test.ts, seed 1
const ADDRESS = { galaxy: { level: 10, cell: [12, -14, -17] as Vec3, path: [0] }, star: [9, 0, 0, 0, 76] as [number, number, number, number, number],
  ticks: '0', body: 'A1', region: '0.0.0', belt: 'A~1' };
// source: a step across a border far below the finest texel of ground
const HAIR = 1e-9;
const BOUNDED = new Set(['share', 'surface share', 'cover', 'index', 'weight']);
const LEAST: Record<string, number> = { K: 0, '°C': -273.15, kg: 0, 'kg/m³': 0, Pa: 0 };
/** Differences of temperature, which may be either way. */
const EITHER_WAY = new Set(['planet.flows']);

const open = () => new FieldSource(1).host(ADDRESS);

function points(host: ReturnType<typeof open>) {
  const radiusKpc = host.record()!.galaxy.discScale, level = causeLevel(host.body()!.radius), side = 2 ** level;
  const at = host.where()!.get(host.body()!.id)!, mpc = mpcOf(host.record()!.place);
  // A node of a patch at `level`, a patch border inside a face and an edge between two faces.
  const cell = Math.floor(.875 * side), node = direction(0, nodeAt(level, cell * CELLS + CELLS / 2), nodeAt(level, cell * CELLS + CELLS / 4));
  const border = 2 * cell / side - 1;
  const across = (dir: (off: number) => Vec3) => [dir(-HAIR), dir(HAIR)] as const;
  const seams = { 'patch border': across(off => direction(0, border + off, .31)), 'face edge': across(off => direction(0, 1 + off, .31)) };
  const by: Partial<Record<Field['shape'], FieldPoint[]>> = {
    web: [0, 1, 2].map(i => ({ webMpc: [mpc[0] + i * 1.7, mpc[1] - i, mpc[2] + .3 * i] })),
    disc: [1, 2, 3].map(i => ({ discKpc: [radiusKpc * i, .4 * i, .02 * i] })),
    space: [.5, 1, 2].map(k => ({ systemM: at.map(x => x * k) as Vec3 })),
    globe: [node, ...Object.values(seams).flat()].map(dir => ({ dir })),
    ground: [node, ...Object.values(seams).flat()].map(dir => ({ dir, groundLevel: level })),
  };
  return { by, seams, node, level };
}

type Host = ReturnType<typeof open>;
const read = (host: Host, field: Field, point: FieldPoint) => readField(field, fieldSite(host, point));

function wrong(field: Field, value: FieldValue) {
  if (typeof value === 'string') return;
  if (Array.isArray(field.range) && (value < field.range[0]! || value > field.range[1]!)) return 'stated range';
  if (BOUNDED.has(field.unit) && (value < 0 || value > 1)) return 'unit ' + field.unit;
  if (!EITHER_WAY.has(field.id) && value < (LEAST[field.unit] ?? -Infinity)) return 'unit ' + field.unit;
}

it('reads every field finite, inside its range, the same in any order and without a jump at a border', async () => {
  const first = open(), second = open(), { by, seams, node, level } = points(first), failed = new Set<string>();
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
    const differ = (a: FieldValue | null, b: FieldValue | null) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) > slack : a !== b;
    for (const [name, [a, b]] of Object.entries(seams)) if (differ(at(a), at(b))) failed.add(`${field.id}: ${name}`);
    if (field.shape === 'ground' && differ(at(node), at(node, level + 1))) failed.add(`${field.id}: level join`);
  }
  console.log(`${sampled.length} fields sampled, ${valued} with a value at these points\n` + [...failed].sort().join('\n'));
  expect(valued).toBeGreaterThan(300);
  expect([...failed].sort()).toEqual(KNOWN);
}, 900000);
