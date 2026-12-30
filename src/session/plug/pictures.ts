import type { PicturePart } from '../../engine/render/frame/guests';
import { commonIn, type Settings } from '../../universe/common';
import type { Plug } from './contract';
import { facesFor } from './faces';
import { isOn } from './register';

export function picturesOf(list: readonly Plug[], asked: { seed: number; how: Settings | undefined }, shared?: ReturnType<typeof facesFor>): readonly PicturePart[] {
  const universe = { seed: asked.seed, how: commonIn(asked.how ?? {}) };
  const take = shared ?? facesFor(list, universe);
  const parts: PicturePart[] = list.flatMap(plug => {
    const { picture, name } = plug;
    return picture && isOn(plug, universe.how) ? [{ name, host: picture.host, open: lease => picture.open(lease, take(plug)) }] : [];
  });
  if (list.some(p => p.gives?.picture && isOn(p, universe.how)) && !parts.some(p => p.host === 'point')) {
    parts.push({ name: 'Starlight', host: 'point', open: async lease => (await import('../../engine/render/debug-picture/points.gpu')).openPoints(lease) });
  }
  parts.push({ name: 'Drawn looks', host: 'drawn', open: async lease => (await import('../../engine/render/frame/drawn-host')).openDrawn(lease) });
  return parts;
}
