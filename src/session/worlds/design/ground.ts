import { broken } from '../../../core/result';
import { livingSphere, systemFrames, type BodyScene } from '../../../engine/simulate/worlds/scene';
import { localPose, placeWorld } from '../../../kinds/land/planet/land/local-view';
import { LAND_VIEWS, landScene } from '../../../kinds/land/planet/land/views';
import { LIVING_ALONE } from '../../../makers/life/flora/sites/all';
import { MAKERS } from '../../../makers/land/local-ground/core';
import { keptOf } from '../../../makers/land/local-ground/kept';
import type { Maker } from '../../../makers/land/local-ground/makers';
import { WORLDS } from '../../../makers/land/planet-sites/living/record';
import { PICTURES } from '../../../makers/built/made/pictures';
import { LISTED, PICTURED, madeStage } from '../made-stage';
import { WORK_LIST, workStage } from '../works-stage';

const land = new Map(LAND_VIEWS.map(view => [view.id, view]));
const namedId = (prefix: string, maker: Maker) => [prefix + maker.replaceAll(' ', '-'), maker] as const;
const local = new Map([...LIVING_ALONE.map(maker => namedId('place-', maker)), ...MAKERS.map(maker => namedId('ground-', maker))]);
export const groundDesignNames = [...land.keys(), ...[...local].filter(([, maker]) => keptOf(maker).ok).map(([name]) => name)];

const works = new Map(WORK_LIST.map(([view, title]) => ['work-' + view, { view, title }]));
const titles = new Map(LISTED);
const pictures = new Map([...PICTURES.map(([name]) => name), ...titles.keys()].filter(PICTURED).map(name => ['made-' + name.replaceAll(' ', '-'), name]));
export const builtDesignNames = [...works.keys(), ...pictures.keys()];
export const designNames = [...groundDesignNames, ...builtDesignNames];

function onDesignedGround(scene: BodyScene): BodyScene {
  for (const world of scene.spheres) if (world.land && world.planet)
    world.groundDesign = { gases: world.planet.gases, wetSurface: !!world.planet.liquid || !!world.planet.water };
  return { ...scene, seenIn: 'eye' };
}

function builtDesign(name: string) {
  const work = works.get(name);
  if (work) return { name: work.title, scene: onDesignedGround(workStage(work.view, livingSphere)) };
  const picture = pictures.get(name);
  if (picture === undefined) return;
  const stage = madeStage(picture, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM));
  if (!stage.ok) broken(`A listed picture has a stage, and ${stage.error.name} has none`);
  return { name: titles.get(picture) ?? picture, scene: onDesignedGround(stage.value) };
}

export function designedGround(name: string) {
  const built = builtDesign(name);
  if (built) return built;
  const view = land.get(name);
  if (view) return { name: view.name, scene: landScene(view) };
  const maker = local.get(name);
  if (!maker) return;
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
