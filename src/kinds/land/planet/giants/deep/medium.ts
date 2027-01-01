// source: cloud/giant-descent scene.py and src/volume.rs
import * as det from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { radiance } from '../../../../../core/physics/light/planck';
import { PAINT_UM } from '../../../../../core/physics/matter/substances/paint';
import { draw } from '../../../../../core/random/chain';
import type { CloudColumn } from '../../../../../engine/render/volume/clouds/gives';
import { giantStormsAt, type GiantStorm } from '../../../../../makers/land/weather/giant/index';
import { JUPITER_METALS } from '../../../../../makers/land/weather/giant/decks';
import type { Moment } from '../../../../../universe/time/clock';
import type { Falling } from '../fall/flow';
import { gasPerM, type Colour } from '../fall/light';
import type { MapWork } from '../jobs/work';
import type { Kind } from '../kinds';
import { amountsOf, seenOnMap } from './amounts';
import { columnsOf, deckShares, falling as fallingShare, shreds, smallStorms, type Place } from './cloud';
import { sphereGrain } from './grain';
import type { Layer } from './shape';
import { stackAt, type Stack } from './stack';
import { towerShare, towersOf, type Tower } from './towers';

export interface Seeing { readonly falling: Falling; readonly map: MapWork; readonly kind: Kind }

export interface DeepSample {
  readonly bar: number;
  readonly warmthK: number;
  readonly densityKgM3: number;
  readonly cloudPerM: number;
  readonly fallingPerM: number;
  readonly deck: string | null;
  readonly grainM: number;
  readonly forward: number;
  readonly scatteredPerM: Colour;
  readonly takenPerM: Colour;
  readonly givenPerM: Colour;
}

export interface GiantPlace {
  readonly stack: Stack;
  readonly place: Place;
  sample(altitudeM: number, halfM?: number): DeepSample;
}

// source: scene.py, falling snow and rain take 0.16 per length unit per km and hardly absorb; g 0.9.
const FALLING_PER_KM = 0.16, FALLING_FORWARD = 0.9, FALLING_GRAIN_M = 5e-4;
// source: decks.py SOLAR methane.
const SOLAR_METHANE = 5.4e-4;
// source: model.py, the unit of length is the scale height at the highest base over 27 km.
const UNIT_KM = 27, MOST_PER_DEPTH = 4.2, MOST_STORM = 11;

const colours = (of: (k: 0 | 1 | 2) => number): Colour => [of(0), of(1), of(2)];

const degreesOf = (kelvin: number): Colour => [radiance(kelvin, PAINT_UM[0]), radiance(kelvin, PAINT_UM[1]), radiance(kelvin, PAINT_UM[2])];

function layersOf(stack: Stack): { layers: Layer[]; unit: number; stormDeck: number } {
  const decks = stack.decks, unit = decks[0]!.thicknessM / 1000 / 0.52 / UNIT_KM;
  const loud = decks.map(d => d.warmingK * Math.min(d.extinctionPerM * d.thicknessM, 40));
  const stormDeck = loud.indexOf(Math.max(...loud));
  const layers = decks.map((d, i): Layer => {
    const thickKm = d.thicknessM / 1000, perKm = d.extinctionPerM * 1000;
    return {
      baseKm: d.cloudBaseAltitudeM / 1000, thickKm, perKm, mostPerKm: Math.max(perKm * MOST_PER_DEPTH, i === stormDeck ? MOST_STORM / unit : 0),
      vigour: Math.min(Math.max(d.warmingK / 5, 0.12), 1), soft: d.baseWarmthK < 200 ? 1.5 : 1,
    };
  });
  return { layers, unit, stormDeck };
}

function towersNear(storms: readonly GiantStorm[], direction: Vector3, radiusKm: number, seed: number, layers: readonly Layer[], stormDeck: number, unit: number, leanEast: number, leanNorth: number) {
  const ceiling = layers[0]!.baseKm + 4.4 * layers[0]!.thickKm, near: { towers: Tower[]; eastKm: number; northKm: number }[] = [];
  for (const storm of storms) {
    if (storm.kind !== 'plume') continue;
    const [x, y, z] = storm.centre, across = Math.max(Math.hypot(x, y), 1e-9);
    const east = [-y / across, x / across, 0] as const, north = [-z * east[1], z * east[0], across] as const;
    const eastKm = radiusKm * (direction[0] * east[0] + direction[1] * east[1]);
    const northKm = radiusKm * (direction[0] * north[0] + direction[1] * north[1] + direction[2] * north[2]);
    if (direction[0] * x + direction[1] * y + direction[2] * z < 0 || Math.hypot(eastKm, northKm) > storm.radiusM / 1000 + 400 * unit) continue;
    const id = Math.round(storm.radiusM) >>> 0;
    const towers = towersOf({ eastKm: 0, northKm: 0, strength: storm.strength, leanEast, leanNorth }, layers, stormDeck, ceiling, unit,
      (use, k) => draw(seed, 'giant.tower.' + use + '.' + k, id));
    near.push({ towers, eastKm, northKm });
  }
  return near;
}

