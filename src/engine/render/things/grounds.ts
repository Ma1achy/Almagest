import { placeKey, placeParts, type PlaceKey } from '../../../universe/address/place-key';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Frame } from '../../../core/physics/frames/coordinates';
import type { FlatScene, FlatSpace } from '../debug-picture/scene';
import type { FrameReading } from '../level/world';

export function bodyOfFrame(id: string): PlaceKey | undefined {
  const [, system, body] = /^(.+)\/([^/]+)\/ground$/.exec(id) ?? [];
  const parts = system === undefined ? undefined : placeParts(system);
  return parts?.ok && parts.value.star ? placeKey({ ...parts.value, body }) : undefined;
}

export const nearRows = (spaces: readonly FlatSpace[]): ReadonlyMap<string, number> =>
  new Map(spaces.flatMap(({ frame: { id }, cell }, i) => cell.some(Boolean) ? [] : [[id, i] as const]));

export const readyFrames = (items: readonly { readonly frame: string }[], rows: ReadonlyMap<string, number>, sky: ReadonlyMap<string, unknown>): ReadonlySet<string> =>
  new Set(items.map(({ frame }) => frame).filter(id => rows.has(id) && sky.has(id)));

export function groundUnder(own: Frame, known: ReadonlyMap<string, Frame>): Frame | undefined {
  for (let frame: Frame | null = own; frame; frame = frame.parent) {
    if (bodyOfFrame(frame.id)) return frame;
    const ground = known.get(frame.id + '/ground');
    if (ground && bodyOfFrame(ground.id)) return ground;
  }
  return undefined;
}

export interface LitPlace { readonly own: Frame; readonly ground: Frame; readonly address: PlaceKey }
export function litPlace(id: string, known: ReadonlyMap<string, Frame>, places: ReadonlyMap<string, PlaceKey>): Result<LitPlace, { readonly kind: 'unlit'; readonly message: string }> {
  const own = known.get(id);
  if (!own) return failed({ kind: 'unlit', message: `Supply a space for frame ${id}; nothing in it is drawn` });
  const ground = groundUnder(own, known) ?? own, address = places.get(id) ?? bodyOfFrame(ground.id);
  return address ? succeeded({ own, ground, address }) : failed({ kind: 'unlit', message: `No body gives daylight to frame ${id}; nothing in it is drawn` });
}

export function groundPlaces(scene: FlatScene, reading: Pick<FrameReading, 'made' | 'soil'>, tell: (message: string) => void) {
  const places = new Map<string, PlaceKey>();
  const frameId = (index: number) => {
    const space = scene.spaces[index];
    if (!space) tell('Supply a ground frame for daylight at row ' + index);
    return space?.frame.id;
  };
  for (const batch of reading.soil?.batches ?? []) {
    const id = frameId(batch.frame);
    if (id !== undefined) places.set(id, batch.address);
  }
  const { stride, words } = scene.patches;
  let first = 0;
  for (const { level, address, ends, packed } of reading.made ?? []) {
    const start = first;
    first = ends[0]!;
    if (packed || level !== 'ground' || first === start) continue;
    const id = frameId(words[start * stride + 7]!);
    if (id === undefined || places.has(id)) continue;
    const parts = placeParts(address);
    if (!parts.ok || !parts.value.body) tell('Supply a body key for ' + address);
    else places.set(id, placeKey({ ...parts.value, ground: undefined }));
  }
  return places;
}
