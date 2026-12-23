// Everything the GPU check of the shells needs, as JSON (run with vite-node): shader code, buffers, build passes.
// Input (argv 2): [{ kind, seed, px, n }]. The gas is the galaxy's own field; the disc's slow gradient is left out.
import fieldSrc from '../../src/shaders/photometric/dust-field.wgsl?raw';
import traverseSrc from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import nebSrc from '../../src/shaders/photometric/volume/vt-neb.wgsl?raw';
import dustIrSrc from '../../src/shaders/photometric/volume/dust-ir.wgsl?raw';
import sampleSrc from '../../src/shaders/photometric/volume/vt-sample.wgsl?raw';
import hiiSrc from '../../src/shaders/photometric/volume/hii-march.wgsl?raw';
import marchSrc from '../../src/shaders/photometric/volume/remnant-march.wgsl?raw';
import probeSrc from './gpu-probe.wgsl?raw';
import { dustFieldUniform, defaultDustFieldParams } from '../../src/photometric/physics/dust/field';
import { gamerLut, GAMER_DEFAULTS } from '../../src/photometric/physics/dust/gamer';
import { STIR_N, stirTile } from '../../src/photometric/physics/nebular/stir';
import { VT_SHELL_BUILD_WGSL } from '../../src/photometric/volume/fill';
import { VT_SHELL_ROWS, VT_SYSTEM_ROWS } from '../../src/photometric/volume/layout';
import { VtTree } from '../../src/photometric/volume/tree';
import { shellPasses, shellSteps, shellWorkFloats, shellJob, shellRows } from '../../src/photometric/volume/remnant-gpu';
import type { Shell } from '../../src/photometric/volume/remnants';

const KPC = 4.73, pc = 1000 * KPC;
const strip = (s: string) => s.replace(/^\/\/\s*#import.*$/gm, '');
const oct = /fn hii_oct[\s\S]*?\n}\n/.exec(hiiSrc)![0];
const code = [fieldSrc, traverseSrc, nebSrc, dustIrSrc, sampleSrc].map(strip).join('\n') + '\n@group(1) @binding(25) var t_stir: texture_3d<f32>;\n' + oct + marchSrc + probeSrc;

const wants = JSON.parse(process.argv[2]!) as { kind: number; seed: number; n?: number; soft?: number; slope?: number; cover?: number; along?: number; stretch?: number; radiusPc?: number; speed?: number }[];
let r = 1; const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 2 ** 32; };
const unit = (): [number, number, number] => { const z = 2 * rnd() - 1, a = 6.2831853 * rnd(), q = Math.sqrt(1 - z * z); return [q * Math.cos(a), q * Math.sin(a), z]; };
const jobs = wants.map(w => {
  r = w.seed * 7919 + 13; for (let i = 0; i < 6; i++) rnd();
  const a = 6.2831853 * rnd(), R = 1 + 0.8 * rnd(), k = w.kind;
  const s: Shell = { id: 'x', kind: k, centre: [R * Math.cos(a), R * Math.sin(a), 0.02 * (rnd() - 0.5)], radiusPc: w.radiusPc ?? [20, 8, 2, 3, 6, 6.6][k]!, ageKyr: 1,
    speed: w.speed ?? 110 + 130 * rnd(), n: 1, ha: 1, o3: 1, synchrotron: 0, cover: w.cover ?? [0.15 + 0.35 * rnd(), 0.1 + 0.15 * rnd(), 0.6, 1, 0.65, 0.5][k]!,
    soft: w.soft ?? [0.35 + 0.35 * rnd(), 0.15, 0.15, 0, 0.35, 0.25][k]!, slope: w.slope ?? [0.035 + 0.05 * rnd(), 0.02, 0.02, 0, 0.06, 0.04][k]!, along: w.along ?? 0.18 + 0.5 * rnd(),
    field: unit(), axis: unit(), stretch: w.stretch ?? [0, 0, 0, 0.4, 0.3, 0.2][k]!, key: w.seed };
  const n = w.n ?? 256, view = unit();
  const rows = shellRows(s); rows.set([1, 1, 0, rows[11]!], 8);   // unit light, so the pictures must sum to 1
  return { n, view, pcPerUnit: pc, centre: s.centre, radiusPc: s.radiusPc, steps: shellSteps(n), rows: Array.from(rows),
    work: shellWorkFloats(n), passes: shellPasses(k, n), job: Array.from(new Uint32Array(shellJob(s, pc, 0, n))), mapSlope: k === 2 || k === 3 ? 0 : s.slope };
});
const tables = new Float32Array(4 * (12 + VT_SYSTEM_ROWS + VT_SHELL_ROWS));
tables.set(dustFieldUniform(defaultDustFieldParams(KPC)), 4 * 12); tables.set([0, 1, KPC, 1], 4 * (12 + 12)); tables.set([1e-3, 5, 64, 0.1], 4 * (12 + 13));
const tree = new VtTree();
tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-4, -4, -1], aabbHi: [4, 4, 1], rootLevel: -2, maxLevel: 4, kpcPerUnit: KPC, tableRow: 12, lightRow: 12 } as never);
process.stdout.write(JSON.stringify({ code, build: VT_SHELL_BUILD_WGSL, jobs, tables: Array.from(tables), shellRow: 12 + VT_SYSTEM_ROWS,
  systems: Array.from(new Uint32Array(tree.systemBuffer().buffer)), lut: Array.from(gamerLut(GAMER_DEFAULTS)), stir: Array.from(stirTile(1.33)), stirN: STIR_N }));
