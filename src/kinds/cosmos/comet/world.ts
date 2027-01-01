import { magnitude, sub, type Vector3 } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import { convert, type Frame } from '../../../core/physics/frames/coordinates';
import { succeeded } from '../../../core/result';
import { keptWorld } from '../../../engine/render/level/kept';
import type { OpenWorld, WorldAsk, WorldHost } from '../../../engine/render/level/open-world';
import { isSystemStar } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import { steadyBlocks } from '../../../engine/render/picture/steady-blocks';
import type { CometInScene } from '../../../engine/simulate/worlds/scene';
import type { DustTail } from '../../../makers/cosmos/small-bodies/tails/dust';
import { ionTail } from '../../../makers/cosmos/small-bodies/tails/ions';
import { window, YEAR_STEPS, type Moment } from '../../../universe/time/clock';
import type { TailSpace } from './part';
import { tailRows, type TailTold } from './rows';
import { dustLaid } from './work';

const LEVEL = 'comet-tails/tail';
// source: OURS, a tail narrower than this is less than the light of a point
const LEAST_PX = 2;
// source: OURS, a comet at 1 au goes some two hundredths of its way from the star in a day, so a tail made for a day stands for it
const LASTS: Moment = YEAR_STEPS / 365n;
// source: OURS, a ray turns by half a degree at most in these five minutes
const STANDS: Moment = LASTS / 288n;

interface TailCell extends Cell { readonly comet: CometInScene; readonly system: Frame; readonly distanceM: number; readonly day: bigint; readonly time: Moment }
interface Held { key: string; dust?: TailTold['dust'] }

export function tailWorld(host: WorldHost, laid: (ask: CometInScene['tail']) => Promise<DustTail> = dustLaid): OpenWorld {
  const steady = steadyBlocks();
  let made = 0;
  return keptWorld<Held>(host, [LEVEL], () => ({ key: '' }), kept => {
    function dustOf(address: string, { tail }: CometInScene, day: bigint): TailTold['dust'] | undefined {
      const mine = kept.of(address), key = [tail.seed, tail.radiusM, tail.starWatts, day].join();
      if (mine.key !== key && !mine.key.startsWith('coming ')) {
        mine.key = 'coming ' + key;
        kept.make('The tail of ' + address, async () => succeeded(await laid(tail).finally(() => { mine.key = key; })), ({ cells, ...grid }) => {
          mine.dust = { ...grid, block: { key: `comet-tail/${address}/${++made}`, revision: 1, data: cells } };
        });
      }
      if (!mine.dust) kept.late.add('the tail of ' + address);
      return mine.dust;
    }
    return ({ request }: WorldAsk): Readonly<Record<string, WorldLevel<Cell>>> => {
      const bands = request.pictureBands;
      if (!bands) return {};
      const level: WorldLevel<TailCell> = {
        *here(parent, eye) {
          const scene = isSystemStar(parent) ? parent.materialize()?.scene : undefined;
          if (!scene?.comets) return;
          const at = convert(eye.at, scene.frame).offset, day = window(scene.time, LASTS).number, time = window(scene.time, STANDS).number * STANDS;
          for (const comet of scene.comets) {
            const distanceM = magnitude(sub(at, comet.position));
            if (comet.brightM * eye.focalPx >= LEAST_PX * distanceM) yield { address: `${parent.address}/${comet.id}/tail`, comet, system: scene.frame, distanceM, day, time };
          }
        },
        size: ({ comet, distanceM }) => ({ distanceM, radiusM: comet.brightM, errorM: 0 }),
        children: () => [],
        flat({ address, comet, system, day, time }, _eye, out) {
          const dust = dustOf(address, comet, day);
          if (!dust) return;
          const frameM = system.unitPc * parsecM, centre = comet.position.map(x => x / frameM) as Vector3, space = out.spaces[out.space(system)]! as TailSpace;
          out.volumes.hold(dust.block);
          const { data, points, light } = tailRows({ axes: comet.axes, centre, bands, fromStarM: magnitude(comet.tail.fromStarM), star: comet.star, dust, ions: ionTail(comet.tail), seed: comet.tail.seed, time });
          (space.cometTails ??= []).push({ address, centre, halfUnits: dust.mostM / frameM, rows: { ...steady(address + '/rows', data), points, light } });
        },
      };
      return { [LEVEL]: level };
    };
  });
}
