import type { HeldPart } from '../../../engine/render/frame/choice';
import type { AsideAsk } from '../../../engine/render/frame/aside';
import type { FrameReading } from '../../../engine/render/level/world';
import { existingWork } from '../../../engine/run/jobs/index';
import type { BareSelection } from '../../selection';
import type { HeldReply, Setback, Tile, Work } from './told';

const tileText = ({ face, level, i, j }: Tile) => [face, level, i, j].join('/');
export const tileOf = (address: string): string | undefined => /(?:^|[/ ])(\d+\/\d+\/\d+\/\d+)$/.exec(address)?.[1];
const isTile = (data: object): data is Tile => ['face', 'level', 'i', 'j'].every(key => key in data);

function concerns(data: unknown, tile: string | undefined, place: string | undefined): boolean {
  if (!data || typeof data !== 'object') return false;
  const within = 'tile' in data && data.tile && typeof data.tile === 'object' ? data.tile : data;
  if (tile && isTile(within)) return tileText(within) === tile;
  return !tile && !!place && 'address' in data && data.address === place;
}

export function workOf(tile: string | undefined, place: string | undefined): Work[] {
  return [...existingWork()?.wishes() ?? []].flatMap(({ source, job, state, waitedMs, askedPx, data }) =>
    concerns(data, tile, place) ? [{ maker: `${source}/${job}`, state, waitedMs, askedPx }] : []);
}

function setbacksOf(selection: BareSelection, { tile, body }: HeldPart): Setback[] {
  return (selection.ground?.retries ?? []).flatMap(({ key, why, tries, againMs, ...of }) => {
    const mine = 'frame' in of && !!body && String(of.frame).split('/').includes(body);
    return mine && (key === tile || !/^\d/.test(key)) ? [{ what: key, why, tries, againMs }] : [];
  });
}

export function heldFor(selection: BareSelection, { parts, name }: Extract<AsideAsk, { of: 'held' }>, reading: FrameReading | undefined): HeldReply {
  return { parts: parts.map(part => ({ work: workOf(part.tile, part.place), setbacks: setbacksOf(selection, part) })),
    ...name !== undefined && { unopened: unopened(selection, name, reading) } };
}

function unopened(selection: BareSelection, wanted: string, reading: FrameReading | undefined): string {
  const names = wanted.split(/[/>]/), body = selection.scene?.spheres.find(sphere => names.includes(sphere.id.toLowerCase())), chosen = reading?.chosen ?? {};
  if (body) return `The body ${body.id} is in the system that is visited, but ${chosen.systems ? 'was not chosen in it' : 'no system is open in this picture'}`;
  if (selection.about(wanted)) return 'The thing is planted but was not chosen';
  return `Nothing called so was asked for from ${reading?.eye.address || 'the web of galaxies'}. Open: ${Object.entries(chosen).map(([level, count]) => `${count} ${level}`).join(', ') || 'nothing'}`;
}
