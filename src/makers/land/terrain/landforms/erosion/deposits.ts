import { YEAR } from '../../history/world';
import { across, dot, len, scale, sub, unit, type Vector3 } from '../../../../../core/math/vec';
import { drumlin } from '../water/ice/till';
import { byName } from '../../../../../core/random/chain';
import type { ClimateSample } from '../../../climate/sample';
import type { PlaceMatterRecord } from '../../../minerals/place';
import type { WaterReading } from '../../../waters/face';
import type { wearRate } from '../../history';
import type { Cond } from '../../history/conditions';
import { evaporite, repose } from '../../history/laws';
import { get } from '../../history/state';
import type { Stone } from '../../history/stone';
import { sat } from '../../noise';
import { bedAt, column } from '../../relief/beds';
import type { ReliefPart, ReliefSite } from './profiles';

export interface Exposure {
  rock: Stone;
  rate: ReturnType<typeof wearRate>;
  weather: Cond;
  state: Float64Array;
}

export interface District {
  seed: number;
  centre: Vector3;
  gradient: Vector3;
  heightM: number;
  hollow: number;
  ageYr: number;
  incisionM: number;
  exposure: Exposure;
  material: PlaceMatterRecord;
  air: ClimateSample;
  water: WaterReading;
}

// source: water/ice/till.ts, Clark et al. 2009, drumlin lengths 250–1000 m.
export const DISTRICT_M = 512;
export const resolvesDistrict = (cellM: number) => cellM < DISTRICT_M / 2;

