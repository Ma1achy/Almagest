import { Mesh, smooth } from './kit';
import { type Skin, bark, blotches, flutes } from './bark';
import { type Skel, type Species, type WoodForm, wood as grownWood } from './growth/grow';
export { type Place, type ShootAt, type Species, Skel, boughsOf, flareAt, grow, sizeAt, leafArea } from './growth/grow';
const OAK = { deep: 1, moss: 0.32 };
type Metres = number;
type Radians = number;
export interface WoodOptions extends WoodForm {
  note?: (corner: number, s: Skin) => void;
  skin?: (angleRad: Radians, heightM: Metres, halfWidthM: Metres) => Skin;
  seed?: number;
}
export function wood(S: Species, K: Skel, mat: number, level: number, o: WoodOptions = {}, M = new Mesh()): Mesh {
  const { note, skin, seed = 0, ...form } = o;
  return grownWood(S, K, mat, level, { ...form, skinned: (radiusM, { angleRad: a, heightM: z, tubeM, corner }) => {
    const wideM = radiusM * flutes(a, z, K.toes, seed), own = skin?.(a, z, wideM), b = own ?? bark(a, z, wideM, OAK.deep, seed);
    note?.(corner, own ?? { ...b, ...blotches(a, z, b.furrow, OAK.moss, seed) });
    return o.fine ? wideM + b.d * smooth(0.03, 0.12, tubeM) : wideM;
  } }, M);
}
