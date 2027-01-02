import { failed, succeeded } from '../../../core/result';
import { groundOf } from '../../../engine/simulate/surface/frame';
import type { Ground, GroundPlace } from '../../../kinds/land/planet/land/ground/gives';
import type { ThingGround } from '../../../engine/run/things/gives';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { globeSoon } from '../../deep-field/globe';
import { groundPicture } from '../../surface/picture';
import { sceneOfDesign, type Design } from './scene';

export async function designSurface(asked: PlaceAsked, design: Design, body: string | undefined, take: Take): Promise<Answer<Ground & ThingGround>> {
  const scene = sceneOfDesign(design, asked.moment);
  const sphere = scene.spheres.find(sphere => sphere.id === body);
  const land = sphere?.land;
  if (!sphere || !land || !body) return failed({ kind: 'nothing-there', address: asked.address, what: 'solid ground' });
  const { radiusM } = sphere;
  // source: a cold jump to the meadow on the twin (1 January 2027), the globe of a design was made where its height was asked, in one piece of 2.7 s on the page's own thread
  const globe = land.planet && !land.planet.giant ? await globeSoon(land.planet, radiusM) : undefined;
  if (globe && !globe.ok) return globe;
  const opened = await groundPicture(take).of(asked);
  if (!opened.ok) return opened;
  const ground: Ground & ThingGround = {
    land, radiusM,
    reliefAt(spot: Spot) {
      const sample = opened.value.surface(spot);
      if (!sample.ok) return sample;
      const { heightM } = sample.value;
      return heightM === undefined ? failed({ kind: 'part-not-in-yet', what: 'design ground height at ' + asked.address }) : succeeded(heightM);
    },
    at: (): Answer<GroundPlace> => failed({ kind: 'part-not-in-yet', what: 'ground history and loose material on ' + design.name }),
    thingGround: { ground: { body, frame: groundOf(scene, body), gravity: land.gravity, seed: land.seed, radiusM, land },
      metresPerUnit: 1, scene },
  };
  return succeeded(ground);
}
