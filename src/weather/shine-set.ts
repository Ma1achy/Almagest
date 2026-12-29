/** The light of grown clouds on the chip: the grids that the core has solved (core.ts `shine`), as march/shine.wgsl reads them. */
import type { ShineAt, Shone } from './core';
import { frameAt, type V3 } from './march/sky';

export const SHINE_BYTES = 16 * (4 + 4 + 6), SHINE_BLOCKS = 5;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Struct Shine of shine.wgsl. `eye`: direction of the point under it, which the frame stands on. */
export function shineWords(o: { radiusKm: number; eye: V3; at: ShineAt; shapes: readonly ArrayLike<number>[]; kinds: ArrayLike<number> }): Float32Array<ArrayBuffer> {
  const f = new Float32Array(SHINE_BYTES / 4), Z = o.eye, [E, N] = frameAt(Z), [e, n] = frameAt(o.at.c), on = (v: V3): V3 => [dot(v, E), dot(v, N), dot(v, Z)], a = o.shapes[0]!;
  f.set([o.at.c, e, n].flatMap(v => [...on(v), dot(v, Z) * o.radiusKm])); f.set([a[8]!, a[9]!, a[10]!, a[2]! * a[7]!], 12);
  o.shapes.forEach((s, i) => f.set([s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, s[6]!, s[7]!], 16 + 8 * i)); f.set(o.kinds, 32); return f;
}
export class ShineSet {
  private readonly textures: GPUTexture[]; private readonly sampler: GPUSampler; private u: GPUBuffer | null = null;
  constructor(private readonly d: GPUDevice, private readonly radiusKm: number, private readonly at: ShineAt, private readonly s: Shone) {
    const T = GPUTextureUsage, usage = T.TEXTURE_BINDING | T.COPY_DST, solid = (label: string, format: GPUTextureFormat, bytes: number, size: readonly [number, number, number], data: Uint32Array<ArrayBuffer>) => { const t = d.createTexture({ label, dimension: '3d', format, size, usage }); d.queue.writeTexture({ texture: t }, data, { bytesPerRow: bytes * size[0], rowsPerImage: size[1] }, size); return t; };
    const flat = (label: string, format: GPUTextureFormat, bytes: number, size: readonly [number, number], data: ArrayBufferView<ArrayBuffer>) => { const t = d.createTexture({ label, format, size, usage }); d.queue.writeTexture({ texture: t }, data, { bytesPerRow: bytes * size[0] }, size); return t; }, dims = s.grids.map(g => [g.shape[0]!, g.shape[1]!, g.shape[2]!] as const);
    const clear = new Float32Array(s.grids.reduce((n, g) => n + g.clear.length, 0)); let o = 0; for (const g of s.grids) { clear.set(g.clear, o); o += g.clear.length; }
    this.textures = [...s.grids.map((g, i) => solid('light of grown clouds', 'rgba16float', 8, [dims[i]![0], dims[i]![1], SHINE_BLOCKS * dims[i]![2]], g.light)), ...s.grids.map((g, i) => solid('star depth of grown clouds', 'rg16float', 4, [2 * dims[i]![0], 2 * dims[i]![1], 2 * dims[i]![2]], g.deep)),
      flat('light of the clear air', 'rgba32float', 16, [4, clear.length / 16], clear), flat('turns of cloud light', 'rgba16float', 8, [256, 96], s.turns)];
    this.sampler = d.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  }
  get bytes(): number { return this.s.grids.reduce((n, g) => n + g.light.byteLength + g.deep.byteLength, 0); }
  /** Bindings 21 to 28 for an eye. */
  entries(eye: V3): GPUBindGroupEntry[] {
    const u = this.u ??= this.d.createBuffer({ label: 'light of grown clouds', size: SHINE_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.d.queue.writeBuffer(u, 0, shineWords({ radiusKm: this.radiusKm, eye, at: this.at, shapes: this.s.grids.map(g => g.shape), kinds: this.s.kinds }));
    return [{ binding: 21, resource: { buffer: u } }, ...this.textures.map((t, i) => ({ binding: 22 + i, resource: t.createView() })), { binding: 28, resource: this.sampler }];
  }
  destroy(): void { for (const t of this.textures) t.destroy(); this.u?.destroy(); }
}