export function giantPlaceAt({ falling, map, kind }: Seeing, direction: Vector3, footprintM: number, moment: Moment): GiantPlace {
  const { record, world } = falling, stack = stackAt(falling, direction);
  const methane = Math.min(SOLAR_METHANE * (record.metals ?? JUPITER_METALS), 0.3);
  const radiusKm = world.radiusM / 1000, grain = sphereGrain(world.seed, direction, radiusKm);
  const cloudy = stack.decks.length > 0;
  const { layers, unit, stormDeck } = cloudy ? layersOf(stack) : { layers: [], unit: 1, stormDeck: 0 };
  const seen = seenOnMap(map, kind, direction, footprintM / world.radiusM);
  const amounts = amountsOf(seen, kind, record, direction, grain, unit);
  const reach = { unit, cellKm: Math.max(footprintM / 1000, 0.01) };
  const place: Place = { decks: layers, amounts: layers.map((_, i) => amounts.decks[i]!), grain, leanEast: amounts.leanEast, leanNorth: amounts.leanNorth, storm: amounts.storm, stormDeck, reach };
  const columns = columnsOf(place);
  const storms = cloudy ? towersNear(giantStormsAt(record, world, moment), direction, radiusKm, world.seed, layers, stormDeck, unit, amounts.leanEast, amounts.leanNorth) : [];
  return {
    stack, place,
    sample(altitudeM, halfM = 0) {
      const z = altitudeM / 1000, halfKm = halfM / 1000, bar = stack.barAt(altitudeM), warmthK = stack.warmthAt(altitudeM), densityKgM3 = stack.densityAt(altitudeM);
      const perKm = layers.map(() => 0);
      if (cloudy) {
        const shares = deckShares(place, columns, z, halfKm), adrift = shreds(place, z);
        let tower = 0;
        for (const s of storms) tower = Math.max(tower, towerShare(s.towers, grain, s.eastKm, s.northKm, z, reach, halfKm));
        layers.forEach((l, i) => {
          let share = Math.min(Math.max(shares[i]! + adrift[i]!, 0), 1);
          if (i === stormDeck) share = Math.min(Math.max(share + smallStorms(place, z, halfKm) * MOST_STORM / unit / l.mostPerKm, tower), 1);
          perKm[i] = share * l.mostPerKm;
        });
      }
      const cloudPerM = perKm.reduce((a, b) => a + b, 0) / 1000;
      const fallingPerM = cloudy ? fallingShare(place, z) * FALLING_PER_KM / unit / 1000 : 0;
      let main = -1;
      perKm.forEach((v, i) => { if (v > 1e-4 && (main < 0 || v > perKm[main]!)) main = i; });
      const gas = gasPerM(densityKgM3, world.molarMassKg, methaneThere(methane, bar, warmthK));
      const cloudScattered = (k: 0 | 1 | 2) => perKm.reduce((a, v, i) => a + v / 1000 * stack.decks[i]!.scattering[k], 0);
      const scattered = colours(k => gas.scattered[k] + cloudScattered(k) + fallingPerM);
      const taken = colours(k => gas.taken[k] + cloudPerM - cloudScattered(k));
      const heat = degreesOf(warmthK);
      return {
        bar, warmthK, densityKgM3, cloudPerM, fallingPerM,
        deck: main < 0 ? null : stack.decks[main]!.condensate.name,
        grainM: main < 0 ? FALLING_GRAIN_M : stack.decks[main]!.grainM,
        forward: main < 0 ? fallingPerM > 0 ? FALLING_FORWARD : 0 : stack.decks[main]!.forward,
        scatteredPerM: scattered, takenPerM: taken,
        givenPerM: [taken[0] * heat[0], taken[1] * heat[1], taken[2] * heat[2]],
      };
    },
  };
}

// source: model.py, methane is rained out above its own cloud: ln p(bar) = 10.73 - 1168 / T.
const methaneThere = (mole: number, bar: number, warmthK: number) => Math.min(mole, det.exp(Math.min(10.73 - 1168 / warmthK, 50)) / bar);

export function giantMedium(at: GiantPlace): CloudColumn['sample'] {
  return (lowM, highM) => {
    const thick = Math.max(highM - lowM, 0), many = Math.min(Math.max(Math.ceil(thick / 500), 1), 8);
    let extinction = 0, rain = 0, water = 0, ice = 0, grain = 0;
    for (let i = 0; i < many; i++) {
      const s = at.sample(lowM + (i + 0.5) / many * thick, thick / many / 2);
      extinction += s.cloudPerM / many;
      rain += s.fallingPerM / many;
      // source: extinction of grains much wider than the light, 3 W / (2 rho r).
      water += s.cloudPerM * 2 * 1000 * s.grainM / 3 / many;
      if (s.warmthK < 273.15) ice += s.cloudPerM / many;
      grain += s.cloudPerM * s.grainM / many;
    }
    return {
      waterKgM3: water, iceShare: extinction > 0 ? ice / extinction : 0, extinctionPerKm: extinction * 1000, dustOpticalDepth: 0,
      rainPerKm: rain * 1000, radiusUm: extinction > 0 ? grain / extinction * 1e6 : 0, refractiveIndex: 1.33, cover: extinction > 0 ? 1 : 0,
    };
  };
}
