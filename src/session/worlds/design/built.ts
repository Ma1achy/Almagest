import { broken } from '../../../core/result';
import { livingSphere, type BodyScene } from '../../../engine/simulate/worlds/scene';
import { WORLDS } from '../../../makers/land/planet-sites/living/record';
import { PICTURES } from '../../../makers/built/made/pictures';
import { LISTED, PICTURED, madeStage } from '../made-stage';
import { WORK_LIST, workStage } from '../works-stage';
import { flightNames, flightStage } from './flights';

const works = new Map(WORK_LIST.map(([view, title]) => ['work-' + view, { view, title }]));
const titles = new Map(LISTED);
const pictures = new Map([...PICTURES.map(([name]) => name), ...titles.keys()].filter(PICTURED).map(name => ['made-' + name.replaceAll(' ', '-'), name]));
export const builtDesignNames = [...works.keys(), ...pictures.keys(), ...flightNames];

function onDesignedGround(scene: BodyScene): BodyScene {
  for (const world of scene.spheres) if (world.land && world.planet)
    world.groundDesign = { gases: world.planet.gases, wetSurface: !!world.planet.liquid || !!world.planet.water };
  return { ...scene, seenIn: 'eye' };
}

export function designedBuilt(name: string) {
  const flight = flightStage(name, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM));
  if (flight) return { ...flight, scene: onDesignedGround(flight.scene) };
  const work = works.get(name);
  if (work) return { name: work.title, scene: onDesignedGround(workStage(work.view, livingSphere)) };
  const picture = pictures.get(name);
  if (picture === undefined) return;
  const stage = madeStage(picture, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM));
  if (!stage.ok) broken(`A listed picture has a stage, and ${stage.error.name} has none`);
  return { name: titles.get(picture) ?? picture, scene: onDesignedGround(stage.value) };
}
