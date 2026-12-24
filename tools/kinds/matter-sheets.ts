/** What tools/kinds/matter.mjs draws and checks: shader text, buffers, and lists of panels. Plain sun and sky, only to look at surfaces. */
import { matterCode } from '../../src/engine/matter/compose';
import { material } from '../../src/engine/matter/endless';
import { substance } from '../../src/engine/matter/substances';
import { KINDS, type KindOfMatter } from '../../src/engine/matter/kinds';
import { MatterTable } from '../../src/engine/matter/table';
import { TILE, bakeCode, packTexel, texelM } from '../../src/engine/matter/tiles';
import { flatOf } from '../../src/engine/matter/laws';
import { FAMILIES } from '../../src/engine/matter/families/index';
import { packMaterial, unpackMaterial } from '../../src/engine/matter/row';
import type { MaterialRow, V3 } from '../../src/engine/matter/types';
import { LOOKS, SHADER, apart, points } from '../../tests/unit/engine/twin';

export const EYE = { channels: [[[.61, 1]], [[.55, 1]], [[.465, 1]]] as [number, number][][], z: 0 };
const BINDS = `@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;`;
export function check(n: number) {
  const { table, given } = points(n, 9);
  return { code: `${matterCode()}\n${BINDS}\n@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) { let i = id.x; if (i >= ${n}u) { return; } let o = i * ${LOOKS}u; ${SHADER} }`,
    table: table.words(EYE), given, size: n * LOOKS, groups: Math.ceil(n / 64), judge: (out: Float32Array) => apart(table, given, out) };
}

/** Six tiles made by the bake, and how many of their bytes are more than 2 of 255 from the twin's. */
export function bake() {
  const table = new MatterTable(), asks = [[KINDS.shingle(1), 0, 0, 0, 0], [KINDS.shingle(1), 0, 2, -1, 3], [KINDS.brick(1), 1, 1, 2, -2], [KINDS.brick(1), 2, 3, 0, 5], [KINDS['laid stone'](4), 2, 2, -3, 1], [KINDS['rubble wall'](2), 1, 4, 1, 1]] as const;
  const words = new Uint32Array(8 * asks.length), ints = new Int32Array(words.buffer), floats = new Float32Array(words.buffer);
  asks.forEach(([r, side, level, x, y], i) => { words.set([table.add(r), i, side], 8 * i); ints.set([x, y], 8 * i + 4); floats[8 * i + 6] = texelM(level); });
  return { code: bakeCode(), table: table.words(EYE), given: words, size: 2 * TILE * TILE * asks.length, groups: TILE / 8, layers: asks.length, judge: (out: Uint32Array) => {
    let far = 0;
    asks.forEach(([row, side, level, x, y], i) => {
      const r = unpackMaterial(packMaterial(row)), n: V3 = side === 1 ? [1, 0, 0] : side === 2 ? [0, 1, 0] : [0, 0, 1];
      for (let k = 0; k < TILE * TILE; k++) {
        const u = (x * TILE + k % TILE + .5) * texelM(level), v = (y * TILE + Math.floor(k / TILE) + .5) * texelM(level), p: V3 = side === 1 ? [0, u, v] : side === 2 ? [u, 0, v] : [u, v, 0], at = flatOf(p, n);
        const m = FAMILIES[r.family]!.twin(r, p, n, texelM(level), { edge: 0, own: .5, up: n[2], age: 0 }), dot = (a: V3) => a[0] * m.n[0] + a[1] * m.n[1] + a[2] * m.n[2], want = packTexel(m, dot(at.u), dot(at.v));
        for (let w = 0; w < 2; w++) for (let b = 0; b < 32; b += 8) if (Math.abs((want[w]! >>> b & 255) - (out[2 * (i * TILE * TILE + k) + w]! >>> b & 255)) > 2) far++;
      }
    });
    return { far, of: 8 * TILE * TILE * asks.length };
  } };
}
export interface Panel { label: string; row: MaterialRow; wide: number; wall: boolean; age: number; edge?: number; wet?: number; soft?: boolean; at?: readonly [number, number] }
/** How wide a piece of each kind is shown, m, and whether it stands. */
export const SHOWN: Record<KindOfMatter, readonly [number, boolean, number]> = { shingle: [.9, false, .3], scree: [4, false, .5], 'seabed sand': [1.2, false, .3], soil: [.5, false, .4], granite: [.35, true, .3], snow: [1.5, false, .1], limestone: [1.6, true, .5], sandstone: [1.8, true, .4], ice: [2.5, false, .2],
  'laid stone': [2.2, true, .5], brick: [1.3, true, .4], plaster: [2.4, true, .55], 'painted hull': [3.2, true, .5], planks: [.6, true, .1], 'worn steel': [.5, true, .5], leaf: [.075, false, 0],
  gravel: [.35, false, .3], 'dune sand': [.9, false, 0], 'lava rubble': [2.5, false, .4], asphalt: [.22, false, .4], basalt: [.4, true, .4], porphyry: [.16, true, .1], marble: [.5, true, .2], 'salt crust': [5, false, .3], 'dry mud': [.9, false, .2], slate: [.5, true, .4], shale: [.6, true, .4], 'old snow': [1.5, false, .5], 'blue ice': [4, false, .1],
  ashlar: [2.8, true, .4], 'rubble wall': [1.8, true, .5], cobbles: [1.1, false, .5], 'white tiles': [.8, true, .3], 'blue tiles': [.7, true, .4], 'heat tiles': [1, true, .5], concrete: [4, true, .5], 'ochre wash': [2.4, true, .5], 'green painted steel': [.8, true, .6], 'old boards': [1, true, .9], 'dark floor': [.7, false, .2],
  'brushed aluminium': [.12, true, .3], 'copper roof': [2.6, true, .5], 'rusted iron': [.5, true, .8] };
