import { broken } from '../../../core/result';
import { systemFrames } from '../../../engine/simulate/worlds/scene';
import { localPose, placeWorld } from '../../../kinds/land/planet/land/local-view';
import { LAND_VIEWS, landScene } from '../../../kinds/land/planet/land/views';
import { LIVING_ALONE } from '../../../makers/life/flora/sites/all';
import { MAKERS } from '../../../makers/land/local-ground/core';
import { keptOf } from '../../../makers/land/local-ground/kept';
import type { Maker } from '../../../makers/land/local-ground/makers';
import { ALIEN_SYSTEMS, REEF_SYSTEMS, UNLISTED_SYSTEMS } from './alien-systems';
import { alienLook } from './alien-worlds';

const land = new Map(LAND_VIEWS.map(view => [view.id, view]));
const namedId = (prefix: string, maker: Maker) => [prefix + maker.replaceAll(' ', '-'), maker] as const;
const local = new Map([...LIVING_ALONE.map(maker => namedId('place-', maker)), ...MAKERS.map(maker => namedId('ground-', maker))]);
export const groundDesignNames = [...land.keys(), ...[...local].filter(([, maker]) => keptOf(maker).ok).map(([name]) => name)];

const imagined = new Map([...ALIEN_SYSTEMS, ...REEF_SYSTEMS, ...UNLISTED_SYSTEMS].map(system => [system.id, system]));
export const imaginedDesignNames = [...imagined.keys()];

function imaginedGround(name: string) {
  const system = imagined.get(name);
  if (!system) return;
  const made = system.make(), world = made.spheres.find(sphere => sphere.id === 'world')!, { planet } = world;
  if (!world.land) return;
  if (world.land.place) world.land = { ...world.land, place: { ...world.land.place, bed: true } };
  world.groundDesign = { gases: planet?.gases, wetSurface: !!planet?.water };
  const scene = { ...made, frame: { ...made.frame, id: name } };
  return { name: system.name, scene: { ...scene, look: alienLook(scene, system.view), seenIn: 'eye' as const } };
}

export function designedGround(name: string) {
  const view = land.get(name);
  if (view) return { name: view.name, scene: landScene(view) };
  const maker = local.get(name);
  if (!maker) return imaginedGround(name);
  const kept = keptOf(maker);
  if (!kept.ok) return;
  const scene = placeWorld(name, maker, 0n), world = scene.spheres.find(sphere => sphere.land);
  if (!world) broken('A local ground design has solid ground');
  const ground = systemFrames(scene).solid.find(body => body.ground.id.endsWith('/' + world.id + '/ground'));
  if (!ground) broken('A local ground design has a ground frame');
  const { look } = localPose(scene, ground.ground, world.radiusM, kept.value);
  const displayName = maker[0]!.toUpperCase() + maker.slice(1).replaceAll('-', ' ');
  const planet = world.planet;
  world.groundDesign = { gases: planet?.gases, wetSurface: !!planet?.liquid || !!planet?.water };
  return { name: displayName, scene: { ...scene, look, seenIn: 'eye' as const } };
}
