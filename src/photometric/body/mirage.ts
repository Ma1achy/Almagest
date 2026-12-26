/** Looks through a long lens over hot ground, bent and shaken by the warm air on it (mirage.wgsl): an optional part of the trace, for a place whose state asks for it. */
import mirageWgsl from '../../shaders/photometric/body/mirage.wgsl?raw';
import { EFFECTS } from '../../ground/effects/index';
import type { PartLayer, TracePart } from './parts';
import type { BodyScene } from './scene';

export const miragePart: TracePart = { id: 'mirage', module: mirageWgsl, at: { begin: 'd = mirage_way(d);' } };
/** Its numbers lie among the effect's. */
export class MirageLayer implements PartLayer {
  readonly part = miragePart;
  static wanted(s: BodyScene) { return s.spheres.some(x => !!EFFECTS[x.land?.place?.effect ?? '']?.bent); }
  wanted(s: BodyScene) { return MirageLayer.wanted(s); }
  write(): void {} entries(): GPUBindGroupEntry[] { return []; } destroy(): void {}
}
