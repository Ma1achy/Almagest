import { succeeded } from '../../core/result';
import { waterBands, waterLightAt, type WaterLightAt } from '../../makers/land/waters/light/incident';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import { lightHere } from '../surface/sphere';

export async function openWaterLight(take: Take, asked: PlaceAsked): Promise<Answer<WaterLightAt>> {
  // source: OURS, the table of the sky's light is made by a hand for the bands that are asked for; for others the thread that reads it would make one itself
  const light = await lightHere(take, asked, waterBands);
  return light.ok ? succeeded((spot, water) => waterLightAt(light.value, spot, water)) : light;
}
