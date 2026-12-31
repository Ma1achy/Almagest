import type { BareRequest } from '../../../engine/render/frame/choice';
import type { FlatScene } from '../../../engine/render/debug-picture/scene';
import type { FrameReading } from '../../../engine/render/level/world';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { pixelCandidates } from '../pick';
import { tileOf } from './held';
import type { Followed } from './told';

// source: OURS, the page met first, the coarser ones that stand beneath it and what is behind them
const MOST_PARTS = 6;
export type Seen = Omit<Followed, 'work' | 'setbacks'> & { readonly tile?: string; readonly bodyId?: string };
export type Where = { readonly at: readonly [number, number] } | { readonly name: string };

export function partsSeen(scene: FlatScene, reading: FrameReading, request: Pick<BareRequest, 'camera' | 'frames'>, where: Where): Seen[] {
  const { choices, late } = reading, made = reading.made ?? [], names: { address: string; level: string; depthM?: number }[] = [];
  if ('at' in where) for (const { address, level, depthM } of pixelCandidates(scene, reading, request as BareRequest, where.at)) {
    if (address && !names.some(known => known.address === address && known.level === level)) names.push({ address, level, depthM });
  } else {
    const wanted = where.name.toLowerCase(), all = choices.map((choice, i) => ({ address: made[i]?.address ?? choice.address, level: choice.level, raw: choice.address, radiusPx: choice.radiusPx }));
    const exact = all.filter(({ address, raw }) => address.toLowerCase() === wanted || raw.toLowerCase() === wanted);
    const some = exact.length ? exact : all.filter(({ address, raw, level }) => raw.toLowerCase().split('/').includes(wanted) || `${level} ${address}`.toLowerCase().includes(wanted));
    names.push(...some.sort((a, b) => b.radiusPx - a.radiusPx));
  }
  return names.slice(0, MOST_PARTS).map(({ address, level, depthM }): Seen => {
    const at = choices.findIndex((choice, i) => choice.level === level && (choice.address === address || made[i]?.address === address));
    const choice = choices[at], item = made[at], raw = choice?.address ?? address, read = placeParts(address), bodyId = read.ok ? read.value.body : raw.split('/').at(-5);
    const tile = tileOf(raw) ?? tileOf(address), waits = late.filter(name => name.includes(raw) || name.includes(address)), before = made[at - 1]?.ends[0] ?? 0;
    return { address, level, depthM, tile, bodyId, ...read.ok && { place: address }, body: read.ok && bodyId ? placeKey({ ...read.value, ground: undefined, thing: undefined }) : bodyId,
      ...choice && { chosen: { distanceM: choice.distanceM, radiusPx: choice.radiusPx, errorPx: choice.errorPx } },
      made: item?.pendingGround || waits.length ? 'missing' : item ? 'ready' : 'not known', ...item && { rows: item.ends[0]! - before }, late: waits };
  });
}
