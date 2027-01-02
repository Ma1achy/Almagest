import type { Vector3 } from '../../../core/math/vec';
import type { FlatView } from '../debug-picture/view';
import type { CustomVolumeGiver, LightScene, VolumeGiver } from './contract';
import { RENEW_RECTS, type PixelRect } from './pack';
import { frameSight, type Sight } from './projection';
import { profileMs } from '../../../core/tape/profile';
import type { VolumeBlock } from './volume-store';

const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((i): Vector3 => [i & 1, (i >> 1) & 1, i >> 2]);
// source: OURS, the stars that a galaxy gives away one by one change its glow by less than this, a fortieth of a stop, which no eye sees
const UNSEEN = 0.02;
const near = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]) || Math.abs(x - b[i]!) <= UNSEEN * Math.max(Math.abs(x), Math.abs(b[i]!)));

const meet = (a: PixelRect, b: PixelRect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const areaPx = ([left, top, right, bottom]: PixelRect) => (right - left) * (bottom - top);

export function apart(all: readonly (PixelRect | undefined)[], most = RENEW_RECTS): PixelRect[] {
  let rects: PixelRect[] = [];
  const join = (rect: PixelRect) => {
    for (let hit = rects.find(one => meet(one, rect)); hit; hit = rects.find(one => meet(one, rect))) {
      const gone = hit;
      rects = rects.filter(one => one !== gone);
      rect = together(gone, rect);
    }
    rects.push(rect);
  };
  for (const rect of all) if (rect) join(rect);
  while (rects.length > most) {
    let least = Infinity, pair: readonly [PixelRect, PixelRect] = [rects[0]!, rects[1]!];
    for (const [i, a] of rects.entries()) for (const b of rects.slice(i + 1)) {
      const waste = areaPx(together(a, b)) - areaPx(a) - areaPx(b);
      if (waste < least) { least = waste; pair = [a, b]; }
    }
    rects = rects.filter(one => !pair.includes(one));
    join(together(...pair));
  }
  return rects;
}

export interface Change { readonly atMs: number; readonly address: string; readonly block: string; readonly revision: string; readonly rect: PixelRect; readonly renewed: boolean }
// source: OURS, the last changes that a tool is told
const CHANGES_KEPT = 32;
// source: OURS, tables that follow the clock come with every few frames; where none has changed for so long the clock stands
const CLOCK_STANDS_MS = 250;
interface Place { readonly rect: PixelRect | undefined; readonly numbers: readonly number[]; readonly wideM: number; readonly tables?: string }
// source: OURS, of matter so many times wider than the way to a body, what lies before the body adds less than a hundred-thousandth of its light: beside the white of the film less than a thousandth, though the matter itself were a hundred times as bright. The dust between the planets, 32 au wide, so leaves the rays that end on the Earth seen from space
const BEHIND = 1e-5;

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

const turnOf = ({ steady, revision }: VolumeBlock) => steady ?? String(revision);
const tablesOf = ({ blocks = [] }: CustomVolumeGiver) => blocks.map(block => block.key + '@' + turnOf(block)).join('|');
const volumeKey = ({ address, hookId, unitM, edge, blocks }: CustomVolumeGiver, filled: (colour: string) => string) =>
  [address, hookId, unitM, edge, blocks?.[0]?.key, blocks?.[1]?.key, blocks?.[1] && filled(blocks[1].key)].join('|');

const HERE: Sight = { eye: [0, 0, 0], camera: point => point, ray: () => [0, 0, 1] };
type Ball = Extract<VolumeGiver['shape'], { type: 'sphere' }>;
const balls = (volumes: readonly VolumeGiver[]) => volumes.every(({ shape }) => shape.type === 'sphere');

const together = (a: PixelRect, b: PixelRect): PixelRect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
export const covers = (a: PixelRect, b: PixelRect) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];

export const sharePx = (rects: readonly PixelRect[], width: number, height: number) => rects.reduce((sum, [left, top, right, bottom]) => sum + (right - left) * (bottom - top), 0) / (width * height);

