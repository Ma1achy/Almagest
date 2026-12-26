// Everything needed to draw the Milky Way scene's own remnants, wind bubbles or planetary nebulae, one object at a time, with the
// renderer's shaders (lab.js): npx vite-node tools/variety/scene.ts '{"class":"remnants","from":0,"count":100,"n":256}' > scene.json
// n: size of the largest map. march: '{"name":"RM_KNOTS=90u,RM_STRIDE=0.4"}' adds a march with other constants, to compare step rules.
// Objects are ordered by a hash of their seed, so a sheet is a fair draw from the whole population.
import { readFileSync } from 'node:fs';
import fieldSrc from '../../src/shaders/photometric/dust-field.wgsl?raw';
import traverseSrc from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import nebSrc from '../../src/shaders/photometric/volume/vt-neb.wgsl?raw';
import dustIrSrc from '../../src/shaders/photometric/volume/dust-ir.wgsl?raw';
import gatherSrc from '../../src/shaders/photometric/volume/gather.wgsl?raw';
import { SAMPLE_WGSL as sampleSrc } from '../../src/photometric/volume/sample-wgsl';
import pnSrc from '../../src/shaders/photometric/volume/pn-march.wgsl?raw';
import marchSrc from '../../src/shaders/photometric/volume/remnant-march.wgsl?raw';
import probeSrc from './probe.wgsl?raw';
import { dustFieldUniform } from '../../src/photometric/physics/dust/field';
import { gamerLut, GAMER_DEFAULTS } from '../../src/photometric/physics/dust/gamer';
import { STIR_N, stirFlow, stirTile } from '../../src/photometric/physics/nebular/stir';
import { NEBULAE_AT, STIR_STRETCH } from '../../src/photometric/volume/tiles';
import { findScenario } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { VT_SHELL_BUILD_WGSL } from '../../src/photometric/volume/fill';
import { PnRows, ShellRows, VT_FRAME_ROWS as F, VT_NODE_WORDS, VT_PN_ROWS, VT_SHELL_ROWS, VT_SYSTEM_ROWS, VtFrameRow } from '../../src/photometric/volume/layout';
import { lightBox, lightRow, SHELL_ATLAS, shapeBox, shapeRow, SHELL_SIZES, shellCellBytes, shellJob, shellPasses, shellRows, shellWorkFloats, sizeRow } from '../../src/photometric/volume/remnant-gpu';
import { coarseAt, globuleRows, pnGalaxy, pnPrims, pnSlots, PN_ATLAS, PN_GLOBULE_ROWS } from '../../src/photometric/volume/pn-gpu';
import { PN_FLOATS } from '../../src/photometric/physics/planetary/population';
import { pnTexels } from '../../src/photometric/volume/pn-map';
import { fineCentre } from '../../src/photometric/volume/prims';
import type { Shell } from '../../src/photometric/volume/remnants';
import { sceneDust, sceneField } from '../../src/photometric/physics/gas/birthplace';
import { discMean } from '../../src/photometric/physics/gas/scene-gas';
import { haPerMillionLsunR, nebulaGroupRatio, nebulaUnit, NEBULA_LOG_AGE } from '../../src/photometric/spectra';
import { VtTree } from '../../src/photometric/volume/tree';

