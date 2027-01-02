import { succeeded } from '../../../core/result';
import type { Field } from '../../../search/field';
import { commonIn, NONE, setCommon, type Settings } from '../../../universe/common';
import { WORLD } from '../../place/description/text';
import { packSave } from '../../saving/archive';
import { SAVE_FORMAT } from '../../saving/format';
import type { UniverseSave } from '../../saving/write';
import { sceneFromAddress } from './save-place';

function saveForSite(seed: number, how: Settings | undefined, moment: bigint, address?: string): UniverseSave {
  const settings: Settings = {};
  setCommon(settings, commonIn(how ?? NONE));
  return {
    format: SAVE_FORMAT,
    world: WORLD,
    seed,
    moment,
    ...settings,
    ...(address ? { view: { scene: sceneFromAddress(address), camera: { offset: [0, 0, 1], turn: [0, 0, 0, 1], fov: 45, mode: 'fly' }, state: address } } : {}),
    changes: [],
    tiles: [],
  };
}

export const doorFields: readonly Field[] = [{
  id: 'universe.doorLinkBytes',
  name: 'Door link size',
  unit: 'B',
  scale: 'universe',
  family: 'generation',
  science: 'generation',
  range: [0, 4096],
  colour: 'linear',
  shape: 'epoch',
  finest: 'place',
  cost: 'bytes',
  state: 'used',
  source: 'names/picture/doors/codec.ts',
  reads: [],
  sample: site => packSave(saveForSite(site.address.seed, site.address.how, site.time)).length,
  faces: ['doors'],
  from: async (asked, take) => {
    const face = await take('doors');
    if (!face.ok) return face;
    const opened = await face.value.of(asked);
    if (!opened.ok) return opened;
    const doors = opened.value;
    return succeeded(site => {
      const link = doors.link(saveForSite(site.address.seed, site.address.how, site.time, doors.place));
      return link.ok ? link.value.length : null;
    });
  },
}];
