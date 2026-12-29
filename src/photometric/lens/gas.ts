/**
 * Gas that feeds the hole one falls into (relativity study, gas.py: Gas, tile): its numbers, worked out here, and its structure, made on the card from a seed by lens/gas-tile.wgsl a slice at a time.
 * A starving hole and a fed one differ in one number, how opaque the gas is. The march along the light's path is lens/gas.wgsl.
 */
import { computePipeline } from '../gpu/pipelines';
import { rMinus, roundOrbit } from './fall';
import passesWgsl from '../../shaders/photometric/lens/passes.wgsl?raw';
import tileWgsl from '../../shaders/photometric/lens/gas-tile.wgsl?raw';

/** `tau`: opacity straight down at the gas's brightest radius: 9 fed, 1.2e-11 starving. `seed`: of its structure. */
export interface FallingGas { tau: number; seed?: number }
/** Of the old study: temperature at the brightest radius, K; outer edge, GM/c^2; thickness, a share of the radius; how long a pattern lives, GM/c^3, and how fast it drifts in. */
const T0 = 5600, OUTER = 26, THICK = .036, LIFE = 150, INFLOW = .012, SEED = 5, ROWS = 6000;
/** Innermost steady round orbit. */
export function isco(a: number): number { const z1 = 1 + Math.cbrt(1 - a * a) * (Math.cbrt(1 + a) + Math.cbrt(1 - a)), z2 = Math.sqrt(3 * a * a + z1 * z1); return 3 + z2 - Math.sign(a || 1) * Math.sqrt((3 - z1) * (3 + z1 + 2 * z2)); }
/** What the gas does round a hole of this spin: energy and turning of its plunge, and time and azimuth since the edge by ln of the radius, from the depth outwards. */
export function gasWays(a: number, n = ROWS): { ri: number; E: number; L: number; from: number; to: number; rows: Float32Array<ArrayBuffer> } {
  const ri = isco(a), L = roundOrbit(ri, a).L * .985, D = ri * ri - 2 * ri + a * a; let lo = .3, E = 1.2;
  // the energy with which gas of that turning drifts over the edge at 0.4 % of light's speed
  for (let i = 0; i < 80; i++) { const e = (lo + E) / 2, P = e * (ri * ri + a * a) - a * L; if (P * P - D * ((L - a * e) ** 2 + ri * ri) < (4e-3 * ri * ri) ** 2) lo = e; else E = e; }
  const deep = Math.max(rMinus(a) * 1.02, .004), r = (i: number) => ri * (deep / ri) ** (i / (n - 1)), K = (a * E - L) ** 2, rows = new Float32Array(2 * n); let t = 0, turned = 0;
  for (let i = 1; i < n; i++) {
    const r0 = r(i - 1), r1 = r(i), m = Math.sqrt(r0 * r1), P = E * (m * m + a * a) - a * L, R = Math.sqrt(Math.max(P * P - (m * m - 2 * m + a * a) * (K + m * m), 1e-9)), A = P + R, d = (r0 - r1) / R;
    t += (a * (L - a * E) + (m * m + a * a) * (K + m * m) / A + R) * d; turned += (L - a * E + a * (K + m * m) / A) * d; rows[2 * (n - 1 - i)] = t; rows[2 * (n - 1 - i) + 1] = turned;
  }
  return { ri, E, L, from: Math.log(deep), to: Math.log(ri), rows };
}
/** Struct Gas of gas.wgsl. `own`: 1 with colour and beaming of the eye's own motion; `ref`: how far the eye's own frequency is the measure; `time`: the eye's Kerr-Schild time. */
export const gasRows = (a: number, w: ReturnType<typeof gasWays>, gas: FallingGas, own: number, ref: number, time: number): number[] => [a, w.ri, w.E, w.L, OUTER, THICK, gas.tau, T0, LIFE, INFLOW, own, ref, w.from, w.to, w.rows.length / 2, time];
/** Inside, and just outside, no eye can hover: there its own frequency is the measure (fly.py, frame). */
export const ownMeasure = (r: number, rp: number) => { const t = Math.min(Math.max((r / rp - 1) / .4, 0), 1); return 1 - t * t * t * (t * (6 * t - 15) + 10); };