export function deposits(district: District): ReliefSite {
  const { seed, centre, gradient, heightM, hollow, ageYr, exposure, material, air, water, incisionM } = district;
  const { rate, weather, rock, state } = exposure;
  const slope = len(gradient);
  const downhill = slope > 0 ? scale(gradient, -1 / slope) : across(centre);
  const wind = sub(air.windMS, scale(centre, dot(air.windMS, centre)));
  const parts: ReliefPart[] = [];
  const ageGyr = ageYr / 1e9;
  function add(id: string, cause: string, profile: ReliefPart['profile'], reliefM: number, widthM: number, lengthM: number, along = downhill) {
    if (!(Math.abs(reliefM) > 0 && widthM > 0 && lengthM > 0 && ageYr > 0)) return;
    parts.push({ id, cause, profile, slope, seed: byName(seed, 'land', id), reliefM, widthM, lengthM, along, ageGyr, openingM: get(state, 'open') });
  }
  const stack = column(seed), bed = stack.beds[bedAt(stack, heightM)]!;
  const widthM = bed.thick;
  const fallM = widthM * slope;
  const wearM = Math.min(widthM, ageYr * rate.sum);
  const looseM = get(state, 'cover');
  const dry = !water.surfacePresent;
  const ice = air.glacierIce;
  const shore = water.bodyKind === 'sea' && water.depthM < fallM;
  const bankM = Math.min(incisionM, ageYr * rate.rot);
  const sand = (material.minerals.quartz ?? 0) * material.matter.coatShare;
  const stable = repose(get(state, 'rnd'));
  if (dry && weather.flux > 0 && len(wind) > 0 && sand > 0 && slope < stable) {
    // source: Bagnold mass flux per metre per second, integrated over the blowing fraction of each year.
    const transportedM2 = weather.flux * weather.blow * ageYr * YEAR / rock.rho;
    const supply = Math.min(sand, transportedM2 / widthM ** 2);
    add('dunes', 'Wind transports loose sand onto the lee slope', 'crest', widthM * supply, widthM, 4 * widthM, unit(wind));
  }
  if (dry && slope > stable) {
    const slideM = Math.min(wearM, widthM * (slope - stable));
    add('talus', 'Loose rock settles at the foot of an unstable slope', 'cone', Math.min(slideM, looseM), widthM, 2 * widthM);
    add('rockfall scar', 'The slope exceeds the angle of repose', 'bowl', -slideM, widthM, widthM);
    if (rock.beds) {
      add('bedded cliff', 'Unequal wear exposes the beds', 'bench', Math.min(fallM, wearM), 2 * widthM, widthM);
      add('joints', 'Fractures open along exposed bedding', 'joints', -Math.min(rock.beds.L, wearM), widthM, widthM);
    }
  }
  if (dry && rock.beds && bed.hard >= 1 && weather.evap > weather.runoff)
    add('mesa', 'A resistant cap survives the retreat of softer beds', 'cap', wearM * bed.hard, widthM, 2 * widthM);
  if (shore && rock.beds && slope > stable)
    add('sea stack', 'Wave erosion isolates a resistant bed', 'cap', Math.min(wearM, fallM), widthM, widthM);
  if (ice > 0) {
    const { lengthM, widthM: breadthM, heightM: crestM } = drumlin(byName(seed, 'land', 'till'));
    if (dry && looseM > 0) add('drumlin', 'Sliding ice moulds soft till', 'streamlined',
      ice * Math.min(crestM, wearM), breadthM, lengthM);
    if (slope > 0 && hollow < 0)
      add('crevasses', 'Glacier ice stretches across a convex break in slope', 'crevasses',
        -ice * Math.min(fallM, wearM), breadthM, lengthM);
    if (slope > 0) add(heightM > 0 && heightM < ice * Math.min(fallM, wearM) && water.present ? 'fjord' : 'glacial trough', 'Moving ice scours a broad valley', 'trough',
      -ice * Math.min(fallM, wearM), breadthM, lengthM);
  }
  if (material.formation.nearVent && rock.melt)
    add('lava field', 'A flow cools downslope of a vent', 'flow', material.formation.meltFraction * widthM, widthM, 2 * widthM);
  if (dry && weather.damp > 0 && rate.frost > 0)
    add('frost wedges', 'Freezing water splits exposed rock', 'joints', -Math.min(rock.beds?.L ?? looseM, rate.frost * ageYr), widthM, widthM);
  if (dry && hollow > 0 && weather.evap > 0 && material.soil?.salinity > 0)
    add('salt pan', 'Evaporation leaves salts in a closed depression', 'bowl',
      Math.min(hollow * widthM, evaporite(weather.evap, ageYr, material.soil.salinity)), widthM, widthM);
  if (dry && water.present && weather.runoff > 0 && weather.evap > 0 && material.soil?.salinity > 0 && slope > 0 && slope < stable) {
    // source: ESTIMATE, salt-stairs form spacing 8.5 m for a 5 m bed, limited by site width and evaporite supply.
    const spacingM = Math.min(widthM, 8.5 / 5 * Math.min(5, evaporite(weather.evap, ageYr, material.soil.salinity)));
    add('rim pools', 'Saline runoff deposits mineral dams across the slope', 'pools', spacingM, widthM, 2 * widthM);
  }
  if (dry && air.annualRunoffMYr > 0) {
    const carbonate = (material.minerals.calcite ?? 0) + (material.minerals.dolomite ?? 0);
    if (carbonate > 0 && water.bodyKind === 'ground-water') {
      const availableM = Math.max(0, heightM - water.waterTableM);
      const dissolvedM = carbonate * ageYr * rate.rot;
      const dropM = Math.min(availableM, dissolvedM, widthM);
      add('karst', 'Runoff dissolves carbonate above the water table', 'bowl', -dropM, widthM, widthM);
      if (dissolvedM > availableM)
        add('tower karst', 'Coalescing hollows leave a steep carbonate remnant', 'tower', dropM, widthM, widthM);
    }
    if (weather.evap > weather.runoff && slope > 0 && rock.beds)
      add('badlands', 'Intermittent runoff dissects exposed beds', 'gullies', -Math.min(fallM, wearM), widthM, 2 * widthM);
    if (bankM > 0) {
      add('river terrace', 'Incision exposes a bench above the channel', 'bench', bankM, 2 * widthM, widthM);
      if (hollow > 0) add('alluvial fan', 'Sediment spreads where the channel flattens', 'cone', bankM * sat(hollow), widthM, 2 * widthM);
    }
  }
  return { centre, reachM: Math.max(...parts.map(p => Math.hypot(p.widthM, p.lengthM)), 0), parts };
}
