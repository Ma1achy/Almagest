// Everything needed to draw the Milky Way scene's own remnants and wind bubbles, one object at a time, with the renderer's
// shaders: npx vite-node tools/variety/scene.ts '{"class":"remnants","from":0,"count":100,"n":256}' > scene.json
// Objects are ordered by a hash of their seed, so a sheet is a fair draw from the whole population.
import fieldSrc from '../../src/shaders/photometric/dust-field.wgsl?raw';
import traverseSrc from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import nebSrc from '../../src/shaders/photometric/volume/vt-neb.wgsl?raw';
import dustIrSrc from '../../src/shaders/photometric/volume/dust-ir.wgsl?raw';
import sampleSrc from '../../src/shaders/photometric/volume/vt-sample.wgsl?raw';
import pnSrc from '../../src/shaders/photometric/volume/pn-march.wgsl?raw';
import marchSrc from '../../src/shaders/photometric/volume/remnant-march.wgsl?raw';
import probeSrc from './probe.wgsl?raw';
import { dustField, dustFieldUniform } from '../../src/photometric/physics/dust/field';
import { gamerLut, GAMER_DEFAULTS } from '../../src/photometric/physics/dust/gamer';
import { sceneDust } from '../../src/photometric/physics/gas/birthplace';
import { STIR_N, stirTile } from '../../src/photometric/physics/nebular/stir';
import { findScenario } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { VT_SHELL_BUILD_WGSL } from '../../src/photometric/volume/fill';
import { VT_SHELL_ROWS, VT_SYSTEM_ROWS } from '../../src/photometric/volume/layout';
import { shellFront, shellJob, shellPasses, shellRows, shellWorkFloats } from '../../src/photometric/volume/remnant-gpu';
import type { Shell } from '../../src/photometric/volume/remnants';
import { discMean } from '../../src/photometric/volume/hii-clusters';
import { nebularGroupRatio } from '../../src/photometric/spectra';
/** MARCH='name=value,...' overrides constants of the march, to compare step rules. */
const tuned = (m: string) => (process.env.MARCH ?? '').split(',').filter(Boolean).reduce((t, kv) => { const [k, v] = kv.split('='); if (!new RegExp(`const ${k}: `).test(t)) throw new Error(k); return t.replace(new RegExp(`(const ${k}: [uf]32 = )[^;]+;`), `$1${v};`); }, m);
import { mat3ToQuat } from '../../src/rosse-core/camera';
import { VtTree } from '../../src/photometric/volume/tree';

