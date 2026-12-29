import type { PicturePart } from '../../engine/render/frame/guests';
import { commonIn, type Settings } from '../../universe/common';
import type { Plug } from './contract';
import { facesFor } from './faces';
import { isOn } from './register';

export function picturesOf(list: readonly Plug[], asked: { seed: number; how: Settings | undefined }): readonly PicturePart[] {
  const universe = { seed: asked.seed, how: commonIn(asked.how ?? {}) };
  const take = facesFor(list, universe);
  return list.flatMap(plug => {
    const { picture, name } = plug;
    return picture && isOn(plug, universe.how) ? [{ name, host: picture.host, open: lease => picture.open(lease, take(plug)) }] : [];
  });
}
