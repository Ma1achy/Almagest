import { succeeded } from '../../core/result';
import { editM, savedHeightM } from '../../makers/land/planet-sites/land/ground/edits';
import type { Field } from '../../search/field';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { savingGroupKey } from './schema';

function bodyAddressOf(address: string): string {
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.body) return address;
  return placeKey({ galaxy: parts.value.galaxy, star: parts.value.star, body: parts.value.body });
}

export const savingFields: readonly Field[] = [{
  id: 'ground.editHeight',
  name: 'Saved ground elevation edit',
  unit: 'm',
  scale: 'ground',
  family: 'generation',
  science: 'generation',
  range: 'sample',
  colour: 'linear',
  shape: 'ground',
  finest: 'tile sample',
  cost: 'bilinear tile lookup',
  state: 'used',
  source: 'makers/land/planet-sites/land/ground/edits.ts',
  reads: [],
  sample: site => {
    const dir = site.point.dir, edits = site.land()?.edits;
    if (!dir || !edits?.length) return 0;
    let deltaM = 0;
    for (const tile of edits) deltaM += editM(tile, dir);
    return deltaM;
  },
  faces: ['changes'],
  from: async (asked, take) => {
    const face = await take('changes');
    if (!face.ok) return face;
    const opened = await face.value.of({ ...asked, address: bodyAddressOf(asked.address) });
    if (!opened.ok) return opened;
    const heightAt = savedHeightM(opened.value, asked.moment);
    return succeeded(site => site.point.dir ? heightAt(site.point.dir) : null);
  },
}, {
  id: 'universe.savedChanges',
  name: 'Saved changes at place',
  unit: 'count',
  scale: 'universe',
  family: 'generation',
  science: 'generation',
  range: 'sample',
  colour: 'linear',
  shape: 'epoch',
  finest: 'place',
  cost: 'one changes lookup',
  state: 'used',
  source: 'session/saving/fields.ts',
  reads: [],
  sample: () => 0,
  faces: ['changes'],
  from: async (asked, take) => {
    const face = await take('changes');
    if (!face.ok) return face;
    const opened = await face.value.of(asked);
    if (!opened.ok) return opened;
    const records = opened.value.records;
    const parsed = placeParts(asked.address);
    const tile = parsed.ok && parsed.value.ground
      ? opened.value.tile(parsed.value.ground.face, parsed.value.ground.level, parsed.value.ground.i, parsed.value.ground.j)
      : undefined;
    return succeeded(site => {
      const keys = new Set<string>();
      for (const record of records) {
        if (BigInt(record.since) > site.time) continue;
        keys.add(savingGroupKey(asked.address, record.field) ?? `${record.op}:${record.field}`);
      }
      if (tile && (tile.since === undefined || BigInt(tile.since) <= site.time)) {
        keys.add('tile:ground');
      }
      return keys.size;
    });
  },
}];
