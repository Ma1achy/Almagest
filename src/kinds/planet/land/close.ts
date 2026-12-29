/**
 * The ground close by, made of the engine's materials (engine/matter/ground.ts, kinds/planet/land/shaders/ground-matter.wgsl): an optional part of the trace, for lands that say `close`.
 * Without it the trace, its bindings and its buffers are what they were.
 */
import { NEAR_BYTES, groundEye, groundMatterCode, groundWords, type GroundPlace } from '../../../engine/matter/ground';
import groundMatterWgsl from './shaders/ground-matter.wgsl?raw';
import type { Bands, BodyFrame } from '../../../engine/body/frame';
import type { PartLayer, TracePart } from '../../../engine/body/parts';
import type { BodyScene, Sphere } from '../../../engine/body/scene';
import { listOf } from './relief';
import { causesOf } from './causes';
import type { LandStore } from './store';

export const closePart: TracePart = { id: 'close', module: groundMatterCode(groundMatterWgsl), at: { lie: 'o = ground_near(o, off);' } };
/** Higher than this over a sphere no pixel is as small as a pebble, m: over the highest ground and what a long lens sees from there. */
const NEAR_M = 1e5, NOWHERE: GroundPlace = { seed: 0, gravity: 1, ageGyr: 0, air: false, rainMm: 0 };
// source: history/world.ts, mean annual metres of rain to millimetres a day.
const dailyRainMm = (annualM: number) => annualM * 1000 / 365;
export function placeOf(s: Pick<Sphere, 'land' | 'air'>): GroundPlace {
  const land = s.land!, { ageGyr, climate } = causesOf(land);
  return {
    seed: land.seed, gravity: land.gravity, ageGyr,
    air: land.forcing || land.planet ? climate.p > 1 : !!s.air, rainMm: dailyRainMm(climate.rain),
  };
}

export class CloseGround implements PartLayer {
  readonly part = closePart;
  /** The store that says which ground is near: given before each `write`. */
  land: LandStore | null = null;
  private readonly data: GPUBuffer; private of = '';
  constructor(private readonly device: GPUDevice) { this.data = device.createBuffer({ label: 'ground materials', size: NEAR_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); }
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.land?.close); }
  wanted(scene: BodyScene) { return CloseGround.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 23, resource: { buffer: this.data } }]; }
  write(_f: BodyFrame, bands: Bands): void {
    const g = this.land?.under, near = g?.sphere.land?.close && g.highM < NEAR_M, q = this.device.queue;
    if (!g || !near) { q.writeBuffer(this.data, 0, groundEye([0, 0, 0], 0, -1, NOWHERE)); return; }
    const place = placeOf(g.sphere), soils = listOf(g.sphere.land!), key = JSON.stringify([place, bands, soils]);
    if (key !== this.of) { this.of = key; q.writeBuffer(this.data, 0, groundWords(soils, place, bands)); }
    q.writeBuffer(this.data, 0, groundEye(g.n, g.sphere.radiusM, g.row, place));
  }
  destroy(): void { this.data.destroy(); }
}