const want = { class: 'remnants', from: 0, count: 100, n: 256, ...JSON.parse(process.argv[2] ?? '{}') } as { class: string; from: number; count: number; n: number; only?: number[]; view?: number; alone?: boolean; fronts?: boolean; reads?: boolean; find?: string };
const strip = (s: string) => s.replace(/^\/\/\s*#import.*$/gm, '');
const ctx = generateProceduralSplats(findScenario('milky_way')!.params).structureCtx, kpc = ctx.gas!.kpcPerUnit, pc = 1000 * kpc;
const mix = (h: number) => { h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); return (h ^ h >>> 16) >>> 0; };
const shells = ctx.remnants!.shells, wind = (s: Shell) => s.id[0] === 'w' || s.id[0] === 'o';
const objects = new Map<string, Shell[]>();
for (const s of shells) if ((want.class === 'wind') === wind(s)) { const id = (wind(s) ? 'w' : 's') + /\d+/.exec(s.id)![0]; objects.set(id, [...objects.get(id) ?? [], s]); }
const ids = [...objects.keys()].sort((a, b) => mix(+a.slice(1)) - mix(+b.slice(1))), picked = want.only ?? Array.from({ length: want.count }, (_, i) => want.from + i);
// find: only where one shell is, for in-scene.mjs.
if (want.find) {
  const s = shells.find(x => x.id === want.find)!, key = mix(s.key), a = 2 * Math.PI * key / 2 ** 32;
  // The eye stands on the side away from the disc.
  const b = [0.8 * Math.cos(a), 0.8 * Math.sin(a), s.centre[2] > 0 ? 0.6 : -0.6], r = [b[1]! / 0.8, -b[0]! / 0.8, 0], d = [b[1]! * r[2]! - b[2]! * r[1]!, b[2]! * r[0]! - b[0]! * r[2]!, b[0]! * r[1]! - b[1]! * r[0]!];
  process.stdout.write(JSON.stringify({ centre: s.centre, radiusPc: s.radiusPc, pcPerUnit: pc, back: b, quat: Array.from(mat3ToQuat(new Float32Array([...r, ...d, ...b]))) })); process.exit(0);
}
const dust = sceneDust(ctx), mean = discMean(ctx, ctx.gas!), red = nebularGroupRatio().red; void red;
/** Dust between a shell and a viewer 800 pc off (A_V, mag), on AV_N x AV_N places over +-half pc: the scene's own gas. */
const AV_N = 20, inFront = (c: number[], f: number[], roll: number, half: number) => {
  const l = Math.hypot(f[0]!, f[1]!), r0 = [-f[1]! / l, f[0]! / l, 0], d0 = [f[1]! * r0[2]! - f[2]! * r0[1]!, f[2]! * r0[0]! - f[0]! * r0[2]!, f[0]! * r0[1]! - f[1]! * r0[0]!];
  const right = r0.map((x, i) => Math.cos(roll) * x + Math.sin(roll) * d0[i]!), down = [f[1]! * right[2]! - f[2]! * right[1]!, f[2]! * right[0]! - f[0]! * right[2]!, f[0]! * right[1]! - f[1]! * right[0]!];
  return { half, n: AV_N, av: Array.from({ length: AV_N * AV_N }, (_, i) => {
    const x = ((i % AV_N) / (AV_N - 1) * 2 - 1) * half, y = (Math.floor(i / AV_N) / (AV_N - 1) * 2 - 1) * half; let N = 0;
    for (let s = half; s < 800; s *= 1.12) { const at = c.map((v, a) => v + (right[a]! * x + down[a]! * y - f[a]! * s) / pc) as [number, number, number]; N += 0.12 * s * mean(at) * (0.02 + dustField(dust, null, at, Math.max(half / 12, 0.05 * s) / pc)); }
    return +(N * 3.0857e18 / 1.87e21).toFixed(3);
  }) };
};
/** The march counting what a ray does: map and tile reads, places looked at, pieces whose light is worked out (fourth channel of a shot). */
const counted = (m: string) => 'var<private> rm_n: vec3f;\n' + m.replace('return textureSampleLevel(t_shell', 'rm_n.x += 1.0;\n  return textureSampleLevel(t_shell').replace(/(\n *)([^\n]*textureSampleLevel\(t_stir)/, '$1rm_n.x += 1.0;$1$2')
  .replace(/(fn rm_knot\([^{]*\{)/, '$1 rm_n.y += 1.0;').replace(/(\n *)(let e = (?:len|min\(len))/, '$1rm_n.z += 1.0;$1$2');
const jobs = picked.filter(i => i < ids.length).map(index => {
  const own = objects.get(ids[index]!)!, seed = +ids[index]!.slice(1), main = own.reduce((a, b) => b.ha + b.o3 > a.ha + a.o3 ? b : a), c = main.centre;
  // Others of the same class that touch it are drawn with it: remnants do overlap.
  const near = want.alone ? [] : [...objects].filter(([id, o]) => id !== ids[index] && 1000 * kpc * Math.hypot(...o[0]!.centre.map((x, a) => x - c[a]!)) < 0.9 * (main.radiusPc + o[0]!.radiusPc)).flatMap(x => x[1]);
  const u = (k: number) => mix(seed + 977 * (k + 1) + 7919 * (want.view ?? 0)) / 2 ** 32, z = 2 * u(0) - 1, a = 2 * Math.PI * u(1), q = Math.sqrt(1 - z * z);
  const all = [...own, ...near], biggest = Math.max(...own.map(s => s.radiusPc));
  const view = [q * Math.cos(a), q * Math.sin(a), z], roll = 2 * Math.PI * u(2);
  return { index, id: ids[index], view, roll, centre: c, own: own.length, facts: { ...main, dust: inFront(c, view, roll, 1.6 * biggest), neighbours: near.length, kinds: own.map(s => s.kind), shells: own },
    shells: all.map(s => {
      // Small shells (a pulsar's bow) get small maps.
      const n = s.radiusPc < 0.3 * biggest ? Math.min(256, want.n) : want.n, rows = shellRows(s), light = [s.ha, s.o3 * (1 + 1 / 2.98), s.low]; rows.set([1, 1, 0, 1], 8);
      return { kind: s.kind, n, centre: s.centre, radiusPc: s.radiusPc, light, synchrotron: s.synchrotron, rows: Array.from(rows), work: shellWorkFloats(n), front_m: shellFront(n), passes: shellPasses(s.kind, n),
        job: Array.from(new Uint32Array(shellJob(s, pc, 0, n))), mapSlope: s.kind === 2 || s.kind === 3 ? 0 : s.slope };
    }) };
});
const tables = new Float32Array(4 * (12 + VT_SYSTEM_ROWS + VT_SHELL_ROWS));
tables.set(dustFieldUniform(sceneDust(ctx)), 4 * 12); tables.set([0, 1, kpc, 1], 4 * (12 + 12)); tables.set([1e-3, 5, 64, 0.1], 4 * (12 + 13));
const tree = new VtTree();
tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-4, -4, -1], aabbHi: [4, 4, 1], rootLevel: -2, maxLevel: 4, kpcPerUnit: kpc, tableRow: 12, lightRow: 12 } as never);
process.stdout.write(JSON.stringify({ fronts: want.fronts ?? false, reads: want.reads ?? false, code: [fieldSrc, traverseSrc, nebSrc, dustIrSrc, sampleSrc, pnSrc].map(strip).join('\n') + (want.reads ? counted(tuned(marchSrc)) + probeSrc.replace('shot[id.x + n * id.y] = o;', 'o.w = rm_n.x + 512.0 * rm_n.y + 65536.0 * rm_n.z; shot[id.x + n * id.y] = o;') : tuned(marchSrc) + probeSrc), build: VT_SHELL_BUILD_WGSL, jobs, pcPerUnit: pc,
  tables: Array.from(tables), shellRow: 12 + VT_SYSTEM_ROWS, systems: Array.from(new Uint32Array(tree.systemBuffer().buffer)), lut: Array.from(gamerLut(GAMER_DEFAULTS)), stir: Array.from(stirTile(1.33)), stirN: STIR_N }));
