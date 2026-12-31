import { unreadable, type FileFault } from '../../../../../core/loading/held-file';
import { attemptAsync, succeeded, type Result } from '../../../../../core/result';
import { len, scale, type Vector3 } from '../../../../../core/math/vec';
import type { Bands } from '../../../../../core/physics/light/emission/bands';
import { heard } from '../../../../../core/workers/spawn';
import type { OpenWorld, WorldAsk, WorldHost } from '../../../../../engine/render/level/open-world';
import { kelvinOf, sunsOver, sunWm2 } from '../../../../../engine/render/level/suns';
import type { GroundBody } from '../../../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../../../engine/render/level/world';
import { steadyBlocks } from '../../../../../engine/render/picture/steady-blocks';
import type { VolumeBlock } from '../../../../../engine/render/picture/volume-store';
import { ballLooks, type RingedSpace } from '../../../../../engine/render/volume/rings/gives';
import { hasWorkers, work } from '../../../../../engine/run/jobs/index';
import type { Planet } from '../../../../../makers/land/planet-sites/living/record';
import { sayFault } from '../../../../../universe/address/faces';
import { giantPlan, type MapWork, type PieceWork } from '../jobs/work';
import type { KindName } from '../kinds';
import { channelsOf, columnsSoon, giantLook, kindOf, mapHere, mapSoon, piecesNear, pieceSoon } from '../look';
import type { GiantSpace } from './part';
import { globeLight, globeMap, globeRows, globeShape, pieceRows, PIECES_HELD, turnShareOf } from './rows';

// source: ESTIMATE, under this it is a point of light like any other far body
const LEAST_RADIUS_PX = 1.5;
const NONE: ReadonlySet<string> = new Set();

interface GlobeCell extends Cell { readonly body: GroundBody; readonly planet: Planet }
interface Laid { readonly block: VolumeBlock; readonly firsts: readonly number[] }

