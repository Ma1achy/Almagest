import { add, dot, type Vector3 } from '../../../../core/math/vec';
import type { Incident } from '../../../../makers/shared/light/gives';
import { inWatts, type Channels } from '../../picture/bands';
import type { Incoming } from './gives';

// source: projected beam irradiance, with shadow the occulted share. The sky field is already hemispherical irradiance.
export function incoming(light: Incident, normal: Vector3, channels: Channels): Incoming {
  let front = light.skyNmgy;
  let rear: Vector3 = [0, 0, 0];
  for (const beam of [light, ...light.others ?? []]) {
    const projected = dot(beam.sun, normal) * (1 - beam.shadow);
    if (projected > 0) front = add(front, beam.directNmgy, projected);
    else rear = add(rear, beam.directNmgy, -projected);
  }
  return { frontWm2: inWatts(channels, front), rearWm2: inWatts(channels, rear) };
}
