import type { Vector3 } from '../../../core/math/vec';
import type { FlatView } from '../debug-picture/view';
import type { CustomVolumeGiver, LightScene, VolumeGiver } from './contract';
import { RENEW_RECTS, type PixelRect } from './pack';
import { frameSight, type Sight } from './projection';

const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((i): Vector3 => [i & 1, (i >> 1) & 1, i >> 2]);
// source: OURS, the stars that a galaxy gives away one by one change its glow by less than this, a fortieth of a stop, which no eye sees
const UNSEEN = 0.02;
const near = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]) || Math.abs(x - b[i]!) <= UNSEEN * Math.max(Math.abs(x), Math.abs(b[i]!)));

function merged(all: readonly (PixelRect | undefined)[]): PixelRect[] {
  let rects: PixelRect[] = [];
  for (const rect of all) {
    if (!rect || rects.some(one => covers(one, rect))) continue;
    rects = [...rects.filter(one => !covers(rect, one)), rect];
    if (rects.length > RENEW_RECTS) rects = [together(rects[0]!, rects[1]!), ...rects.slice(2)];
  }
  return rects;
}

interface Place { readonly rect: PixelRect | undefined; readonly numbers: readonly number[] }

function boxPx({ camera, eye }: Sight, least: Vector3, edgeM: number, { width, height, focalPx }: LightScene['view']): PixelRect | undefined {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, behind = 0;
  for (const corner of CORNERS) {
    const [x, y, z] = camera([least[0] + edgeM * corner[0] - eye[0], least[1] + edgeM * corner[1] - eye[1], least[2] + edgeM * corner[2] - eye[2]]);
    if (!(z > 0)) { behind++; continue; }
    left = Math.min(left, width / 2 + focalPx * x / z);
    right = Math.max(right, width / 2 + focalPx * x / z);
    top = Math.min(top, height / 2 + focalPx * y / z);
    bottom = Math.max(bottom, height / 2 + focalPx * y / z);
  }
  if (behind === CORNERS.length) return undefined;
  if (behind) return [0, 0, width, height];
  const rect = [Math.max(0, Math.floor(left) - 1), Math.max(0, Math.floor(top) - 1), Math.min(width, Math.ceil(right) + 1), Math.min(height, Math.ceil(bottom) + 1)] as const;
  return rect[2] > rect[0] && rect[3] > rect[1] ? rect : undefined;
}

// not by the number of its frame, which is another whenever a space comes or goes
const volumeKey = ({ address, hookId, unitM, edge, blocks }: CustomVolumeGiver, filled: (colour: string) => string) =>
  [address, hookId, unitM, edge, blocks?.[0]?.key, blocks?.[1]?.key, blocks?.[1] && filled(blocks[1].key)].join('|');

const HERE: Sight = { eye: [0, 0, 0], camera: point => point, ray: () => [0, 0, 1] };
type Ball = Extract<VolumeGiver['shape'], { type: 'sphere' }>;
const balls = (volumes: readonly VolumeGiver[]) => volumes.every(({ shape }) => shape.type === 'sphere');

const together = (a: PixelRect, b: PixelRect): PixelRect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
export const covers = (a: PixelRect, b: PixelRect) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];

export const sharePx = (rects: readonly PixelRect[], width: number, height: number) => rects.reduce((sum, [left, top, right, bottom]) => sum + (right - left) * (bottom - top), 0) / (width * height);

/** Where in the frame the volumes have come, gone or changed, so that a standing eye keeps all other rays. */
export class RenewedPlaces {
  private places?: ReadonlyMap<string, Place>;
  private lit = '';
  private bodies?: string;
  private far?: ReadonlyMap<string, PixelRect | undefined>;

  constructor(private readonly alone: ReadonlySet<number>) {}

  /** Nothing when the light of the frame hangs together and all of it must be asked for again: bodies, air and what they light. A lone ball of gas is a place of its own. */
  since(scene: LightScene, view: FlatView | undefined, filled: (colour: string) => string): readonly PixelRect[] | 'goes on' | undefined {
    const before = this.places, plain = !scene.surfaces.length && balls(scene.volumes) && !scene.atmospheres.length && !scene.surfaceHits;
    const lit = JSON.stringify([scene.view, scene.far.map(({ address, radianceWm2Sr }) => [address, radianceWm2Sr])]), same = lit === this.lit;
    this.lit = lit;
    const { bodies, far } = this, sightOf = frameSight(view), name = ({ address, hookId }: CustomVolumeGiver) => address + '|' + hookId;
    this.bodies = plain ? undefined : JSON.stringify([scene.view, scene.customVolumes.filter(({ hookId }) => !this.alone.has(hookId)).map(name).sort()]);
    // source: Rybicki & Lightman 1.4, a galaxy far behind a world gives light to the rays that cross it and to no others
    this.far = plain ? undefined : new Map(scene.customVolumes.filter(({ hookId }) => this.alone.has(hookId)).map(volume => [name(volume), boxPx(sightOf(volume.frame), volume.least, volume.edge, scene.view)]));
    if (!plain) {
      this.places = undefined;
      if (this.bodies !== bodies || !far) return undefined;
      const now = this.far!, rects = merged([...now, ...far].filter(([key]) => now.has(key) !== far.has(key)).map(([, rect]) => rect));
      return rects.length ? rects : 'goes on';
    }
    const set = (key: string, rect: PixelRect | undefined, numbers: readonly number[] = []) => {
      const held = before?.get(key);
      places.set(key, held && near(held.numbers, numbers) ? held : { rect, numbers });
    };
    const places = new Map<string, Place>();
    for (const volume of scene.customVolumes) {
      const { least, edge, frame, address } = volume, sight = sightOf(frame), box = (at: Vector3, wide: number) => boxPx(sight, at, wide, scene.view);
      set(volumeKey(volume, filled), box(least, edge), [...volume.params, ...volume.more ?? []]);
      for (const { key, at, radius } of volume.inside ?? []) set([address, key].join('|'), box([at[0] - radius, at[1] - radius, at[2] - radius], 2 * radius));
    }
    for (const volume of scene.volumes) {
      const { address, shape, emissionWm3Sr, extinctionPerM, scatteringWm3Sr } = volume, { centreM: at, radiusM: r } = shape as Ball;
      set(address, boxPx(HERE, [at[0] - r, at[1] - r, at[2] - r], 2 * r, scene.view), [...at, r, ...emissionWm3Sr, ...extinctionPerM, ...scatteringWm3Sr]);
    }
    // a galaxy that has no matter yet stands as an even ball
    for (const { address, frame, position: at, unitM, radiusM, powerW, volumeWhenResolved } of scene.framePoints) {
      const r = radiusM / unitM;
      if (volumeWhenResolved && r > 0) set('ball|' + address, boxPx(sightOf(frame), [at[0] - r, at[1] - r, at[2] - r], 2 * r, scene.view), [r, ...powerW]);
    }
    this.places = places;
    if (!before || !same) return undefined;
    return merged([...[...places].filter(([key, place]) => before.get(key) !== place), ...[...before].filter(([key]) => !places.has(key))].map(([, { rect }]) => rect));
  }
}