/** Numbers of the tile and of each of its coarser copies, and words of all: two to a word. */
export const LEVELS = [0, 1, 2, 3, 4].map(k => 1024 * 1536 * 9 / 4 ** k), WORDS = LEVELS.reduce((s, n) => s + n / 2, 0);
/** Mean of the raw structure of seed 5. That of seed 6 is .2883: another seed's gas is thicker or thinner by a few hundredths. */
const MEAN = .2977474331855774;
/** Words made in one pass, and passes a picture. */
const SLICE = 1 << 17, AT_ONCE = 6;
export const tileCode = `${passesWgsl}\n${tileWgsl}`;
const TILE_PIPES = { tile_main: 'gas structure', half_main: 'gas structure, coarser' } as const;
/** The structure and, before it, the plunge table, in one buffer: made once for a seed and kept while such a hole is seen. */
export class GasStore {
  private buffer: GPUBuffer | null = null; private pipes: Record<keyof typeof TILE_PIPES, GPUComputePipeline> | null = null; private asked = false; private lost = false;
  private readonly heads: GPUBuffer[] = []; private of = ''; private seed = -1; private level = 0; private first = 0;
  constructor(private readonly device: GPUDevice, private readonly ready: () => void) {}
  get done() { return this.level >= LEVELS.length; }
  get waits() { return !!this.buffer && !this.done && !this.lost; }
  /** What gas.wgsl reads, or null while it is made. */
  at(a: number, ways: ReturnType<typeof gasWays>, seed = SEED): GPUBuffer | null {
    const d = this.device; if (this.lost) return null;
    this.buffer ??= d.createBuffer({ label: 'gas structure', size: 4 * (2 * ROWS + WORDS), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    if (!this.asked) {
      this.asked = true; const module = d.createShaderModule({ label: 'gas structure', code: tileCode }), make = (entryPoint: keyof typeof TILE_PIPES) => computePipeline(d, TILE_PIPES[entryPoint], { label: TILE_PIPES[entryPoint], layout: 'auto', compute: { module, entryPoint } });
      void Promise.all([make('tile_main'), make('half_main')]).then(([tile_main, half_main]) => { this.pipes = { tile_main, half_main }; }, (e: unknown) => { this.lost = true; console.error('The gas round a hole cannot be made.', e); }).finally(() => this.ready());
    }
    if (this.of !== `${a}`) { this.of = `${a}`; d.queue.writeBuffer(this.buffer, 0, ways.rows); }
    if (this.seed !== seed) { this.seed = seed; this.level = this.first = 0; }
    return this.done ? this.buffer : null;
  }
  /** The next slices. A copy reads the one before it, so each pass is of one level. */
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    if (this.done || !this.buffer || !this.pipes) return;
    for (let k = 0; k < AT_ONCE && !this.done; k++) {
      const all = LEVELS[this.level]! / 2, count = Math.min(SLICE, all - this.first), pipe = this.level ? this.pipes.half_main : this.pipes.tile_main, data = new ArrayBuffer(32); new Uint32Array(data).set([this.first, count, this.level, 2 * ROWS, this.seed]); new Float32Array(data)[5] = MEAN;
      const head = this.heads[k] ??= this.device.createBuffer({ label: 'gas slice', size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(head, 0, data);
      const c = enc.beginComputePass({ label: 'gas structure' }); c.setPipeline(pipe); c.setBindGroup(0, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: head } }, { binding: 1, resource: { buffer: this.buffer } }] })); c.dispatchWorkgroups(Math.ceil(count / 64)); c.end(); between?.();
      this.first += count; if (this.first >= all) { this.first = 0; this.level++; }
    }
    queueMicrotask(this.ready);
  }
  destroy(): void { this.buffer?.destroy(); for (const h of this.heads) h.destroy(); }
}
