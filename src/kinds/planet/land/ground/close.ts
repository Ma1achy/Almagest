/**
 * The ground close by, made of the engine's materials (engine/matter/surface/ground.ts, kinds/planet/land/ground/matter.wgsl): an optional part of the trace, for lands that say `close`.
 * Without it the trace, its bindings and its buffers are what they were.
 */
import { NEAR_BYTES, groundEye, groundMatterCode, groundWords, type GroundPlace } from '../../../../engine/matter/surface/ground';
import groundMatterWgsl from './matter.wgsl?raw';
import type { Bands } from '../../../../core/light/bands';
import type { BodyFrame } from '../../../../engine/worlds/frame';
import type { PartLayer, TracePart } from '../../../../engine/worlds/trace-part.gpu';
import type { BodyScene, Sphere } from '../../../../engine/worlds/scene';
import { listOf } from './relief';
import type { V3 } from '../../../../core/light/sunlight';

export const closePart: TracePart = { id: 'close', module: groundMatterCode(groundMatterWgsl), at: { lie: 'o = ground_near(o, off);' } };
/** Higher than this over a sphere no pixel is as small as a pebble, m: over the highest ground and what a long lens sees from there. */
const NEAR_M = 1e5, NOWHERE: GroundPlace = { seed: 0, gravity: 1, ageGyr: 0, air: false, rainMm: 0 };
/** Rain is as on the Earth where a planet has a sea: enough that lichen and dirt hold, and that water rounds what lies loose. */
export const placeOf = (s: Pick<Sphere, 'land' | 'air'>): GroundPlace => ({ seed: s.land!.seed, gravity: s.land!.gravity, ageGyr: s.land!.oldestGyr, air: !!s.air, rainMm: s.land!.planet && s.land!.planet.water > 0 ? 2 : 0 });

export class CloseGround implements PartLayer {
  readonly part = closePart;
  /** The store that says which ground is near: given before each `write`. */
  land: { readonly under: { sphere: Sphere; highM: number; row: number; n: V3 } | null } | null = null;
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
