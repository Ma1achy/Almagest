import { unreadable, type FileFault } from '../../../../../core/loading/held-file';
import { attemptAsync, succeeded, type Result } from '../../../../../core/result';
import { len, unit, type Vector3 } from '../../../../../core/math/vec';
import { convert } from '../../../../../core/physics/frames/coordinates';
import type { Bands } from '../../../../../core/physics/light/emission/bands';
import { radiance } from '../../../../../core/physics/light/planck';
import { heard } from '../../../../../core/workers/spawn';
import type { OpenWorld, WorldAsk, WorldHost } from '../../../../../engine/render/level/open-world';
import type { GroundBody } from '../../../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../../../engine/render/level/world';
import { channelsOf as pictureChannels } from '../../../../../engine/render/picture/bands';
import type { VolumeBlock } from '../../../../../engine/render/picture/volume-store';
import { hasWorkers, work } from '../../../../../engine/run/jobs/index';
import type { BodyScene } from '../../../../../engine/simulate/worlds/scene';
import type { Planet } from '../../../../../makers/land/planet-sites/living/record';
import { sayFault } from '../../../../../universe/address/faces';
import { giantPlan, type MapWork } from '../jobs/work';
import type { KindName } from '../kinds';
import { channelsOf, columnsSoon, kindOf, mapHere, mapSoon } from '../look';
import type { GiantSpace } from './part';
import { globeLight, globeMap, globeRows, globeShape } from './rows';

// source: ESTIMATE, under this it is a point of light like any other far body
const LEAST_RADIUS_PX = 1.5;

interface GlobeCell extends Cell { readonly body: GroundBody; readonly planet: Planet }
interface Laid { readonly block: VolumeBlock; readonly firsts: readonly number[] }

const starsOf = ({ spheres }: BodyScene) => spheres.filter(({ albedo, temperatureK }) => albedo === undefined && temperatureK > 0);

