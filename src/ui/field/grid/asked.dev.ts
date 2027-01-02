import { UniverseChanges } from '../../../names/change/updates';
import { visitFaces } from '../../../session/plug/visit-faces';
import { read } from '../../../universe/time/clock';
import { FieldSource } from '../../../search/field/site';
import { unusable } from '../../../session/agent-tools/answer';
import { numberOf } from '../../../names/number';
import type { Common } from '../../../universe/common';
import type { Address } from '../../../universe/interface';
import type { StarPlace } from '../../../universe/address';
import { fieldGrid } from './fields.dev';

export type GridKind = 'web' | 'galaxy' | 'world';
export interface GridAsk {
  readonly kind: GridKind;
  readonly seed: number;
  readonly how: Common;
  readonly ticks: string;
  readonly place?: { readonly galaxy: Address; readonly star?: StarPlace; readonly body?: string };
  readonly named: boolean;
  readonly edits?: ReturnType<UniverseChanges['visible']>;
  readonly flags: Record<string, string>;
}

export async function gridOf({ kind, seed, how, ticks, place, named, flags, edits }: GridAsk, live?: ReturnType<ReturnType<typeof visitFaces>>['take']) {
  const time = read(ticks);
  if (!time.ok) return unusable(time.error.message);
  const changes = new UniverseChanges({ seed, recipe: how });
  if (edits) changes.load(edits.changes, edits.tiles);
  const take = live ?? visitFaces()({ seed, how }, changes).take;
  const source = new FieldSource(seed, how, undefined, undefined, changes);
  const grid = (host: ReturnType<FieldSource['host']>) => fieldGrid(host, kind, flags, take);
  if (!place) return grid(source.host({ ticks }));
  const { galaxy } = place;
  const host = source.host({ ticks, galaxy });
  const record = host.source.sky.recordNow(galaxy, host.source.etaMpc);
  if (!record.ok) return unusable(record.error.message);
  if (kind === 'galaxy') return grid(host);
  if (place.star && place.body) return grid(source.host({ ticks, galaxy, star: place.star, body: place.body }));
  if (named) return unusable('Give a world number or use here on the ground');
  const stars = host.source.far.ring(galaxy, [0, 0, 0], 0);
  if (!stars) return unusable('Stars not in yet at this address');
  for (const star of stars) {
    if (!star.in) continue;
    const at = { ticks, galaxy, star: star.in };
    const system = source.host(at).system();
    const body = system?.bodies.find(b => b.kind === 'planet' && b.make !== 'neptune' && b.make !== 'giant');
    if (body && numberOf({ galaxy, star, body: body.id })) return grid(source.host({ ...at, body: body.id }));
  }
  return unusable('No ground in the central star cells. Give a world number');
}
