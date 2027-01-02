import type { Moment } from '../../../../universe/time/clock';
import type { DrinkingPlace } from '../faces';
import { hypot2, type FlatM } from '../math';
import type { MindChange } from '../memory/store';
import type { OpenGround } from '../open-ground';

export function drinkingPlaceOf(
  ground: OpenGround, home: { readonly centerM: FlatM; readonly radiusM: number }, time: Moment,
  changes: readonly MindChange[], partInDay: number, activeParts: readonly number[], waterShare: number,
): DrinkingPlace | undefined {
  const { face } = ground;
  if (!face.drinkingPlaces || waterShare <= 0 || activeParts.length < 2) return;
  const waterParts = Math.max(1, Math.min(activeParts.length - 1, Math.round(activeParts.length * waterShare)));
  if (activeParts.indexOf(partInDay) < activeParts.length - waterParts) return;

  const { centerM, radiusM } = home;
  let nearest: DrinkingPlace | undefined, distanceM = radiusM;
  for (const site of face.drinkingPlaces(centerM, radiusM, time)) {
    const [xM, yM] = site.bankM;
    const awayM = hypot2(xM - centerM[0], yM - centerM[1]);
    if (!(awayM <= distanceM) || !ground.isOpenAt(xM, yM, changes)) continue;
    if (awayM === distanceM && nearest && after(site, nearest)) continue;
    nearest = site;
    distanceM = awayM;
  }
  return nearest;
}

function after(a: DrinkingPlace, b: DrinkingPlace): boolean {
  if (a.name !== b.name) return a.name > b.name;
  if (a.bankM[0] !== b.bankM[0]) return a.bankM[0] > b.bankM[0];
  return a.bankM[1] > b.bankM[1];
}