export function giantWorld(host: WorldHost): OpenWorld {
  const lights = new Map<string, VolumeBlock | 'coming'>(), laid = new WeakMap<MapWork, Map<number, Laid>>();
  const late = new Set<string>(), faults = new Set<string>(), failed = new Set<string>(), asked = new Set<string>();
  const told = new Map<string, VolumeBlock>();
  let changed = false, revision = 0;
  const arrived = () => { changed = true; host.wake(); };

  function mapOf(kind: KindName, radiusM: number, address: string): MapWork | undefined {
    const held = mapHere(kind, radiusM), key = kind + ' ' + radiusM;
    if (held || failed.has(key)) return held;
    late.add('map of ' + address);
    if (asked.has(key)) return;
    asked.add(key);
    heard(mapSoon(kind, radiusM).then(made => {
      asked.delete(key);
      if (!made.ok) { failed.add(key); faults.add(sayFault({ kind: 'not-loaded', face: 'weather', why: made.error.message })); }
      arrived();
    }), 'The map of ' + address);
  }
  function lightOf(kind: KindName, planet: Planet, bands: Bands, kelvin: number, address: string): VolumeBlock | undefined {
    const channels = channelsOf(planet, bands, kelvin), key = ['giant-light', kind, JSON.stringify(channels)].join('/'), held = lights.get(key);
    if (held && held !== 'coming') return held;
    late.add('light of ' + address);
    if (held || failed.has(key)) return;
    lights.set(key, 'coming');
    heard(attemptAsync(async (): Promise<Result<Float32Array, FileFault>> => {
      if (hasWorkers()) return work().request<Result<Float32Array, FileFault>>(giantPlan, 'light', { name: kind, channels }, 'screen');
      const read = await columnsSoon();
      return read.ok ? succeeded(globeLight(kind, read.value, channels)) : read;
    }, unreadable('the light of a giant')).then(made => {
      const answer = made.ok ? made.value : made;
      if (answer.ok) lights.set(key, { key, revision: 1, data: answer.value });
      else { lights.delete(key); failed.add(key); faults.add('The light of ' + address + ': ' + answer.error.message); }
      arrived();
    }), 'The light of ' + address);
  }
  function laidFrom(map: MapWork, finest: number, key: string): Laid {
    const levels = laid.get(map) ?? new Map<number, Laid>();
    laid.set(map, levels);
    const held = levels.get(finest);
    if (held) return held;
    const { data, firsts } = globeMap(map, finest), made = { block: { key: ['giant-map', key, finest].join('/'), revision: 1, data }, firsts };
    levels.set(finest, made);
    return made;
  }

  function sameOr(key: string, data: Float32Array): VolumeBlock {
    const last = told.get(key);
    if (last && last.data.length === data.length && last.data.every((x, i) => Object.is(x, data[i]))) return last;
    const block = { key, revision: ++revision, data };
    told.set(key, block);
    return block;
  }

  return {
    roots: ['giants/globes'],
    begin() { changed = false; late.clear(); },
    news: () => changed,
    get late() { return [...late]; },
    get faults() { return [...faults]; },
    levels({ request, bodies, systems }: WorldAsk): Record<string, WorldLevel<Cell>> {
      const bands = request.pictureBands;
      if (!bands) return {};
      const picture = pictureChannels(bands);
      if (!picture.ok) { faults.add(sayFault(picture.error)); return {}; }
      const wm2PerNmgy = picture.value.wm2PerNmgy as Vector3;
      const globes: WorldLevel<GlobeCell, GroundBody> = {
        *here(body, eye) {
          const { own, sphere, ring, distanceM } = body, planet = sphere.planet;
          if (!own || ring || !planet?.giant || sphere.radiusM * eye.focalPx < LEAST_RADIUS_PX * distanceM) return;
          yield { address: body.address + '/globe', body, planet };
        },
        size: ({ body }) => ({ distanceM: body.distanceM, radiusM: body.sphere.radiusM, errorM: 0 }),
        children: () => [],
        flat({ address, body, planet }, eye, out) {
          const { own, sphere: { radiusM }, system, distanceM } = body, kind = kindOf(planet), scene = systems?.get(system.id)?.scene ?? bodies;
          if (!own || !scene) return;
          const suns = starsOf(scene), map = mapOf(kind, radiusM, address);
          const kelvin = suns.reduce((most, { temperatureK, radiusM: wide }) => temperatureK ** 4 * wide ** 2 > most.power ? { power: temperatureK ** 4 * wide ** 2, kelvin: temperatureK } : most, { power: 0, kelvin: 5772 }).kelvin;
          const light = lightOf(kind, planet, bands, kelvin, address);
          if (!map || !light) return;
          const finest = Math.min(map.levels.length - 2, Math.max(0, Math.floor(Math.log2(distanceM / radiusM / eye.focalPx * map.rows / Math.PI))));
          const { block, firsts } = laidFrom(map, finest, kind + ' ' + radiusM);
          const ways = suns.map(sun => ({ sun, at: convert({ frame: system, cell: [0, 0, 0], offset: sun.position }, own).offset as Vector3 }));
          const rows = sameOr(address + '/rows', globeRows(planet, radiusM, map, finest, firsts, bands, wm2PerNmgy, kelvin, ways.map(({ sun, at }) => {
            // source: solid angle of a uniformly bright projected stellar disc
            const angleSr = Math.PI * (sun.radiusM / len(at)) ** 2;
            return { way: unit(at), wm2: bands.channels.map((channel, c) => wm2PerNmgy[c]! * angleSr * channel.reduce((sum, [um, weight]) => sum + weight * radiance(sun.temperatureK, um, bands.z), 0)) as unknown as Vector3 };
          })));
          const index = out.space(own), space = out.spaces[index]! as Partial<GiantSpace> & typeof out.spaces[number];
          const globe = { address, shape: globeShape(planet, radiusM), blocks: [block, light, rows].map(held => out.volumes.hold(held)) };
          if (space.giants) space.giants.push(globe);
          else Object.assign(space, { giants: [globe] });
        },
      };
      return { 'giants/globes': globes };
    },
  };
}