export class RenewedPlaces {
  private places?: ReadonlyMap<string, Place>;
  private seen = '';
  behindM = 0;
  private bodies?: string;
  private far?: ReadonlyMap<string, Place>;
  private near?: ReadonlyMap<string, Place>;

  constructor(private readonly alone: ReadonlySet<number>) {}

  private seenTables = new Map<string, string>();
  private steady = new Map<string, number>();
  private turnedMs = -Infinity;

  clockRuns(atMs: number): boolean { return atMs - this.turnedMs < CLOCK_STANDS_MS; }

  private changes: Change[] = [];

  recent(): readonly Change[] { return this.changes; }

  // source: OURS, `drawnBy` names the program that draws the volumes of a kind: one that is still being compiled draws none, and its bodies are not there yet
  since(scene: LightScene, view: FlatView | undefined, filled: (colour: string) => string, drawnBy: (hookId: number, frame: number) => string | undefined = () => ''): readonly PixelRect[] | 'goes on' | undefined {
    const found = this.compared(scene, view, filled, drawnBy), sightOf = frameSight(view), before = this.seenTables, atMs = profileMs();
    this.seenTables = new Map(scene.customVolumes.flatMap(({ address, blocks = [] }) => blocks.map(block => [address + '\n' + block.key, turnOf(block)] as const)));
    const steady = new Map(scene.customVolumes.flatMap(({ blocks = [] }) => blocks.flatMap(({ key, steady, revision }) => steady === undefined ? [] : [[key, revision] as const])));
    if ([...steady].some(([key, revision]) => (this.steady.get(key) ?? revision) !== revision)) this.turnedMs = atMs;
    this.steady = steady;
    for (const volume of scene.customVolumes) for (const table of volume.blocks ?? []) {
      const { address, frame, least, edge } = volume, { key: block } = table, revision = turnOf(table);
      if (before.get(address + '\n' + block) === revision) continue;
      const rect = boxPx(sightOf(frame), least, edge, scene.view) ?? [0, 0, 0, 0] as const, last = this.changes.at(-1);
      const change = { atMs, address, block, revision, rect, renewed: !found || found !== 'goes on' && found.some(one => covers(one, rect)) };
      this.changes = [...last?.address === address && last.block === block && last.renewed === change.renewed ? this.changes.slice(0, -1) : this.changes, change].slice(-CHANGES_KEPT);
    }
    return found;
  }

