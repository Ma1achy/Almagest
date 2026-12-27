import { NEAR_BYTES, groundEye, groundWords, type GroundPlace } from '../../../../engine/matter/surface/ground';
import type { Bands } from '../../../../core/light/bands';
import type { BodyFrame } from '../../../../engine/worlds/frame';
import type { PartLayer } from '../../../../engine/worlds/trace-part.gpu';
import type { BodyScene, Sphere } from '../../../../engine/worlds/scene';
import { listOf } from '../../../../makers/worlds/land/ground/relief';
import type { Vector3 } from '../../../../core/light/sunlight';
import { closePart, placeOf } from '../placement';

/** Higher than this over a sphere no pixel is as small as a pebble, m: over the highest ground and what a long lens sees from there. */
const NEAR_M = 1e5, NOWHERE: GroundPlace = { seed: 0, gravity: 1, ageGyr: 0, air: false, rainMm: 0 };

export class CloseGround implements PartLayer {
  readonly part = closePart;
  land: { readonly under: { sphere: Sphere; highM: number; row: number; n: Vector3 } | null } | null = null;
  private readonly data: GPUBuffer; private of = '';
  constructor(private readonly device: GPUDevice) { this.data = device.createBuffer({ label: 'ground materials', size: NEAR_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); }
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.land?.close); }
  wanted(scene: BodyScene) { return CloseGround.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 23, resource: { buffer: this.data } }]; }
  write(_f: BodyFrame, bands: Bands): void {
    const g = this.land?.under, near = g?.sphere.land?.close && g.highM < NEAR_M, q = this.device.queue;
    if (!g || !near) { q.writeBuffer(this.data, 0, groundEye([0, 0, 0], 0, -1, NOWHERE)); return; }
    const place = placeOf(g.sphere), key = JSON.stringify([place, bands, !!g.sphere.land!.planet]);
    if (key !== this.of) { this.of = key; q.writeBuffer(this.data, 0, groundWords(listOf(g.sphere.land!), place, bands)); }
    q.writeBuffer(this.data, 0, groundEye(g.n, g.sphere.radiusM, g.row, place));
  }
  destroy(): void { this.data.destroy(); }
}
