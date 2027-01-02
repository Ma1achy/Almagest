import { direction } from '../../core/math/geometry/cube';
import { failed, succeeded, type Result } from '../../core/result';
import type { Panel } from '../../engine/render/matter/panels.dev';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { sheetJob } from './sheet.dev';

export async function places({ take, address, moment }: VerbAsk, sheet: boolean): Promise<Result<unknown, VerbFault>> {
  const parts = address && placeParts(address);
  if (!parts || !parts.ok || !parts.value.body || (!sheet && !parts.value.ground))
    return failed({ kind: 'usage', say: sheet ? 'Go to a body before asking for the endless sheet' : 'Go to a ground tile before asking about its material' });
  const face = await take('substances');
  if (!face.ok) return face;
  const panels: Panel[] = [];
  const { galaxy, star, body } = parts.value;
  // source: 8 panels by 6 rows, one row per cube face, alternate cells in a 4 by 4 grid
  const across = 8, widthM = 1, px = 256;
  for (let i = 0; i < (sheet ? 6 * across : 1); i++) {
    const ground = sheet ? { face: Math.floor(i / across), level: 2, i: i % 4, j: 2 * Math.floor((i % across) / 4) + i % 2 } : parts.value.ground!;
    const key = placeKey({ galaxy, star, body, ground });
    const opened = await face.value.of({ address: key, moment });
    if (!opened.ok) return opened;
    const centre = (index: number) => (2 * index + 1) / 2 ** ground.level - 1;
    const spot = { direction: direction(ground.face, centre(ground.i), centre(ground.j)), cellM: widthM / px };
    const here = opened.value.at(spot);
    if (!here.ok) return here;
    if (!sheet) return succeeded({ address: key, spot, ...here.value });
    const { recipe, age, wet, kelvin, waterReturn } = here.value;
    panels.push({ label: ground.face + '/' + ground.i + '/' + ground.j, row: recipe, age, wet, kelvin, waterReturn, wall: false, widthM });
  }
  return sheetJob({ title: 'Ground across ' + body + ', 1 m per panel', across, px, panels });
}
