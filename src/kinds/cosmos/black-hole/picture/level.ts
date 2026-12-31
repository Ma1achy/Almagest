import { magnitude, sub } from '../../../../core/math/vec';
import { convert, type Frame } from '../../../../core/physics/frames/coordinates';
import type { FlatSpace } from '../../../../engine/render/debug-picture/scene';
import type { OpenWorld, WorldAsk } from '../../../../engine/render/level/open-world';
import type { SystemStar } from '../../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../../engine/render/level/world';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { placeKey } from '../../../../universe/address/place-key';
import type { Moment } from '../../../../universe/time/clock';
import { gravityM, reachRg, type HoleDisc } from '../index';

export interface SeenHole {
  readonly address: string;
  readonly positionM: readonly [number, number, number];
  readonly disc: HoleDisc;
  readonly axes: readonly number[];
  readonly moment: Moment;
}
export interface HoleSpace extends FlatSpace { holes?: SeenHole[] }
interface HoleCell extends Cell { readonly frame: Frame; readonly sphere: Sphere; readonly seen: SeenHole }

const LEVEL = 'black-holes/pictures';

const level: WorldLevel<HoleCell> = {
  steady: true,
  *here(parent) {
    if (!('materialize' in parent)) return;
    const scene = (parent as SystemStar).materialize()?.scene;
    for (const sphere of scene?.spheres ?? []) {
      if (!sphere.hole) continue;
      const galaxy = scene!.frame.parent?.id, address = galaxy && scene!.of ? placeKey({ galaxy, star: scene!.of, body: sphere.id }) : [parent.address, sphere.id].join('/');
      yield { address: [parent.address, sphere.id, 'hole'].join('/'), frame: scene!.frame, sphere,
        seen: { address, positionM: [sphere.position[0], sphere.position[1], sphere.position[2]], disc: sphere.hole.disc, axes: sphere.hole.axes, moment: scene!.time } };
    }
  },
  size: ({ frame, sphere, seen }, eye) => ({ radiusM: reachRg(seen.disc) * gravityM(seen.disc.massSun), errorM: 0,
    distanceM: magnitude(sub(convert(eye.at, frame).offset, sphere.position)) }),
  children: () => [],
  flat({ frame, seen }, _, out) {
    const space: HoleSpace = out.spaces[out.space(frame)]!;
    (space.holes ??= []).push(seen);
  },
};

export const holeWorld = (): OpenWorld => ({
  roots: [LEVEL],
  levels: ({ request }: WorldAsk): Readonly<Record<string, WorldLevel<Cell>>> => request.picture ? { [LEVEL]: level } : {},
});
