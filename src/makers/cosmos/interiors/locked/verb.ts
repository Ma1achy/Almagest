import { failed, succeeded, type Result } from '../../../../core/result';
import { add, dot, scale, type Vector3 } from '../../../../core/math/vec';
import * as det from '../../../../core/math/det';
import type { Climate } from '../../../land/climate/gives';
import { bodyAddress, type Asked, type AskedFault } from '../asked';
import { bandOf, carbonDioxideFrostK, sideOf, stripOf, type Band, type RingSample } from './bands';
import { tidalFigure } from './figure';

const STEP_DEG = 15, AROUND = 8, LOOKS = 72, CELL_M = 50000, TURN = Math.PI / 180;

function substellarOf(climate: Climate): Result<Vector3, AskedFault> {
  let best: Vector3 = [1, 0, 0], most = -Infinity;
  for (let i = 0; i < LOOKS; i++) {
    const at = i * 360 / LOOKS * TURN, direction: Vector3 = [det.cos(at), det.sin(at), 0];
    const found = climate.at({ direction, cellM: CELL_M });
    if (!found.ok) return found;
    if (found.value.sunlightWm2 > most) { most = found.value.sunlightWm2; best = direction; }
  }
  return succeeded(best);
}

function ring(climate: Climate, centre: Vector3, fromDeg: number): Result<readonly RingSample[], AskedFault> {
  const east: Vector3 = [-centre[1], centre[0], 0], north: Vector3 = [0, 0, 1];
  const samples: RingSample[] = [];
  const cos = det.cos(fromDeg * TURN), sin = det.sin(fromDeg * TURN);
  for (let k = 0; k < AROUND; k++) {
    const round = (k + 0.5) * 360 / AROUND * TURN, c = det.cos(round), s = det.sin(round);
    const across = add(scale(east, c), north, s);
    const direction = add(scale(centre, cos), across, sin);
    const away = add(scale(centre, -sin), across, cos);
    const found = climate.at({ direction, cellM: CELL_M });
    if (!found.ok) return found;
    const v = found.value;
    samples.push({
      kelvin: v.annualMeanKelvin, warmestMonthKelvin: v.warmestMonthKelvin, coldestMonthKelvin: v.coldestMonthKelvin,
      rainMYr: v.annualRainMYr, towardStarMS: -dot(v.windMS, away), sea: v.isSea, seaIce: v.seaIce, snowCover: v.snowCover,
    });
  }
  return succeeded(samples);
}

export async function lockedAsked(asked: Asked): Promise<Result<object, AskedFault>> {
  const address = bodyAddress(asked, 'locked');
  if (!address.ok) return address;
  const planets = await asked.take('planet');
  if (!planets.ok) return planets;
  const place = { address: address.value, moment: asked.moment };
  const planet = await planets.value.of(place);
  if (!planet.ok) return planet;
  const { body, airPa, airShares } = planet.value;
  if (!body.locked) return failed({ kind: 'nothing-there', address: address.value, what: 'a tidally locked world (this one has its own day)' });
  const [interiors, climates] = await Promise.all([asked.take('interior'), asked.take('climate')]);
  if (!interiors.ok) return interiors;
  if (!climates.ok) return climates;
  const [inside, climate] = await Promise.all([interiors.value.of(place), climates.value.of(place)]);
  if (!inside.ok) return inside;
  if (!climate.ok) return climate;
  const centre = substellarOf(climate.value);
  if (!centre.ok) return centre;
  const icy = inside.value.zones.at(-1)?.matter === 'ice-ih';
  const heatWm2 = inside.value.heat.surfaceFluxWm2;
  const bands: Band[] = [];
  for (let fromDeg = 0; fromDeg <= 180; fromDeg += STEP_DEG) {
    const samples = ring(climate.value, centre.value, fromDeg);
    if (!samples.ok) return samples;
    bands.push(bandOf(fromDeg, samples.value, heatWm2, icy));
  }
  const strip = stripOf(bands);
  const figure = tidalFigure(inside.value);
  const day = bands[0]!, night = bands[bands.length - 1]!;
  const frostK = airPa > 0 && airShares.co2 ? carbonDioxideFrostK(airPa * airShares.co2) : null;
  const why = [
    'It turns once a round, so one face has the star overhead always and the other never',
    `Under the star it is ${Math.round(day.kelvin - 273.15)} °C and opposite ${Math.round(night.kelvin - 273.15)} °C; the air carries the difference`,
    strip ? `Water can be liquid from ${strip.fromDeg}° to ${strip.toDeg}° from the point under the star, where the star stands ${90 - strip.fromDeg}° to ${90 - strip.toDeg}° high`
      : 'Nowhere along it is water liquid for a year',
    `The tide holds it ${Math.round(figure.faceM)} m out towards the star and away from it, and ${Math.round(-figure.poleM)} m in at the poles`,
    frostK === null ? 'No carbon dioxide to freeze out on the night side'
      : night.coldestKelvin < frostK ? `The night is colder than ${Math.round(frostK)} K, where its carbon dioxide freezes out and the air can fall in` : `The night stays above the ${Math.round(frostK)} K frost point of its carbon dioxide`,
  ];
  return succeeded({
    address: address.value, airPa, heatWm2, strip, figure,
    bands: bands.map(band => ({ ...band, side: strip ? sideOf(band, strip.fromDeg, strip.toDeg) : band.fromSubstellarDeg < 90 ? 'day' : 'night' })),
    why, missing: [{ kind: 'part-not-in-yet', what: 'the life that lives along the strip' }],
  });
}