const want = { class: 'remnants', from: 0, count: 100, n: 256, march: {}, ...JSON.parse(process.argv[2] ?? '{}') } as { class: 'remnants' | 'wind' | 'planetary' | 'bench'; from: number; count: number; n: number; only?: number[]; view?: number; alone?: boolean; /** A file of shells to draw in the place of the scene's (src/photometric/study/shells.json). */ records?: string; march: Record<string, string> };
const strip = (s: string) => s.replace(/^\/\/\s*#import.*$/gm, '');
const ctx = generateProceduralSplats(findScenario('milky_way')!.params).structureCtx, kpc = ctx.gas!.kpcPerUnit, pc = 1000 * kpc;
const mix = (h: number) => { h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); return (h ^ h >>> 16) >>> 0; };
const shells = want.records ? Object.values(JSON.parse(readFileSync(want.records, 'utf8')) as Record<string, { shells: Shell[] }>).flatMap(o => o.shells) : ctx.remnants!.shells, wind = (s: Shell) => s.id[0] === 'w';
const objects = new Map<string, Shell[]>();
for (const s of shells) if ((want.class === 'wind') === wind(s)) { const id = (wind(s) ? 'w' : 's') + /\d+/.exec(s.id)![0]; objects.set(id, [...objects.get(id) ?? [], s]); }
const ids = [...objects.keys()].sort((a, b) => mix(+a.slice(1)) - mix(+b.slice(1))), picked = want.only ?? Array.from({ length: want.count }, (_, i) => want.from + i);
const field = sceneField(sceneDust(ctx)), mean = discMean(ctx, ctx.gas!);
/** Dust between a shell and a viewer 800 pc off (A_V, mag), on AV_N x AV_N places over +-half pc: the scene's own gas. */
const AV_N = 20, inFront = (c: number[], f: number[], roll: number, half: number) => {
  const l = Math.hypot(f[0]!, f[1]!), r0 = [-f[1]! / l, f[0]! / l, 0], d0 = [f[1]! * r0[2]! - f[2]! * r0[1]!, f[2]! * r0[0]! - f[0]! * r0[2]!, f[0]! * r0[1]! - f[1]! * r0[0]!];
  const right = r0.map((x, i) => Math.cos(roll) * x + Math.sin(roll) * d0[i]!), down = [f[1]! * right[2]! - f[2]! * right[1]!, f[2]! * right[0]! - f[0]! * right[2]!, f[0]! * right[1]! - f[1]! * right[0]!];
  return { half, n: AV_N, av: Array.from({ length: AV_N * AV_N }, (_, i) => {
    const x = ((i % AV_N) / (AV_N - 1) * 2 - 1) * half, y = (Math.floor(i / AV_N) / (AV_N - 1) * 2 - 1) * half; let N = 0;
    for (let s = half; s < 800; s *= 1.12) { const at = c.map((v, a) => v + (right[a]! * x + down[a]! * y - f[a]! * s) / pc) as [number, number, number]; N += 0.12 * s * mean(at) * (0.02 + field(at, Math.max(half / 12, 0.05 * s) / pc)); }
    return +(N * 3.0857e18 / 1.87e21).toFixed(3);
  }) };
};
type Prim = Record<string, unknown> & { row: number };
const base = F + VT_SYSTEM_ROWS, b64 = (a: ArrayBufferView | ArrayBuffer) => Buffer.from(a instanceof ArrayBuffer ? new Uint8Array(a) : new Uint8Array(a.buffer, a.byteOffset, a.byteLength)).toString('base64');
const primFloats = (centre: V3, params: number[]) => { const p = new Float32Array(24); p.set(centre); p.set(fineCentre(centre)[0]!, 4); p.set(params, 16); return Array.from(p); };
type V3 = [number, number, number];
const slots = SHELL_SIZES.flatMap(({ n, count }) => Array<number>(count).fill(n));
/** Gives each shell a slot of the size asked for, or the next smaller one. */
function placeShells(list: Shell[], sizeOf: (s: Shell) => number): Prim[] {
  const free = slots.map(() => true);
  return list.slice(0, slots.length).map((s, k) => {
    const i = slots.findIndex((n, q) => free[q] && n <= sizeOf(s)), n = slots[i]!, row = base + VT_SHELL_ROWS * k, rows = shellRows(s), P = shellPasses(s.kind, n), sh = SHELL_ATLAS.shape[i]!, li = SHELL_ATLAS.light[i]!; free[i] = false;
    ShellRows.writeSome({ maps: { shapeX: sh.x, shapeY: sh.y, lightX: li.x, lightY: li.y }, size: sizeRow(s, n) }, rows);
    return { kind: 'shell', row, rows: Array.from(rows), prim: primFloats(s.centre, [row, pc, 5 * s.radiusPc / pc, 0]), work: shellWorkFloats(n), cells: shellCellBytes(n), passes: P, job: b64(shellJob(s, pc, 0, n)),
      shapeAt: [sh.x, sh.y], lightAt: [li.x, li.y], shapeSize: [...shapeBox(n)], lightSize: [...lightBox(n)], shapeRow: 8 * shapeRow(n), lightRow: 8 * lightRow(n) };
  });
}
/** erg/s per unit of each light the march draws: [O III] doublet, H-alpha, [N II] pair, [S II] with [O I]; and 1e6 Lsun of starlight. */
function lightUnits() {
  const ha = haPerMillionLsunR(NEBULA_LOG_AGE, 0), g = nebulaGroupRatio(), p = nebulaUnit();
  return want.class === 'planetary' ? [p[0] * (1 + 1 / 2.98), p[1], p[2] * (1 + 1 / 2.96), g.sulphur * ha, 1e6] : [g.high * ha, ha, g.nitrogen * ha, g.sulphur * ha, 1e6];
}
function shellObject(index: number) {
  const own = objects.get(ids[index]!)!, seed = +ids[index]!.slice(1), main = own.reduce((a, b) => b.ha + b.o3 > a.ha + a.o3 ? b : a), c = main.centre;
  // Others of the same class that touch it are drawn with it: remnants do overlap.
  const near = want.alone ? [] : [...objects].filter(([id, o]) => id !== ids[index] && pc * Math.hypot(...o[0]!.centre.map((x, a) => x - c[a]!)) < 0.9 * (main.radiusPc + o[0]!.radiusPc)).flatMap(x => x[1]);
  const u = (k: number) => mix(seed + 977 * (k + 1) + 7919 * (want.view ?? 0)) / 2 ** 32, z = 2 * u(0) - 1, a = 2 * Math.PI * u(1), q = Math.sqrt(1 - z * z);
  const biggest = Math.max(...own.map(s => s.radiusPc)), view = [q * Math.cos(a), q * Math.sin(a), z], roll = 2 * Math.PI * u(2);
  // Small shells (a pulsar's bow) and neighbours get small maps.
  const prims = placeShells([...own, ...near], s => own.includes(s) && s.radiusPc > 0.3 * biggest ? want.n : Math.min(256, want.n));
  return { index, id: ids[index], view, roll, centre: c, own: own.length, reachPc: 2 * biggest, prims, facts: { ...main, dust: inFront(c, view, roll, 1.6 * biggest), neighbours: near.length, shells: own } };
}
const pn = want.class === 'planetary' || want.class === 'bench' ? pnGalaxy(ctx)! : null;
const pnOrder = pn ? Array.from({ length: pn.count }, (_, i) => i).sort((a, b) => mix(pn.ids[a]!) - mix(pn.ids[b]!)) : [];
/** Eyes stand this many radii off in pictures. */
const FAR = 30;
function pnObject(index: number) {
  const i = pnOrder[index]!, id = pn!.ids[i]!, o = i * PN_FLOATS, d = pn!.data, c: V3 = [d[o]!, d[o + 1]!, d[o + 2]!], r = d[o + 3]!, slots3 = pnSlots(), slot = slots3[want.n >= 256 ? 0 : 1]!;
  const { rows, prims } = pnPrims(pn!, { singles: Uint32Array.of(i), groups: new Float64Array(0) }, base), t = pnTexels(id, slot.n, slot.m), u = (k: number) => mix(id + 977 * (k + 1) + 7919 * (want.view ?? 0)) / 2 ** 32;
  const z = 2 * u(0) - 1, a = 2 * Math.PI * u(1), q = Math.sqrt(1 - z * z), view = [q * Math.cos(a), q * Math.sin(a), z], roll = 2 * Math.PI * u(2);
  PnRows.writeSome({ map: { x: slot.x, y: slot.y, n: t.n, m: t.m }, size: { grid: t.rOutPc, rms: t.rmsPc, outer: r, globules: 0 } }, rows);
  const reachPc = t.rOutPc, first = base + VT_PN_ROWS, knots = globuleRows(id, view.map(x => -x * FAR * reachPc / r) as V3, want.n >= 256 ? 2.5 / 1000 / (FAR * reachPc / r) * reachPc / r : 1);
  if (knots) rows[PnRows.float('size', 'globules')] = first;
  // Dust in front: one column an object, median 0.8 mag [A].
  const av = 0.8 * Math.exp(0.8 * Math.sqrt(-2 * Math.log(u(3))) * Math.cos(2 * Math.PI * u(4)));
  return { index, id: `n${id}`, view, roll, centre: c, own: 1, reachPc, globules: knots ? { first, rows: Array.from(knots) } : null,
    prims: [{ kind: 'pn', row: base, rows: Array.from(rows), prim: primFloats(c, prims[0]!.params!), origin: [slot.x, slot.y, 0], size: [slot.n + 2, slot.n + 2, slot.m], texels: b64(t.texels), coarse: b64(t.coarse), coarseAt: [...coarseAt(slots3.indexOf(slot))] }],
    facts: { id: `n${id}`, radiusPc: r, ha: d[o + 5], o3: d[o + 4], n2: d[o + 6], dust: { half: reachPc, n: 2, av: [av, av, av, av] } } };
}
/** bench.html's cases: one large remnant, thirty small ones side by side, one large planetary nebula with globules. */
function benchObjects() {
  const one = shellObject(40), c = one.centre, all = ids.map((_, i) => objects.get(ids[i]!)!.reduce((a, b) => b.ha > a.ha ? b : a)).slice(0, 30), R = one.reachPc / 2;
  const ax = [0, 1, 2].map(k => one.view[k === 0 ? 2 : k - 1]!), many = { ...one, id: 'thirty', own: 30, reachPc: 6 * R, facts: { ...one.facts, id: 'thirty' },
    prims: placeShells(all.map((s, i) => { const v = one.view, r = [ax[1]! * v[2]! - ax[2]! * v[1]!, ax[2]! * v[0]! - ax[0]! * v[2]!, ax[0]! * v[1]! - ax[1]! * v[0]!], l = Math.hypot(...r), a = r.map(x => x / l), b = [v[1]! * a[2]! - v[2]! * a[1]!, v[2]! * a[0]! - v[0]! * a[2]!, v[0]! * a[1]! - v[1]! * a[0]!];
      return { ...s, radiusPc: 0.8 * R, centre: c.map((x, k) => x + (a[k]! * (i % 6 - 2.5) + b[k]! * (Math.floor(i / 6) - 2)) * 2.2 * R / pc) as V3 }; }), () => 256) };
  let nebula = 0; while (!globuleRows(pn!.ids[pnOrder[nebula]!]!, [0, 0, 30], 1e-5) || pn!.data[pnOrder[nebula]! * PN_FLOATS + 3]! < 0.3) nebula++;
  return [one, many, pnObject(nebula)];
}
const list = want.class === 'bench' ? benchObjects() : picked.filter(i => i < (pn ? pnOrder.length : ids.length)).map(i => pn ? pnObject(i) : shellObject(i));
/** The march counting what a ray does: map and tile reads, places looked at, pieces whose light is worked out. */
const counted = (m: string) => m.replace(/return textureSampleLevel\(/g, 'rm_count.x += 1.0;\n  return textureSampleLevel(').replace('let s = textureSampleLevel(t_shell', 'rm_count.x += 1.0;\n  let s = textureSampleLevel(t_shell')
  .replace(/(fn (?:rm_knot|pn_light)\([^{]*\{)/g, '$1 rm_count.y += 1.0;').replace(/(fn (?:rm_light|pn_globule)\([^{]*\{)/g, '$1 rm_count.z += 1.0;');
const tuned = (m: string, set: string) => set.split(',').filter(Boolean).reduce((t, kv) => { const [k, v] = kv.split('='); if (!new RegExp(`const ${k}: `).test(t)) throw new Error(k); return t.replace(new RegExp(`(const ${k}: [uf]32 = )[^;]+;`), `$1${v};`); }, m);
const marches = Object.fromEntries(Object.entries({ plain: '', ...want.march }).map(([k, v]) => [k, counted(tuned(pnSrc + '\n' + marchSrc, v)) + probeSrc]));
const tables = new Float32Array(4 * base);
tables.set(dustFieldUniform(sceneDust(ctx)), 4 * F); tables.set([0, 1, kpc, 1], 4 * (F + 12)); tables.set([1e-3, 5, 64, 0.1], 4 * (F + 13));
const tree = new VtTree();
tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-4, -4, -1], aabbHi: [4, 4, 1], rootLevel: -2, maxLevel: 4, kpcPerUnit: kpc, tableRow: F, eyeRow: F });
process.stdout.write(JSON.stringify({ common: [fieldSrc, traverseSrc, nebSrc, dustIrSrc, gatherSrc, sampleSrc].map(strip).join('\n') + '\n', march: marches, build: VT_SHELL_BUILD_WGSL, objects: list, pcPerUnit: pc, far: FAR, units: lightUnits(),
  tables: b64(tables), tableRows: base + Math.max(VT_SHELL_ROWS * slots.length, VT_PN_ROWS + PN_GLOBULE_ROWS), primsMax: slots.length, nodeWords: VT_NODE_WORDS, placeRow: VtFrameRow.places, shellAtlas: [SHELL_ATLAS.width, SHELL_ATLAS.height], tiles: [PN_ATLAS[0], NEBULAE_AT + PN_ATLAS[1], Math.max(NEBULAE_AT, PN_ATLAS[2])], nebulaeAt: NEBULAE_AT,
  systems: Array.from(new Uint32Array(tree.systemBuffer().buffer)), lut: Array.from(gamerLut(GAMER_DEFAULTS)), stir: Array.from(stirTile(STIR_STRETCH)), flow: Array.from(stirFlow(stirTile(STIR_STRETCH))), stirN: STIR_N }));
