import { facesFor } from '../../../../../src/session/plug/faces';
import { plugs } from '../../../../../src/session/plug/cards';
import { placed, systemFrame } from '../../../../../src/session/star-systems/scene';
import { systemFrames, type BodyScene, type Sphere } from '../../../../../src/engine/simulate/worlds/scene';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { add, facing, scale, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { systems, type SystemStar } from '../../../../../src/engine/render/level/system';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { FrameLight } from '../../../../../src/engine/render/debug-picture/light';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { Collector } from '../../../../../src/engine/render/picture/collect';
import { Hosts, type FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { attachBodyLight, BodyLight } from '../../../../../src/engine/render/volume/scene/bodies';
import { ringWorld } from '../../../../../src/kinds/cosmos/ring/world';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import type { WorldHost } from '../../../../../src/engine/render/level/open-world';
import type { Cell, World, WorldLevel } from '../../../../../src/engine/render/level/world';

export const SEED = 42, GALAXY = '10/14/-56/9/0';

/** The first star of one cell of a galaxy whose seeded system holds a ringed world, found through the ages face by address and date. */
export async function ringedPlace(seed = SEED, most = 400) {
  const rings = plugs.find(plug => plug.id === 'ring-light')!;
  const take = facesFor(plugs, { seed, how: NONE })({ ...rings, reads: ['ages', 'light'] });
  const ages = await take('ages');
  if (!ages.ok) throw Error(JSON.stringify(ages.error));
  for (let n = 0; n < most; n++) {
    const star = [8, 12, 3, 0, n] as const;
    const state = await ages.value.of({ address: placeKey({ galaxy: GALAXY, star }), moment: 0n });
    if (!state.ok || !('system' in state.value) || !state.value.system) continue;
    const system = state.value.system.system;
    const body = system.bodies.find(b => b.ring && b.ring.depth > .2);
    if (body) return { take, star, system, body };
  }
  throw Error(`No ringed world in ${most} stars`);
}

/** The visit at a ringed world: the system's scene, the eye a few radii out and above the ring, and the levels that the page opens. */
export async function visit(size = 96, far = 7, lift = .35) {
  const found = await ringedPlace();
  const { system, body } = found;
  const frame = systemFrame(system, { ...sceneFrame(3), id: GALAXY }, [1, 2, .1]);
  const first = placed(system, frame, 0n, null, 64);
  const planet = first.spheres.find(s => s.id === body.id)!;
  const sun = first.spheres.find(s => s.albedo === undefined)!;
  const toSun = unit(sub(sun.position as Vector3, planet.position as Vector3));
  const pole = unit((planet.spin?.pole ?? [0, 0, 1]) as Vector3);
  const side = unit(sub(toSun, scale(pole, toSun.reduce((a, x, i) => a + x * pole[i]!, 0))));
  const eye = add(planet.position as Vector3, scale(unit(add(side, scale(pole, lift))), far * planet.radiusM)) as Vector3;
  const scene: BodyScene = { ...placed(system, frame, 0n, eye, 64), of: found.star as unknown as BodyScene['of'] };
  const ahead = unit(sub(planet.position as Vector3, eye));
  const camera = { ...defaultCamera(size, size), mode: 'fly' as const, flyPos: eye, flyQuat: facing(ahead, pole) };
  const known = systemFrames(scene).known;
  const frames = { scene: scene.frame, known };
  const light = new FrameLight();
  const channels = channelsOf(light.bands);
  if (!channels.ok) throw Error('No bands');
  const request = { debug: { system: 'interstellar/light' }, pictureBands: light.bands, time: 0n } as unknown as BareRequest;
  const faults: string[] = [];
  let woken = 0;
  const host = { take: found.take, wake: () => { woken++; }, cause: () => 0 } as unknown as WorldHost;
  const bodies = new BodyLight(host, () => { woken++; });
  const rings = ringWorld(host);
  const star: SystemStar = { address: 'star', materialize: () => ({ scene, frames }) };
  const stars: WorldLevel<SystemStar> = { here: () => [star], size: () => ({ radiusM: 1e13, distanceM: 1e13, errorM: 1e13 }), children: () => ['systems'], flat: () => {} };
  const none: WorldLevel<Cell> = { here: () => [], size: () => ({ radiusM: 0, distanceM: 1, errorM: 0 }), children: () => [], flat: () => {} };
  const draw = () => {
    bodies.begin(request, true);
    rings.begin?.(request);
    const world = { roots: ['stars'], levels: { stars, systems: systems(undefined, false), interstellar: attachBodyLight(none, bodies.collect(request, channels.value, f => faults.push(JSON.stringify(f)))),
      ...rings.levels({ request, camera, bodies: scene }) } } as unknown as World;
    const flat = new FlatScene();
    const reading = makeFrame(world, { frames, camera, address: frames.scene.id, time: 0n, seed: SEED }, { budget: 100000, errorPx: 1 }, flat);
    return { flat, reading };
  };
  /** The light picture's scene once nothing is waited for. */
  const settle = async () => {
    for (let turn = 0; turn < 200; turn++) {
      const made = draw();
      const flatFrame = { camera, scene: made.flat, frames, force: false } as FlatFrame;
      const view = new FlatView();
      view.update(camera, frames, made.flat.spaces);
      if (!made.reading.late.length) {
        const collector = new Collector();
        const out = collector.collectScene(flatFrame, view, new Hosts<FlatFrame>());
        if (!out.ok) throw Error(JSON.stringify(out.error));
        if (out.value.rings.length) return { light: out.value, view, faults: [...faults, ...rings.faults ?? []] };
      }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw Error('The ring never came: ' + JSON.stringify({ faults, ring: rings.faults, late: draw().reading.late, woken }));
  };
  return { ...found, planet: planet as Sphere, sun, scene, camera, frames, channels: channels.value, draw, settle };
}
