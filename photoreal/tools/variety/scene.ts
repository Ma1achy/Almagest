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
import { dustFieldUniform } from '../../src/photometric/physics/dust/field';
import { gamerLut, GAMER_DEFAULTS } from '../../src/photometric/physics/dust/gamer';
import { sceneDust } from '../../src/photometric/physics/gas/birthplace';
import { STIR_N, stirTile } from '../../src/photometric/physics/nebular/stir';
import { findScenario } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { VT_SHELL_BUILD_WGSL } from '../../src/photometric/volume/fill';
import { VT_SHELL_ROWS, VT_SYSTEM_ROWS } from '../../src/photometric/volume/layout';
import { shellJob, shellPasses, shellRows, shellWorkFloats } from '../../src/photometric/volume/remnant-gpu';
import type { Shell } from '../../src/photometric/volume/remnants';
import { VtTree } from '../../src/photometric/volume/tree';

const want = { class: 'remnants', from: 0, count: 100, n: 256, ...JSON.parse(process.argv[2] ?? '{}') } as { class: string; from: number; count: number; n: number; only?: number[]; view?: number; alone?: boolean };
const strip = (s: string) => s.replace(/^\/\/\s*#import.*$/gm, '');
const ctx = generateProceduralSplats(findScenario('milky_way')!.params).structureCtx, kpc = ctx.gas!.kpcPerUnit, pc = 1000 * kpc;
const mix = (h: number) => { h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); return (h ^ h >>> 16) >>> 0; };
const shells = ctx.remnants!.shells, wind = (s: Shell) => s.id[0] === 'w' || s.id[0] === 'o';
const objects = new Map<string, Shell[]>();
for (const s of shells) if ((want.class === 'wind') === wind(s)) { const id = (wind(s) ? 'w' : 's') + /\d+/.exec(s.id)![0]; objects.set(id, [...objects.get(id) ?? [], s]); }
const ids = [...objects.keys()].sort((a, b) => mix(+a.slice(1)) - mix(+b.slice(1))), picked = want.only ?? Array.from({ length: want.count }, (_, i) => want.from + i);
const jobs = picked.filter(i => i < ids.length).map(index => {
  const own = objects.get(ids[index]!)!, seed = +ids[index]!.slice(1), main = own.reduce((a, b) => b.ha + b.o3 > a.ha + a.o3 ? b : a), c = main.centre;
  // Others of the same class that touch it are drawn with it: remnants do overlap.
  const near = want.alone ? [] : [...objects].filter(([id, o]) => id !== ids[index] && 1000 * kpc * Math.hypot(...o[0]!.centre.map((x, a) => x - c[a]!)) < 0.9 * (main.radiusPc + o[0]!.radiusPc)).flatMap(x => x[1]);
  const u = (k: number) => mix(seed + 977 * (k + 1) + 7919 * (want.view ?? 0)) / 2 ** 32, z = 2 * u(0) - 1, a = 2 * Math.PI * u(1), q = Math.sqrt(1 - z * z);
  const all = [...own, ...near], biggest = Math.max(...own.map(s => s.radiusPc));
  return { index, id: ids[index], view: [q * Math.cos(a), q * Math.sin(a), z], roll: 2 * Math.PI * u(2), centre: c, own: own.length, facts: { ...main, neighbours: near.length, kinds: own.map(s => s.kind) },
    shells: all.map(s => {
      // Small shells (a pulsar's bow) get small maps.
      const n = s.radiusPc < 0.3 * biggest ? Math.min(256, want.n) : want.n, rows = shellRows(s), light = [s.ha, s.o3 * (1 + 1 / 2.98), 0]; rows.set([1, 1, 0, rows[11]!], 8);
      return { kind: s.kind, n, centre: s.centre, radiusPc: s.radiusPc, light, synchrotron: s.synchrotron, rows: Array.from(rows), work: shellWorkFloats(n), passes: shellPasses(s.kind, n),
        job: Array.from(new Uint32Array(shellJob(s, pc, 0, n))), mapSlope: s.kind === 2 || s.kind === 3 ? 0 : s.slope };
    }) };
});
const tables = new Float32Array(4 * (12 + VT_SYSTEM_ROWS + VT_SHELL_ROWS));
tables.set(dustFieldUniform(sceneDust(ctx)), 4 * 12); tables.set([0, 1, kpc, 1], 4 * (12 + 12)); tables.set([1e-3, 5, 64, 0.1], 4 * (12 + 13));
const tree = new VtTree();
tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-4, -4, -1], aabbHi: [4, 4, 1], rootLevel: -2, maxLevel: 4, kpcPerUnit: kpc, tableRow: 12, lightRow: 12 } as never);
process.stdout.write(JSON.stringify({ code: [fieldSrc, traverseSrc, nebSrc, dustIrSrc, sampleSrc, pnSrc].map(strip).join('\n') + marchSrc + probeSrc, build: VT_SHELL_BUILD_WGSL, jobs, pcPerUnit: pc,
  tables: Array.from(tables), shellRow: 12 + VT_SYSTEM_ROWS, systems: Array.from(new Uint32Array(tree.systemBuffer().buffer)), lut: Array.from(gamerLut(GAMER_DEFAULTS)), stir: Array.from(stirTile(1.33)), stirN: STIR_N }));
