import { succeeded } from '../../core/result';
import { waterLightAt, type WaterLightAt } from '../../makers/land/waters/light/incident';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import { lightHere } from '../surface/sphere';

export async function openWaterLight(take: Take, asked: PlaceAsked): Promise<Answer<WaterLightAt>> {
  const light = await lightHere(take, asked);
  return light.ok ? succeeded((spot, water) => waterLightAt(light.value, spot, water)) : light;
}
