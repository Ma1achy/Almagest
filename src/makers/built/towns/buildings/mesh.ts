import { failed, succeeded } from '../../../../core/result';
import type { Answer, Spot } from '../../../../universe/address/faces';
import type { LaidScene } from '../../../shared/laid/scene';
import type { ContactBox } from '../../../life/creatures/growth/builders';
import type { Fate } from '../architecture/buildings/house/age';
import { raise, type Kind } from '../architecture/buildings/kinds';
import { BUILDING } from '../architecture/buildings/practice';
import { Hands } from '../architecture/buildings/solid';
import { Scene, UNIT } from '../ground/kit';
import { worksLaid } from '../scenes';
import type { Foundation } from './foundation';

export function houseMesh(kind: Kind, decay: Fate, occupiedYears: number, { cellM }: Spot, steps: readonly ContactBox[],
  ground?: Foundation, floors?: readonly ContactBox[],
): Answer<LaidScene> {
  if (!(cellM > 0 && Number.isFinite(cellM))) {
    return failed({ kind: 'outside-law', law: 'building detail', says: 'Give a positive cell size in metres.' });
  }
  const scene = new Scene();
  const hands = new Hands(scene, kind.seed, () => cellM, BUILDING);
  if (!floors) raise(hands, kind, { years: occupiedYears, fate: decay.years > 0 ? decay : undefined });
  for (const part of floors ?? steps) hands.block(part.c, part.half, 'ashlar', { x: part.turn[0] });
  if (ground && ground.undersideM < 0) {
    const { widthM, depthM, undersideM } = ground;
    hands.block([widthM / 2, depthM / 2, undersideM / 2], [widthM / 2, depthM / 2, -undersideM / 2], kind.main.wall, {});
  }
  scene.put(scene.single(hands.M), UNIT);
  return succeeded(worksLaid(scene));
}
