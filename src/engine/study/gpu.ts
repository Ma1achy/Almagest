/** The scene's one studied nebula on the card: its prim in the tree, its numbers and its maps, in the places of the stored flows, which such a scene does not have. */
import { retire } from '../gpu/memory/retired';
import { VtPrimKind } from '../volume/layout';
import { fineCentre, type VtPrimSource } from '../volume/prim-source';
import { deviceMemoryBudget } from '../gpu/memory/budget';
import { studyBuild, type StudyId } from './index';
import { makeEdge } from './edge/map';
import { makeNet } from './net/map';
import { knotList, LIST_ROWS } from './planetary/map';
import { makePlanetary, planetaryGrid } from './planetary/make';
import { studyPlace } from './place';
import { StudyRows } from './rows';
import type { StudyBuild, V3 } from './types';
import { studyPower, studyUniform } from './uniform';
import { noteFault } from '../../core/spawn';

export interface StudyMaps { texture: GPUTexture; list?: GPUTexture }
export class VtStudy {
  readonly uniforms: GPUBuffer;
  readonly sampler: GPUSampler;
  private readonly flat: { texture: GPUTexture; map: GPUTexture };
  private maps: StudyMaps | null = null;
  id: StudyId | null = null;
  build: StudyBuild | null = null;
  /** Goes up when the prim, the numbers or the maps change. */
  version = 0;
  /** Its maps are being made. */
  waiting = false;
  onReady?: () => void;
  private colours: readonly Float32Array[] = [];

  constructor(private device: GPUDevice) {
    this.uniforms = device.createBuffer({ label: 'studied nebula', size: 16 * StudyRows.rows, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const usage = GPUTextureUsage.TEXTURE_BINDING;
    this.flat = { texture: device.createTexture({ size: [1, 1, 1], dimension: '3d', format: 'rgba16float', usage }), map: device.createTexture({ size: [1, 1, 1], dimension: '3d', format: 'rgba32uint', usage }) };
  }
  get texture() { return this.maps?.texture ?? this.flat.texture; }
  get map() { return this.maps?.list ?? this.flat.map; }

  set(id: StudyId | null): void {
    if (id === this.id) return;
    this.id = id; this.version++;
    if (this.maps) { retire(this.device, this.maps.texture); if (this.maps.list) retire(this.device, this.maps.list); this.maps = null; }
    this.build = id && studyBuild(id);
    this.write();
    this.seenFrom = '';
    const s = this.build;
    this.waiting = !!(s?.nebula || s?.net || s?.edge);
    if (!s || !this.waiting) return;
    this.making = this.make(s, () => this.build !== s).then(maps => {
      if (!maps) return;
      if (this.build !== s) { maps.texture.destroy(); maps.list?.destroy(); return; }
      this.maps = maps; this.waiting = false; this.version++; this.onReady?.();
    }).catch((e: unknown) => {
      if (this.build === s) { this.waiting = false; this.id = null; this.build = null; this.version++; this.onReady?.(); }
      noteFault('The maps of the studied nebula could not be made; the galaxy is drawn without it.', e instanceof Error ? e.stack ?? e.message : String(e));
    });
  }
  private making: Promise<void> = Promise.resolve();
  /** Resolves when its maps are there, or cannot be. */
  ready(): Promise<void> { return this.making; }
  private async make(s: StudyBuild, gone: () => boolean): Promise<StudyMaps | null> {
    if (s.net) return { texture: await makeNet(this.device, s.net) };
    if (s.edge) { const texture = await makeEdge(this.device, gone); return texture && { texture }; }
    // The old pictures' own grid where it takes no more than a third of what the card may be given, else a coarser one.
    const room = deviceMemoryBudget().budgetBytes / 3, [n, m] = planetaryGrid(room, this.device.limits.maxBufferSize);
    const texture = await makePlanetary(this.device, s.nebula!, this.uniforms, n, m, gone);
    return texture && { texture, list: this.device.createTexture({ label: 'globules', size: [1024, LIST_ROWS, 1], dimension: '3d', format: 'rgba32uint', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }) };
  }
  private seenFrom = '';
  /** Globules are listed by their place on the sky: for the eye in the first galaxy's frame, `pc` parsecs a unit, `pix` the footprint per unit distance. True if the list is new. */
  look(eye: V3, pix: number, pc: number): boolean {
    const s = this.build, list = this.maps?.list;
    if (!s?.nebula || !list) return false;
    const at = `${eye}|${pix}`;
    if (at === this.seenFrom) return false;
    this.seenFrom = at;
    const { centre, axes } = studyPlace(s, pc), off = eye.map((x, i) => (x - centre[i]!) * pc / s.pcPerUnit), own = axes.map(a => a[0] * off[0]! + a[1] * off[1]! + a[2] * off[2]!) as V3;
    this.device.queue.writeTexture({ texture: list }, knotList(s.nebula, own, pix * Math.hypot(...own)), { bytesPerRow: 16384, rowsPerImage: LIST_ROWS }, [1024, LIST_ROWS, 1]);
    return true;
  }
  /** r, g, b of each channel in each band table. */
  see(colours: readonly Float32Array[]): void { this.colours = colours; this.version++; this.write(); }
  private write(): void {
    const s = this.build;
    if (!s) return;
    const rows = studyUniform(s, this.colours, studyPower(s), studyPlace(s, 1).axes);
    this.device.queue.writeBuffer(this.uniforms, 0, rows);
  }
  /** In the first galaxy's frame, whose units are `pc` parsecs. */
  prim(pc: number): VtPrimSource | null {
    const s = this.build;
    if (!s || this.waiting) return null;
    const c = studyPlace(s, pc).centre, r = s.reach * s.pcPerUnit / pc;
    return { kind: VtPrimKind.STUDY, centre: c, rows: fineCentre(c), params: [pc / s.pcPerUnit, pc, r, 0], pad: 2.74 / 16, lo: c.map(x => x - r) as [number, number, number], hi: c.map(x => x + r) as [number, number, number] };
  }
  destroy() { this.uniforms.destroy(); this.flat.texture.destroy(); this.flat.map.destroy(); this.maps?.texture.destroy(); this.maps?.list?.destroy(); }
}
