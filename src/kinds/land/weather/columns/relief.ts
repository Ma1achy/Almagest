import type { Weather } from '../../../../makers/land/weather/gives';
import { terrainWake } from '../../../../makers/land/weather/sky/wake';
import { waveLayer } from '../../../../makers/land/weather/sky/wave-ice';
import { add, cross, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import type { Waters } from '../../../../makers/land/waters/gives';
import { eastNorthToTangent, localEastNorth } from '../../../../makers/land/weather/math';
import type { WeatherSample } from '../../../../makers/land/weather/sky/column';
import { drainFog } from '../../../../makers/land/weather/sky/drainage';
import { weatherSurfaceM } from '../../../../makers/shared/particles/cover';
import type { Answer, Spot } from '../../../../universe/address/faces';

type Ground = (alongM: number, acrossM: number, widthM: number) => Answer<{ heightM: number; wet: boolean }>;

function ground(waters: Waters, up: Vector3, radiusM: number, along: Vector3): Ground {
  const origin = scale(up, radiusM), across = cross(up, along);
  return (alongM, acrossM, cellM) => {
    const direction = unit(add(add(origin, along, alongM), across, acrossM));
    const bed = waters.at({ direction, cellM });
    return bed.ok ? succeeded({ heightM: weatherSurfaceM(bed.value), wet: bed.value.surfacePresent }) : bed;
  };
}

// source: cloud/planet-clouds-4 relief.rs:79–84. Sum the damped response to slopes along three upwind tracks.
export function leeLiftM(at: Ground, wavelengthM: number): Answer<number> {
  const stepM = wavelengthM / 26;
  let liftM = 0;
  for (const lane of [-1, 0, 1]) {
    const offsetM = lane * 0.16 * wavelengthM;
    let previous = at(0, offsetM, wavelengthM / 6);
    if (!previous.ok) return previous;
    for (let i = 0; i < 3.2 * 26; i++) {
      const next = at(-(i + 1) * stepM, offsetM, wavelengthM / 6);
      if (!next.ok) return next;
      const slopeM = next.value.heightM - previous.value.heightM;
      const responseM = slopeM * Math.exp(-i / (1.5 * 26)) / 3;
      liftM += responseM * Math.cos(2 * Math.PI * i / 26);
      previous = next;
    }
  }
  return succeeded(liftM);
}

export function overRelief(air: WeatherSample, spot: Spot, waters: Waters | undefined, surfaceM: number, weather?: Weather): Answer<WeatherSample> {
  const { wind, sky, radiusM } = air;
  const { fog } = sky;
  if (!fog.flow && !sky.sheets.some(s => s.wave)) return succeeded(air);
  if (!waters) return failed({ kind: 'part-not-in-yet', what: 'terrain for fog and mountain waves' });
  const { east } = localEastNorth(spot.direction);
  let mist = fog;
  if (fog.flow) {
    const at = ground(waters, spot.direction, radiusM, east);
    // source: planet-clouds §11.3 and views.rs, 200 m flow cells on a 9×9 local valley drainage patch.
    const widthM = Math.max(200, spot.cellM);
    const side = 9, half = (side - 1) / 2;
    const height = new Float64Array(side * side), wet = new Uint8Array(side * side);
    for (let i = 0; i < height.length; i++) {
      const bed = at((i % side - half) * widthM, (Math.floor(i / side) - half) * widthM, widthM);
      if (!bed.ok) return bed;
      height[i] = bed.value.heightM;
      wet[i] = Number(bed.value.wet);
    }
    const flow = drainFog(fog.flow, height, wet, fog.depthM, wind.eastMS, wind.northMS, widthM, surfaceM);
    mist = { ...fog, depthM: flow.depthM, driftEastMS: flow.eastMS, driftNorthMS: flow.northMS };
  }
  const sheets = [];
  for (const sheet of sky.sheets) {
    if (!sheet.wave || !sheet.grains && spot.cellM >= sheet.cellWidthM) { sheets.push(sheet); continue; }
    const along = unit(eastNorthToTangent(spot.direction, sheet.wave.eastMS, sheet.wave.northMS));
    const at = ground(waters, spot.direction, radiusM, along);
    if (sheet.grains) {
      const side = 32;
      const stepM = sheet.cellWidthM / 6;
      const heights = new Float64Array(side * side);
      for (let i = 0; i < heights.length; i++) {
        const bed = at((i % side - side / 2) * stepM, (Math.floor(i / side) - side / 2) * stepM, stepM);
        if (!bed.ok) return bed;
        heights[i] = bed.value.heightM;
      }
      let vapour: Float64Array | undefined;
      if (weather && sheet.grains.crest.gas.transported) {
        const across = cross(spot.direction, along);
        vapour = new Float64Array(9);
        for (let j = 0; j < vapour.length; j++) {
          const offsetM = (j / (vapour.length - 1) - 0.5) * side * stepM;
          const direction = unit(add(spot.direction, across, offsetM / radiusM));
          const local = weather.at({ direction, cellM: spot.cellM, heightM: 0 }, 'sustained');
          if (!local.ok) return local;
          const fraction = local.value.upperVapourFraction;
          if (fraction === undefined) return failed({ kind: 'part-not-in-yet', what: 'vapour above the tropopause' });
          vapour[j] = fraction;
        }
      }
      const grains = terrainWake(sheet.grains, heights, stepM, vapour);
      if (grains) sheets.push({ ...sheet, ...waveLayer(grains, sheet.kindName, sheet.cause === 'upper-atmosphere', sheet.iceShare) });
      continue;
    }
    const lift = leeLiftM(at, sheet.cellWidthM);
    if (!lift.ok) return lift;
    // source: planet-clouds-4 clouds.rs, moist crest thickness and optical depth. Use the diagnosed condensation height and humidity.
    const excessM = lift.value - (240 - (240 - 45) * sheet.cover);
    if (excessM <= 0) continue;
    const thicknessM = Math.min(2.6 * excessM, 1500) + 20;
    const baseM = sheet.baseM + 0.35 * lift.value;
    sheets.push({ ...sheet, baseM, topM: baseM + thicknessM, cover: 1,
      extinctionPerKm: 26 * (excessM / 1000) ** 0.8 * 1000 / thicknessM });
  }
  return succeeded({ ...air, sky: { ...sky, fog: mist, sheets } });
}
