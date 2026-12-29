import { succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { waterLightAt, type WaterLightAt } from '../../makers/land/waters/light/incident';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';

export async function openWaterLight(take: Take, asked: PlaceAsked): Promise<Answer<WaterLightAt>> {
  const light = await atPlace(take, 'light', asked);
  return light.ok ? succeeded((spot, water) => waterLightAt(light.value, spot, water)) : light;
}
