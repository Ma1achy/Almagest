/**
 * Shadows of things on what the trace of the spheres draws: an optional part, there where things stand or are wanted. Trees, isles and houses hide the strongest sun from
 * ground, water, mist and the air near the eye. Who stands in the way is known from the sun view (engine/light), the same that the things ask themselves; it is brought up to date before the
 * trace runs. Only direct light is dimmed, each light once: where this part is drawn the join leaves the ground alone (engine/surface/join.wgsl, ground_keeps).
 *
 * Not `sunview` (exp/cloud-ports): that one holds the shadows of land and cloud in the haze.
 */
import thingsWgsl from '../../engine/light/things.wgsl?raw';
import viewWgsl from '../../engine/light/view.wgsl?raw';
import lampViewWgsl from '../../engine/light/lamp-view.wgsl?raw';
import type { SunView } from '../../engine/light/sun';
import type { PartLayer, TracePart } from './parts';
import type { TableRoom } from './tables';

const AIR = '(eye + b.dir * b.dist) * 1e3, d, last * 1e3, t * 1e3)';
/** Of the few strongest lamps near the eye: what each place says, here and in the text of things (engine/surface/pipes.ts). */
export const LAMP_SHADES = {
  lamp_on: 'lit *= lamp_share(i, p, n, air.lamps[2u * i].w);',
  lamp_air: 'lit *= lamp_share_air(i, from_ + d * t);',
  lamp_mist: 'lit *= lamp_share_air(j, at);',
  lamp_sea: 'lit *= lamp_share(i, p, n, air.lamps[2u * i].w);',
  lamp_sea_air: 'lit *= lamp_share_air(i, d * t);',
} as const;
export const thingSunPart: TracePart = { id: 'thingsun', tables: 1, module: `${thingsWgsl}\n${viewWgsl}\n${lampViewWgsl}`, at: {
  begin: 'thing_sun_read(id.xy);',
  beam: 'beam *= view_share(d * hit.far * 1e3, n_view, k);',
  haze_sun: `l.light *= thing_sun_along(k, ${AIR};`,
  mist_suns: 'thing_sun_beams = beams;',
  mist_sun: 'if (sun_view.src < suns) { beams[sun_view.src] = thing_sun_beams[sun_view.src] * thing_sun_air(eye + d * t); }',
  life_ground: 'thing_sun_here = vec4f(d * hit.far * 1e3, 1.0);',
  life_round: 'thing_sun_here.w = 0.0;',
  life_sea: 'thing_sun_here = vec4f(d * far * 1e3, 1.0);',
  life_sun: 'if (thing_sun_here.w > 0.0) { o.beams[k] *= view_share(thing_sun_here.xyz, n, k); }',
  ...LAMP_SHADES,
  life_haze: `lit *= thing_sun_along(k, ${AIR};`,
} };

/** The rows of the sun view as a table holds them: the number of its source as a number, -1 for none. */
export function thingSunRows(words: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  const f = words.slice(), src = new Uint32Array(words.buffer)[3]!;
  f[3] = src === 0xffffffff ? -1 : src;
  return f;
}

export class ThingSunLayer implements PartLayer {
  readonly part = thingSunPart;
  private bound: GPUTexture | null = null;
  constructor(private readonly sun: () => SunView) {}
  /** The pass says so, by what stands in the world (pass.ts, `thingsIn`). */
  wanted() { return true; }
  write(): void { /* `shade`, when the things of this picture are known. */ }
  entries(): GPUBindGroupEntry[] {
    const { depth, sampler } = this.sun(); this.bound = depth;
    return [{ binding: 32, resource: depth.createView({ dimension: '2d-array' }) }, { binding: 33, resource: sampler }];
  }
  /** After the things of this picture are chosen. True: the view has another texture and must be bound again. */
  shade(room: TableRoom): boolean {
    const s = this.sun(); room.few(0, thingSunRows(s.told));
    return s.depth !== this.bound;
  }
  destroy(): void { /* The sun view belongs to the things' host. */ }
}
