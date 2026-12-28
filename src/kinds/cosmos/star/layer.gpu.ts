// source: cloud/stars-look-3, docs/ports/port-stars-holes.md
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { BodyFrame } from '../../../engine/simulate/worlds/frame';
import type { PartLayer } from '../../../engine/render/worlds/trace-part.gpu';
import { type BodyScene } from '../../../engine/simulate/worlds/scene';
import { STARS, StarRows, STAR_ROWS, starRows, starPart } from './flares';

export class StarLayer implements PartLayer {
  readonly part = starPart; private readonly data: GPUBuffer; private readonly rows = new Float32Array(STARS * STAR_ROWS * 4);
  constructor(private readonly device: GPUDevice) { this.data = device.createBuffer({ label: 'star surfaces', size: this.rows.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); }
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.star); }
  wanted(scene: BodyScene) { return StarLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 19, resource: { buffer: this.data } }]; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene): void {
    const wide = f.order.map((s, row) => ({ s, row, a: s.radiusM / Math.hypot(...f.eyeKm[row]!) })).filter(x => x.s.star).sort((x, y) => y.a - x.a || (x.s.id < y.s.id ? -1 : 1)).slice(0, STARS);
    this.rows.fill(0);
    for (let k = 0; k < STARS; k++) { this.rows[k * STAR_ROWS * 4 + StarRows.float('x', 'ball')] = -1; const x = wide[k]; if (x) starRows(x.s, x.s.star!, x.row, f.view, bands, scene.time, this.rows.subarray(k * STAR_ROWS * 4, (k + 1) * STAR_ROWS * 4)); }
    this.device.queue.writeBuffer(this.data, 0, this.rows);
  }
  destroy(): void { this.data.destroy(); }
}
