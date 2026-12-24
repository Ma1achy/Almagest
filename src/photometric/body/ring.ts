/**
 * Rings of planets in the body trace: flat sheets of grains with their depth by radius in a texture, lit from both sides, shaded by the planet and shading it.
 * Their code goes into the trace only when a scene has rings: without them the shader, its bindings and its buffers are what they were.
 */
import ringWgsl from '../../shaders/photometric/body/ring.wgsl?raw';
import type { Ring } from '../../universe/systems/record';
import { BALL_FLOATS, type Bands, type BodyFrame } from './frame';
import type { V3 } from './light';
import { radiance, sentAt, type Sphere } from './scene';

/** Ringed planets drawn at once; texels across a ring, and rows of halved ones for smaller pictures of it. */
export const RINGS = 3, ACROSS = 1024, LEVELS = 6;
const FLOATS = 20;

/** The trace with rings in it. Each place it changes must be there once, or it refuses. */
export function withRings(trace: string): string {
  const once = (code: string, from: string, to: string) => { if (code.split(from).length !== 2) throw new Error(`The body trace has not one "${from}"`); return code.replace(from, () => to); };
  let code = once(trace, 'fn light_at(', 'fn light_bare(');
  code = once(code, 'let b = balls[i];', 'let b = balls[i];\n    if (rings_left > 0u) { rings_upto(ring_limit(b, d, p, len), &light, &through, &dist); }');
  code = once(code, 'var dist = 0.0;', 'var dist = 0.0;\n  rings_meet(d, p, len, pixel);');
  return once(code, 'if (dist == 0.0 && any(through', 'if (rings_left > 0u) { rings_upto(1e37, &light, &through, &dist); }\n  if (dist == 0.0 && any(through') + '\n' + ringWgsl;
}

const hash = (n: number, seed: number) => { let x = Math.imul(n, 374761393) + Math.imul(seed, 668265263) >>> 0; x = Math.imul(x ^ x >>> 13, 1274126177) >>> 0; return ((x ^ x >>> 16) >>> 0) / 4294967295; };
function noise(x: number, seed: number, octaves: number): number {
  let sum = 0, a = 1;
  for (let k = 0; k < octaves; k++, a *= .72, x *= 2.03) { const y = x + 17.3 * k, j = Math.floor(y), t = y - j, s = t * t * t * (t * (6 * t - 15) + 10); sum += a * ((hash(j, seed + 101 * k) * (1 - s) + hash(j + 1, seed + 101 * k) * s) * 2 - 1); }
  return sum * .9;
}
const edge = (x: number, at: number, w: number) => .5 * (1 + Math.tanh((x - at) / w));
/** Depth, share of clean bright grains and share of fine dust at `n` places from the inner edge to the outer: ringlets of every size, gaps cleared by small moons, soft ends (cloud/rings-ice-2, ringrecord.py). */
export function profile(r: Ring, n = ACROSS): Float32Array {
  const out = new Float32Array(4 * n), gaps = Array.from({ length: 1 + Math.floor(3 * hash(1, r.seed)) }, (_, k) => [.15 + .75 * hash(10 + k, r.seed), .004 + .025 * hash(20 + k, r.seed) ** 2] as const), thick = Math.min(1, r.depth * 4);
  for (let i = 0; i < n; i++) {
    const x = (i + .5) / n, broad = noise(4 * x, r.seed, 2), fine = noise(14 * x, r.seed + 7, 6);
    let depth = r.depth * Math.exp(.75 * broad + .42 * fine) * edge(x, .012, .005) * edge(-x, -.988, .004);
    for (const [at, w] of gaps) depth *= 1 - .995 * thick * edge(x, at - w, .0015) * edge(-x, -at - w, .0015);
    // Where little lies, stones darken; thick bands grind themselves clean.
    out.set([depth, Math.min(1, Math.max(0, .55 + .3 * broad + .1 * fine + .15 * Math.log10(Math.max(r.depth, 1e-3)))), r.depth < .01 ? .6 : .04, 0], 4 * i);
  }
  return out;
}