  private compared(scene: LightScene, view: FlatView | undefined, filled: (colour: string) => string, drawnBy: (hookId: number, frame: number) => string | undefined): readonly PixelRect[] | 'goes on' | undefined {
    const before = this.places, struck = !!scene.surfaceHits || scene.hitEmitters.size > 0, plain = !scene.surfaces.length && balls(scene.volumes) && !struck;
    const seen = JSON.stringify(scene.view), same = seen === this.seen, { width, height } = scene.view;
    this.seen = seen;
    const found = (changed: readonly Place[]) => {
      this.behindM = BEHIND * Math.min(...changed.map(({ wideM }) => wideM));
      return apart(changed.map(({ rect }) => rect));
    };
    this.behindM = 0;
    const { bodies, far, near: closer } = this, sightOf = frameSight(view), name = ({ address, hookId }: CustomVolumeGiver) => address + '|' + hookId;
    this.bodies = plain ? undefined : JSON.stringify([scene.view, struck]);
    // source: Rybicki & Lightman 1.4, a galaxy far behind a world gives light to the rays that cross it and to no others
    this.far = plain ? undefined : new Map(scene.customVolumes.filter(({ hookId, frame }) => this.alone.has(hookId) && drawnBy(hookId, frame) !== undefined).flatMap(volume => {
      const sight = sightOf(volume.frame);
      const { least, edge, unitM } = volume, place = (at: Vector3, wide: number): Place => ({ rect: boxPx(sight, at, wide, scene.view), numbers: [], wideM: wide * unitM });
      return [[name(volume), place(least, edge)] as const,
        ...(volume.inside ?? []).map(({ key, at, radius }) => [name(volume) + '|' + key, place([at[0] - radius, at[1] - radius, at[2] - radius], 2 * radius)] as const)];
    }));
    // source: OURS, an air that is solved finer is the same body with other tables, and no surface tells of it
    this.near = plain ? undefined : new Map(scene.customVolumes.filter(({ hookId, frame }) => !this.alone.has(hookId) && drawnBy(hookId, frame) !== undefined).map(volume => {
      const { least, edge, unitM, frame, params, more = [] } = volume, numbers = volume.bySurface ? [] : [...params, ...more], held = closer?.get(name(volume)), tables = drawnBy(volume.hookId, volume.frame) + '|' + (volume.bySurface ? '' : tablesOf(volume));
      return [name(volume), held?.tables === tables && near(held.numbers, numbers) ? held : { rect: boxPx(sightOf(frame), least, edge, scene.view), numbers, wideM: edge * unitM, tables }] as const;
    }));
    if (!plain) {
      this.places = undefined;
      if (this.bodies !== bodies || !far) return undefined;
      const now = this.far!, rects = found([...[...now, ...far].filter(([key]) => now.has(key) !== far.has(key)), ...[...this.near!].filter(([key, place]) => closer?.get(key) !== place), ...[...closer ?? []].filter(([key]) => !this.near!.has(key))].map(([, place]) => place));
      return rects.length ? rects : 'goes on';
    }
    const set = (key: string, rect: PixelRect | undefined, wideM: number, numbers: readonly number[] = []) => {
      const held = before?.get(key);
      places.set(key, held && near(held.numbers, numbers) ? held : { rect, numbers, wideM });
    };
    const places = new Map<string, Place>();
    if (scene.far.length) set('far ' + scene.far.map(({ address }) => address).join('|'), [0, 0, width, height], Infinity, scene.far.flatMap(({ radianceWm2Sr }) => radianceWm2Sr));
    for (const volume of scene.customVolumes) {
      const alone = this.alone.has(volume.hookId), drawn = drawnBy(volume.hookId, volume.frame), by = alone ? drawn && '' : drawn;
      if (by === undefined) continue;
      const { least, edge, frame, address, unitM } = volume, sight = sightOf(frame), box = (at: Vector3, wide: number) => boxPx(sight, at, wide, scene.view);
      set(volumeKey(volume, filled) + (alone ? '' : by + '|' + (volume.bySurface ? '' : tablesOf(volume))), box(least, edge), edge * unitM, volume.bySurface ? [] : [...volume.params, ...volume.more ?? []]);
      for (const { key, at, radius } of volume.inside ?? []) set([address, key].join('|'), box([at[0] - radius, at[1] - radius, at[2] - radius], 2 * radius), 2 * radius * unitM);
    }
    for (const volume of scene.volumes) {
      const { address, shape, emissionWm3Sr, extinctionPerM, scatteringWm3Sr } = volume, { centreM: at, radiusM: r } = shape as Ball;
      set(address, boxPx(HERE, [at[0] - r, at[1] - r, at[2] - r], 2 * r, scene.view), 2 * r, [...at, r, ...emissionWm3Sr, ...extinctionPerM, ...scatteringWm3Sr]);
    }
    for (const { address, frame, position: at, unitM, radiusM, powerW, volumeWhenResolved } of scene.framePoints) {
      const r = radiusM / unitM;
      if (volumeWhenResolved && r > 0) set('ball|' + address, boxPx(sightOf(frame), [at[0] - r, at[1] - r, at[2] - r], 2 * r, scene.view), 2 * radiusM, [r, ...powerW]);
    }
    this.places = places;
    if (!before || !same) return undefined;
    return found([...[...places].filter(([key, place]) => before.get(key) !== place), ...[...before].filter(([key]) => !places.has(key))].map(([, place]) => place));
  }
}
