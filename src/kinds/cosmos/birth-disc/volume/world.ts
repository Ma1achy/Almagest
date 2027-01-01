import { magnitude, sub, type Vector3 } from '../../../../core/math/vec';
import { parsecM } from '../../../../core/physics/constants';
import { convert, type Frame } from '../../../../core/physics/frames/coordinates';
import { keptWorld } from '../../../../engine/render/level/kept';
import type { OpenWorld, WorldAsk, WorldHost } from '../../../../engine/render/level/open-world';
import type { SystemStar } from '../../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../../engine/render/level/world';
import { steadyBlocks } from '../../../../engine/render/picture/steady-blocks';
import type { VolumeBlock } from '../../../../engine/render/picture/volume-store';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { birthAt, type Birth } from '../../../../makers/cosmos/discs/planet-forming-disc';
import { AU } from '../../../../universe/systems/record';
import { seconds, YEAR_S, type Moment } from '../../../../universe/time/clock';
import { waves } from '../bands';
import type { DiscGrid, DiscLight } from './grid';
import type { DiscSpace } from './part';
import { discRows } from './rows';
import { reachAu } from './winds';
import { gridLaid, lightLaid } from './work';

const LEVEL = 'birth-disc/volume';
// source: OURS, a disc narrower than this is less than the light of a point
const LEAST_PX = 2;

interface DiscCell extends Cell { readonly disc: Birth; readonly axes: readonly number[]; readonly star: Sphere; readonly system: Frame; readonly distanceM: number }
type Grid = DiscGrid & { readonly birth: Birth; readonly block: VolumeBlock };
type Light = DiscLight & { readonly block: VolumeBlock };
interface Held { gridKey: string; lightKey: string; grid?: Grid; light?: Light }

export function discAt(disc: Birth, since: Moment, time: Moment): Birth {
  return birthAt(disc, seconds(time - since) / YEAR_S);
}

export function discWorld(host: WorldHost, laid = { grid: gridLaid, light: lightLaid }): OpenWorld {
  const steady = steadyBlocks();
  let made = 0;
  return keptWorld<Held>(host, [LEVEL], () => ({ gridKey: '', lightKey: '' }), kept => {
    function discOf(address: string, birth: Birth, um: readonly [number, number, number]): Held {
      const mine = kept.of(address), key = JSON.stringify(birth), lightKey = key + um.join();
      if (mine.gridKey !== key && !mine.gridKey.startsWith('coming ')) {
        mine.gridKey = 'coming ' + key;
        kept.make('The dust of ' + address, () => laid.grid(birth), grid => {
          mine.gridKey = key;
          mine.grid = { ...grid, birth, block: { key: `birth-disc/${address}/dust/${++made}`, revision: 1, data: grid.data } };
        });
      }
      if (mine.lightKey !== lightKey && !mine.lightKey.startsWith('coming ')) {
        mine.lightKey = 'coming ' + lightKey;
        kept.make('The scattered light of ' + address, () => laid.light({ birth, um }), light => {
          mine.lightKey = lightKey;
          mine.light = { ...light, block: { key: `birth-disc/${address}/light/${++made}`, revision: 1, data: light.data } };
        });
      }
      if (!mine.grid || mine.lightKey.startsWith('coming ')) kept.late.add('the disc of ' + address);
      return mine;
    }
    return ({ request }: WorldAsk): Readonly<Record<string, WorldLevel<Cell>>> => {
      const bands = request.pictureBands;
      if (!bands) return {};
      const um = waves(bands) as [number, number, number];
      const level: WorldLevel<DiscCell> = {
        *here(parent, eye) {
          const scene = 'materialize' in parent ? (parent as SystemStar).materialize()?.scene : undefined;
          if (!scene) return;
          const at = convert(eye.at, scene.frame).offset;
          for (const star of scene.spheres) {
            const { birth } = star;
            if (!birth || typeof birth.disc === 'string') continue;
            const distanceM = magnitude(sub(at, star.position as Vector3)), disc = discAt(birth.disc, birth.since, scene.time);
            if (disc.rmax * AU * eye.focalPx >= LEAST_PX * distanceM) yield { address: `${parent.address}/${star.id}/birth-disc`, disc, axes: birth.axes, star, system: scene.frame, distanceM };
          }
        },
        size: ({ disc, distanceM }) => ({ distanceM, radiusM: disc.rmax * AU, errorM: 0 }),
        children: () => [],
        flat({ address, disc, axes, star, system }, _eye, out) {
          const { grid, light } = discOf(address, disc, um);
          if (!grid) return;
          const frameM = system.unitPc * parsecM, centre = star.position.map(x => x / frameM) as Vector3, space = out.spaces[out.space(system)]! as DiscSpace;
          out.volumes.hold(grid.block);
          if (light) out.volumes.hold(light.block);
          const { data, points, light: lit } = discRows({ birth: grid.birth, axes, centre, bands, grid, light });
          (space.birthDiscs ??= []).push({ address, centre, halfUnits: reachAu(grid.birth) * AU / frameM, rows: { ...steady(address + '/rows', data), points, light: lit } });
        },
      };
      return { [LEVEL]: level };
    };
  });
}