export function giantWorld(host: WorldHost): OpenWorld {
  const lights = new Map<string, VolumeBlock | 'coming'>(), laid = new WeakMap<MapWork, Map<number, Laid>>();
  const late = new Set<string>(), faults = new Set<string>(), failed = new Set<string>(), asked = new Set<string>();
  const pieces = new Map<string, PieceWork | 'coming'>(), shown = new Map<string, ReadonlySet<string>>(), piecesLaid = new WeakMap<PieceWork, Map<number, VolumeBlock>>();
  const steady = steadyBlocks();
  // source: engine/run/jobs/priority.ts order, a globe that is not there yet is wrong by its whole width, and only what says so goes before the ground of a nearer world
  const widePx = new Map<string, number>(), gapOf = (address: string) => () => widePx.get(address) ?? 0;
  let changed = false;
  const arrived = () => { changed = true; host.wake(); };

  function mapOf(kind: KindName, radiusM: number, address: string): MapWork | undefined {
    const held = mapHere(kind, radiusM), key = kind + ' ' + radiusM;
    if (held || failed.has(key)) return held;
    late.add('map of ' + address);
    if (asked.has(key)) return;
    asked.add(key);
    heard(mapSoon(kind, radiusM, 'screen', undefined, undefined, gapOf(address)).then(made => {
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
      if (hasWorkers()) return work().request<Result<Float32Array, FileFault>>(giantPlan, 'light', { name: kind, channels }, 'screen', undefined, gapOf(address));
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

  function piecesOf(kind: KindName, address: string, eye: Vector3, pixelRad: number, radiusM: number, turnShare: number): VolumeBlock[] {
    const a = 2 * Math.PI * turnShare, onMap: Vector3 = [eye[0] * Math.cos(a) - eye[1] * Math.sin(a), eye[0] * Math.sin(a) + eye[1] * Math.cos(a), eye[2]];
    const found = piecesNear(kind, onMap, pixelRad, radiusM / 1e3, shown.get(address) ?? NONE).slice(0, PIECES_HELD);
    shown.set(address, new Set(found.map(({ name }) => name)));
    return found.flatMap(({ name }) => {
      const held = pieces.get(name), what = 'the storm ' + name + ' on ' + address;
      if (failed.has(name)) return [];
      if (!held) {
        pieces.set(name, 'coming');
        heard(pieceSoon(name, gapOf(address)).then(made => {
          if (made.ok) pieces.set(name, made.value);
          else { pieces.delete(name); failed.add(name); faults.add(sayFault({ kind: 'not-loaded', face: 'weather', why: made.error.message })); }
          arrived();
        }), what);
      }
      if (!held || held === 'coming') { late.add(what); return []; }
      const { km, radiusKm } = held.head, footRadii = pixelRad * Math.max(len(onMap) - 1, 0);
      const finest = Math.min(held.levels.length - 2, Math.max(0, Math.floor(Math.log2(footRadii * radiusKm / km))));
      const levels = piecesLaid.get(held) ?? new Map<number, VolumeBlock>();
      piecesLaid.set(held, levels);
      let block = levels.get(finest);
      if (!block) levels.set(finest, block = { key: ['giant-piece', name, finest].join('/'), revision: 1, data: pieceRows(held, finest) });
      return [block];
    });
  }

  return {
    roots: [giantPlan.id],
    begin() { changed = false; late.clear(); widePx.clear(); },
    news: () => changed,
    get late() { return [...late]; },
    get faults() { return [...faults]; },
    levels({ request, bodies, systems }: WorldAsk): Record<string, WorldLevel<Cell>> {
      const bands = request.pictureBands;
      if (!bands) return {};
      const globes: WorldLevel<GlobeCell, GroundBody> = {
        *here(body, eye) {
          const { own, sphere, ring, distanceM } = body, planet = sphere.planet;
          if (!own || ring || !planet?.giant || sphere.radiusM * eye.focalPx < LEAST_RADIUS_PX * distanceM) return;
          widePx.set(body.address + '/globe', sphere.radiusM * eye.focalPx / distanceM);
          yield { address: body.address + '/globe', body, planet };
        },
        size: ({ body }) => ({ distanceM: body.distanceM, radiusM: body.sphere.radiusM, errorM: 0 }),
        children: () => [],
        flat({ address, body, planet }, eye, out) {
          const { own, view, sphere: { radiusM }, system, distanceM } = body, kind = kindOf(planet), scene = systems?.get(system.id)?.scene ?? bodies;
          if (!own || !scene) return;
          const suns = sunsOver(scene, system, own), kelvin = kelvinOf(suns), map = mapOf(kind, radiusM, address);
          const light = lightOf(kind, planet, bands, kelvin, address);
          if (!map || !light) return;
          const finest = Math.min(map.levels.length - 2, Math.max(0, Math.floor(Math.log2(distanceM / radiusM / eye.focalPx * map.rows / Math.PI))));
          const { block, firsts } = laidFrom(map, finest, kind + ' ' + radiusM);
          const { data, points, light: lit, logLight } = globeRows(planet, radiusM, map, finest, firsts, bands, kelvin, suns.map(sun => ({ way: sun.way, wideRad: sun.wideRad, wm2: sunWm2(sun, bands, [1, 1, 1]) })));
          const rows = { ...steady(address + '/rows', data), points, light: lit, logLight };
          const near = !view ? [] : piecesOf(kind, address, scale(view.eye, 1e3 / radiusM), 1 / eye.focalPx, radiusM, turnShareOf(planet));
          for (const piece of near) out.volumes.hold(piece);
          out.volumes.hold(block);
          out.volumes.hold(light);
          const index = out.space(own), space = out.spaces[index]! as Partial<GiantSpace> & RingedSpace;
          ballLooks.set(body.address, giantLook(body.sphere));
          const globe = { address, shape: globeShape(planet, radiusM), map: block.key, light: light.key, pieces: near.map(({ key }) => key), rows };
          if (space.giants) space.giants.push(globe);
          else Object.assign(space, { giants: [globe] });
        },
      };
      return { [giantPlan.id]: globes };
    },
  };
}