/** P x P pixels a panel: seen aslant, low sun from the left or an even sky. One look a pixel: the filter must do the rest. */
export function draw(panels: readonly Panel[], P: number) {
  const table = new MatterTable(), given = new Float32Array(12 * panels.length);
  panels.forEach((p, i) => given.set([table.add(p.row), p.wide, +p.wall, p.age, p.edge ?? 0, p.wet ?? 0, +!!p.soft, 0, p.at?.[0] ?? 0, p.at?.[1] ?? 0, 0, 0], 12 * i));
  const code = `${matterCode()}\n${BINDS}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let k = id.z; let a = given[3u * k]; let b = given[3u * k + 1u]; let at = given[3u * k + 2u];
  if (id.x >= ${P}u || id.y >= ${P}u) { return; }
  let fp = a.y / ${P}.0;
  let q = vec2f((f32(id.x) + 0.5) * fp, a.y - (f32(id.y) + 0.5) * fp) + at.xy;
  let wall = a.z > 0.5;
  // A wall runs along x and looks along -y; ground looks up.
  let p = select(vec3f(q, 0.0), vec3f(q.x, 0.0, q.y), wall);
  let n = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, -1.0, 0.0), wall);
  let v = select(vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), wall);
  let u = vec3f(1.0, 0.0, 0.0);
  let eye = normalize(n - 0.45 * v + 0.1 * u);
  let sun = normalize(0.42 * n - 0.8 * u + 0.42 * v);
  var m = mat_at(u32(a.x), p, n, fp, Cause(b.x, 0.5, n.z, a.w));
  m.wet = b.y;
  let s = matter_skin(m);
  let soft = b.z > 0.5;
  // The sky is brighter above, so relief shows in it a little.
  let sky = vec3f(0.62, 0.78, 1.0) * select(0.55, 2.3, soft) * (0.7 + 0.3 * dot(m.n, normalize(n + v)));
  var light = matter_sky(s, sky, eye);
  if (!soft) { light += matter_sun(s, sun, 0.005, eye) * vec3f(5.2, 4.7, 4.0) * mix(1.0, m.open, 0.7); }
  let c = pow(clamp(1.0 - exp(-1.25 * light), vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
  let o = 3u * (k * ${P * P}u + id.y * ${P}u + id.x);
  out[o] = c.x; out[o + 1u] = c.y; out[o + 2u] = c.z;
}`;
  return { code, table: table.words(EYE), given, size: 3 * P * P * panels.length, groups: Math.ceil(P / 8), panels };
}
const every = Object.keys(KINDS) as KindOfMatter[], kinds = every.slice(0, 16), more = every.slice(16);
/** The order a judge sees them in: no names, no neighbours of one family. */
export const BLIND = every.map((k, i) => ({ k, at: (i * 19 + 7) % 43 })).sort((a, b) => a.at - b.at).map(x => x.k);
const of = (k: KindOfMatter, more: Partial<Panel> = {}): Panel => { const [wide, wall, age] = SHOWN[k]; return { label: k, row: KINDS[k](1), wide, wall, age, at: k === 'leaf' ? [.005, -.0375] : [3.1, 1.7], ...more }; };
const near = (k: KindOfMatter, wide: number): Partial<Panel> => k === 'leaf' ? { wide: Math.min(wide, .075) } : { wide };
const PLACES = [['mild, granite land', 285, 2.5, ['quartz', 'orthoclase', 'albite', 'biotite', 'illite']], ['dry, red', 295, .1, ['sandstone', 'haematite', 'quartz', 'illite']], ['dark, wet', 280, 4, ['basalt', 'shale', 'goethite', 'flint']], ['frost, pale', 255, 1, ['calcite', 'illite', 'albite', 'flint']]] as const;
export const SHEETS: Record<string, { across: number; px: number; title: string; panels: Panel[] }> = {
  side: { across: 4, px: 480, title: 'First 16 kinds, low sun from the left', panels: kinds.map(k => of(k)) },
  more: { across: 7, px: 300, title: 'Second list, low sun from the left', panels: more.map(k => of(k)) },
  'blind-1': { across: 4, px: 480, title: 'Surfaces', panels: BLIND.slice(0, 16).map((k, i) => of(k, { label: `${i + 1}` })) },
  'blind-2': { across: 4, px: 480, title: 'Surfaces', panels: BLIND.slice(16, 32).map((k, i) => of(k, { label: `${i + 17}` })) },
  'blind-3': { across: 4, px: 480, title: 'Surfaces', panels: BLIND.slice(32).map((k, i) => of(k, { label: `${i + 33}` })) },
  soft: { across: 4, px: 480, title: 'First 16 kinds, even sky', panels: kinds.map(k => of(k, { soft: true })) },
  distance: { across: 6, px: 320, title: 'The same surface, 0.05 m to 100 m across', panels: (['shingle', 'granite', 'limestone', 'laid stone', 'brick', 'planks', 'painted hull', 'soil'] as const).flatMap(k => [.05, .25, 1, 5, 25, 100].map(w => of(k, { ...near(k, w), label: `${k}, ${w} m` }))) },
  ages: { across: 5, px: 384, title: 'Years: share of its life gone', panels: (['plaster', 'laid stone', 'brick', 'painted hull', 'planks', 'worn steel', 'leaf'] as const).flatMap(k => [0, .1, .3, .6, 1].map(a => of(k, { age: a, label: `${k}, ${a}` }))) },
  wet: { across: 6, px: 320, title: 'Dry left, wet right', panels: (['shingle', 'soil', 'brick', 'laid stone', 'granite', 'planks'] as const).flatMap(k => [0, 1].map(w => of(k, { wet: w, label: `${k}, ${w ? 'wet' : 'dry'}` }))) },
  endless: { across: 8, px: 240, title: 'Endless maker, seeds 1 to 12 in four places, none left out', panels: PLACES.flatMap(([name, kelvin, rainMm, ground]) => Array.from({ length: 12 }, (_, i): Panel => { const row = material(i + 1, { kelvin, rainMm, gravity: 9.8, ground: ground.map(substance), imagined: false }); return { label: `${name}, ${i + 1}`, row, wide: Math.min(Math.max(9 * Math.max(row.piece.length, row.piece.height), .3), 3), wall: false, age: .4, at: [3.1, 1.7] }; })) },
  seeds: { across: 6, px: 320, title: 'Relatives by seed', panels: (['laid stone', 'granite', 'planks'] as const).flatMap(k => [1, 2, 3, 4, 5, 6].map(s => of(k, { row: KINDS[k](s), label: `${k}, seed ${s}` }))) },
};
