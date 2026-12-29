import type { Copy, Thing } from '../../craft/laid/kind';
import { cellLevel, cellMiddle } from '../../engine/place';
import { inFrame, standing } from '../../engine/stand';
import type { Cell } from '../../engine/kind';
import { onSite, type KindScene } from '../../engine/scene';
import { chanceIn } from '../../engine/strewn';
import type { V3 } from '../../engine/matter/types';
import type { Planet } from '../../photometric/body/living/record';
import { faceOf } from '../../photometric/body/land/cube';
import { seaWild } from './index';

/** One square of a sea on a world that has no other record, over a floor that waves a little; without its water, which a scene of a kind has not. */
function square(name: string, deep: number, o: Partial<Planet> = {}): KindScene<Thing, Copy> {
  const radiusM = 6.3e6, planet: Planet = { seed: 5, gravity: 9, age: 4, water: 0.7, warmth: 293, pressure: 1.2e5, gases: { o2: 0.2 }, haze: 0.1, hazeKind: 'salt', day: 1e5, tilt: 0.3, past: { world: 9, star: 5100, light: 0.9 }, imagined: 1234, ...o };
  const level = cellLevel(radiusM, 52), n = 2 ** level, f = faceOf([0.8, 0.36, 0.48]), cell = { frame: 'w', level, layer: 0, at: [f.face, Math.floor((f.u + 1) / 2 * n), Math.floor((f.v + 1) / 2 * n)] } as unknown as Cell, x = inFrame(standing(cellMiddle(cell, radiusM).dir), [1, 0, 0]), { seed, chance } = chanceIn('sea-wild', 7, cell);
  const floor = (d: V3) => -deep + 0.6 * Math.sin((d[0] * x[0] + d[1] * x[1] + d[2] * x[2]) * radiusM / 9), ctx = { seed, settings: {}, body: { id: 'w', radiusM, gravity: 9, land: { planet } }, fields: { at: (id: string, p: { dir: V3 }) => id === 'land.height' ? floor(p.dir) : 1 }, chance, chanceIn: () => chance };
  return {
    name, heavy: true, like: [], sun: { heightDeg: 60, azimuthDeg: 60 }, fovDeg: 55, eye: [-30, -8, deep > 60 ? -20 : 4 - deep], to: [0, 0, deep > 60 && deep < 450 ? -3 : 1 - deep],
    get items() { return [...seaWild.place!.items(ctx as never, cell)].map((i, k) => ({ ...i, place: onSite(k, [0, 0, 0], 0).place })) as never; },
  };
}
export const scenes: readonly KindScene<Thing, Copy>[] = [square('reefs', 7), square('stalks', 25), square('mats', 150), square('the deep', 700), square('reefs under a red star', 7, { past: { world: 9, star: 3100, light: 0.7 } }), square('purple mats', 6, { gases: { co2: 0.1 } })];
