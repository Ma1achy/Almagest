import { atan2 } from '../../../core/math/det';
import { dot } from '../../../core/math/vec';
import { succeeded } from '../../../core/result';
import { eastNorthAt } from '../../../makers/land/waters/compass';
import { vLen } from '../../../makers/shared/motion/det';
import { vogelWindPush } from '../../../makers/shared/motion/law.twin';
import { makeWindField, windFeltByOscillator } from '../../../makers/shared/motion/wind';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';

export async function motionSwaySpeed(
  asked: PlaceAsked,
  take: Take,
): Promise<Answer<(spot: Spot) => Answer<number>>> {
  const [ground, weather, planet] = await Promise.all([
    atPlace(take, 'ground', asked),
    atPlace(take, 'weather', asked),
    atPlace(take, 'planet', asked),
  ]);
  if (!ground.ok) return ground;
  if (!weather.ok) return weather;
  if (!planet.ok) return planet;
  const gravityMps2 = planet.value.gravityMS2;
  return succeeded((spot: Spot): Answer<number> => {
    const surface = ground.value.at(spot);
    if (!surface.ok) return surface;
    const heightM = Math.max(0, surface.value.heightM + 2);
    const air = weather.value.at({ ...spot, heightM });
    if (!air.ok) return air;
    const up = spot.direction;
    const [east, north] = eastNorthAt(up);
    const vel = air.value.wind.velocityMS;
    const localWind: [number, number, number] = [dot(vel, east), dot(vel, north), dot(vel, up)];
    const speedMps = Math.hypot(localWind[0], localWind[1], localWind[2]);
    if (speedMps < 1e-4) return succeeded(0);
    const yawRad = atan2(localWind[1], localWind[0]);
    const windField = makeWindField({
      speedMps,
      yawRad,
      roughness: Math.max(0.01, air.value.wind.roughnessM),
      canopyHeightM: Math.max(0.5, Math.min(20, spot.cellM)),
      seed: Math.round(Math.abs(gravityMps2 * 1000)) + 17,
    });
    const felt = windFeltByOscillator(windField, [0, 0, Math.min(4, heightM)], asked.moment, 0.75, 0.12);
    const push = vogelWindPush(felt);
    return succeeded(Math.sqrt(vLen([push[0] ?? 0, push[1] ?? 0, push[2] ?? 0])));
  });
}
