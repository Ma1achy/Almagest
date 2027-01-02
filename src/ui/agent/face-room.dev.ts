import { failed, succeeded } from '../../core/result';
import { encodePng } from '../../names/picture/png';
import { plugs, type ToolPlug } from '../../session/plug/cards';
import type { FaceRoom } from '../../session/plug/contract';
import { facesFor } from '../../session/plug/faces';
import { giverOf } from '../../session/plug/register';
import type { FaceName } from '../../universe/address/faces';
import { commonIn, type Common } from '../../universe/common';
import { base64Of } from '../picture/png.dev';

export const faceNames = (list: readonly ToolPlug[] = plugs) => list.flatMap(plug => Object.keys(plug.gives ?? {})).sort() as FaceName[];

export function faceRoom(how: Common, list: readonly ToolPlug[] = plugs): FaceRoom {
  return {
    listed: () => faceNames(list).map(face => ({ face, from: giverOf(list, face)!.id, system: giverOf(list, face)!.name })),
    elsewhere: seed => facesFor(list, { seed, how: commonIn(how) })({ id: 'inquiry', name: 'Questions', ticket: 'debug', reads: faceNames(list) }),
    png: async (width, height, rgba) => {
      const made = await encodePng({ width, height, data: new Uint8ClampedArray(rgba) });
      return made.ok ? succeeded(base64Of(made.value)) : failed({ kind: 'usage', say: made.error.message });
    },
  };
}