const ICE = [[.35, .5], [.4, .6], [.48, .78], [.55, .88], [.65, .94], [.9, .95], [1.2, .9], [1.5, .35], [2, .2], [3, .05], [5, .05]] as const, DIRT = [[.35, .06], [.45, .1], [.55, .14], [.65, .18], [.9, .22], [2.2, .25], [5, .08]] as const, STONE = [[.35, .12], [.45, .2], [.55, .29], [.65, .37], [.9, .43], [2.2, .45], [5, .08]] as const;
const mean = (bands: Bands, c: number, f: (um: number) => number) => { let s = 0, a = 0; for (const [um, w] of bands.channels[c]!) { s += w * f(um / (1 + bands.z)); a += w; } return a ? s / a : 0; };

export class RingLayer {
  readonly data: GPUBuffer; texture: GPUTexture; private of: string[] = [];
  constructor(private readonly device: GPUDevice) {
    this.data = device.createBuffer({ label: 'rings', size: 16 + RINGS * FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.texture = device.createTexture({ label: 'ring depths', format: 'rgba32float', size: [ACROSS, RINGS * LEVELS], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  }
  get bytes() { return this.data.size + ACROSS * RINGS * LEVELS * 16; }
  /** The rings of this frame, widest in the picture first. */
  write(f: BodyFrame, bands: Bands): void {
    const ringed = f.order.map((s, row) => ({ s, row, size: s.ring ? s.ring.outer / Math.hypot(...f.eyeKm[row]!) : 0 })).filter(x => x.s.ring).sort((a, b) => b.size - a.size || (a.s.id < b.s.id ? -1 : 1)).slice(0, RINGS), out = new Float32Array(this.data.size / 4);
    new Uint32Array(out.buffer)[0] = ringed.length;
    ringed.forEach(({ s, row }, k) => {
      const r = s.ring!, key = JSON.stringify([r]), o = 4 + k * FLOATS, B = row * BALL_FLOATS, T = this.warmth(s);
      if (this.of[k] !== key) { this.of[k] = key; this.put(k, r); }
      out.set([f.balls[B + 20]!, f.balls[B + 21]!, f.balls[B + 22]!, r.inner / 1e3, r.outer / 1e3], o);
      new Uint32Array(out.buffer)[o + 5] = row;
      const bright = [0, 1, 2].map(c => mean(bands, c, um => r.ice * sentAt(ICE, um) + (1 - r.ice) * sentAt(STONE, um))) as V3, dark = [0, 1, 2].map(c => mean(bands, c, um => sentAt(DIRT, um) * (1 + r.ice))) as V3;
      out.set([...bright, 0], o + 8); out.set([...dark, 0], o + 12);
      out.set([0, 1, 2].map(c => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0)), o + 16);
    });
    this.device.queue.writeBuffer(this.data, 0, out);
  }
  /** Grains take light on one side and send heat out on all. */
  private warmth(s: Sphere): number { return s.ring!.kelvin; }
  private put(k: number, r: Ring): void {
    let row = profile(r), n = ACROSS;
    for (let l = 0; l < LEVELS; l++) {
      const line = new Float32Array(4 * ACROSS); line.set(row);
      this.device.queue.writeTexture({ texture: this.texture, origin: [0, k * LEVELS + l] }, line, { bytesPerRow: 16 * ACROSS }, [ACROSS, 1]);
      const next = new Float32Array(2 * n); n /= 2;
      // The mean of what passes, not of the depth: a wide pixel sees through its gaps.
      for (let i = 0; i < n; i++) { const a = 8 * i, b = a + 4; next[4 * i] = -Math.log((Math.exp(-row[a]!) + Math.exp(-row[b]!)) / 2); next[4 * i + 1] = (row[a + 1]! + row[b + 1]!) / 2; next[4 * i + 2] = (row[a + 2]! + row[b + 2]!) / 2; }
      row = next;
    }
  }
  destroy(): void { this.data.destroy(); this.texture.destroy(); }
}
