import { childFrame, PC_PER_KM, type Frame, type Vec3 } from '../../../core/physics/frames/coordinates';
import { draw } from '../../../core/random/chain';
import { broken } from '../../../core/result';
import { builtDesignNames, designedBuilt } from './built';
import { designedGiant, giantDesignNames } from './giants';
import { designedGround, groundDesignNames, imaginedDesignNames } from './ground';
import { designedPetrova, petrovaDesignNames } from './petrova';
import { designedStar, starDesignNames } from './star';
import { starPlace } from '../../../universe/address';
import { placeKey, starPart } from '../../../universe/address/place-key';
import type { StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import { designHome, designSeed, type DesignHome, type DesignPlace } from './home';
import type { BodyScene } from '../../../engine/simulate/worlds/scene';

const designs = new Map<string, Design>();
export const designNames = [...groundDesignNames, ...builtDesignNames, ...giantDesignNames, ...starDesignNames, ...petrovaDesignNames];
const known = new Set([...designNames, ...imaginedDesignNames]);

export interface Design {
  readonly seed: number;
  readonly name: string;
  readonly address: string;
  readonly scene: BodyScene;
  readonly body: string;
  readonly place: DesignPlace;
  readonly home: DesignHome;
  readonly at?: (time: Moment, frame: Frame) => Pick<BodyScene, 'rides' | 'fires' | 'look'> & Partial<Pick<BodyScene, 'spheres'>>;
  readonly system?: StarSystem;
}

interface Shown { readonly name: string; readonly seed: number; readonly body: string; readonly scene: BodyScene; readonly at?: Design['at']; readonly system?: StarSystem }

function made(name: string): Shown | undefined {
  const planet: Pick<Shown, 'name' | 'scene' | 'at'> | undefined = designedGround(name) ?? designedBuilt(name) ?? designedGiant(name);
  if (!planet) return designedStar(name) ?? designedPetrova(name);
  const { scene } = planet;
  const world = scene.spheres.find(sphere => scene.laid ? sphere.id === scene.laid[0]?.body : sphere.groundDesign && sphere.land || sphere.planet?.giant);
  const seed = world?.land?.seed ?? world?.planet?.seed ?? (scene.laid && 0);
  if (!world || seed === undefined) broken('A view names the body it designs');
  const missingGas = !!world.air && !world.groundDesign?.gases;
  const spheres = missingGas ? scene.spheres.map(sphere => sphere === world ? { ...world, air: undefined } : sphere) : scene.spheres;
  return { name: planet.name, seed, body: world.id, scene: { ...scene, spheres }, ...planet.at && { at: planet.at } };
}

// source: ESTIMATE, the designs were exposed for their own dark ground, not for a card in the sun; by the meter's estimate of the ground, awaited.ts groundLevel, three stops leave each as bright as its old picture down to ground of five hundredths
const OLD_PICTURE_STOPS = 3;
const withOldPicture = new Set(designNames);

export function designNamed(name: string): Design | undefined {
  const existing = designs.get(name);
  if (existing) return existing;
  const shown = made(name);
  if (!shown) return;
  const { scene: original, body, seed: worldSeed } = shown;
  const star = starPlace(worldSeed, original.frame.offset);
  const base = original.frame.parent!, root = base.parent!;
  const seed = designSeed(name, worldSeed);
  // source: use the existing scene's galactic radius as the extent of the named address space
  const offset = [0, 1, 2].map(axis => (2 * draw(seed, 'chain.galaxy', axis) - 1) * base.radius * base.unitPc) as Vec3;
  const galaxy = childFrame(root, { id: name, kind: 'galaxy', unitPc: base.unitPc, cell: base.cell, offset });
  const system = placeKey({ galaxy: name, star });
  const frame = childFrame(galaxy, { ...original.frame, id: system, offset: [0, 0, 0] });
  const place = { seed: worldSeed, at: original.frame.offset, reachM: frame.radius * frame.unitPc * 1000 / PC_PER_KM };
  const design = { seed: worldSeed, place, home: designHome(name, place), name: shown.name, address: placeKey({ galaxy: name, star, body }), body,
    ...shown.at && { at: shown.at }, ...shown.system && { system: shown.system },
    scene: { ...original, ...withOldPicture.has(name) && { sunlitStops: original.sunlitStops ?? OLD_PICTURE_STOPS }, frame, of: star } };
  designs.set(name, design);
  return design;
}

export const isDesigned = (key: string) => known.has(key.split('>')[0]!);

export function designSystem(key: string): Design | undefined {
  const [name, star, ...rest] = key.split('>');
  if (!name || !star || rest.length) return;
  const design = designNamed(name);
  if (design && starPart(design.scene.of!) === star) return design;
}

export function sceneOfDesign(design: Design, time: Moment, frame: Frame = design.scene.frame): BodyScene {
  const { spheres, rides, fires, look } = design.at?.(time, frame) ?? {};
  return { ...design.scene, ...spheres && { spheres }, ...rides && { rides }, ...fires && { fires }, ...look && { look }, frame, time };
}

export function seatOf({ home, scene }: Design, galaxy: Frame): Frame {
  const own = scene.frame.parent!;
  return childFrame(galaxy, { id: own.id, kind: 'galaxy', unitPc: own.unitPc, offset: [...home.spot] });
}
