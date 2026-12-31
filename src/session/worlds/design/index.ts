import { childFrame, type Frame, type Vec3 } from '../../../core/physics/frames/coordinates';
import { draw } from '../../../core/random/chain';
import { broken } from '../../../core/result';
import { builtDesignNames, designedBuilt } from './built';
import { designedGiant, giantDesignNames } from './giants';
import { designedGround, groundDesignNames, imaginedDesignNames } from './ground';
import { designedPetrova, petrovaDesignNames } from './petrova';
import { designedStar, starDesignNames } from './star';
import { galaxySeed, starPlace } from '../../../universe/address';
import { placeKey, starPart } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import type { GalaxyWish } from '../../galaxy/search';
import { webCentreMpc, webRadiusMpc } from '../../flight/web';
import type { BodyScene } from '../../../engine/simulate/worlds/scene';

const designs = new Map<string, Design>();
export const designNames = [...groundDesignNames, ...builtDesignNames, ...giantDesignNames, ...starDesignNames, ...petrovaDesignNames];
const known = new Set([...designNames, ...imaginedDesignNames]);
// source: ESTIMATE, in distances of the Sun from the middle of its galaxy, the quiet disc outside the bright inner arms
const QUIET = [1, 1.3] as const;

export interface DesignHome { readonly wish: GalaxyWish; readonly spot: Vec3 }

export interface Design {
  readonly seed: number;
  readonly name: string;
  readonly address: string;
  readonly scene: BodyScene;
  readonly body: string;
  readonly home: DesignHome;
  readonly at?: (time: Moment, frame: Frame) => BodyScene;
}

interface Shown { readonly name: string; readonly seed: number; readonly body: string; readonly scene: BodyScene; readonly at?: Design['at'] }

function made(name: string): Shown | undefined {
  const planet = designedGround(name) ?? designedBuilt(name) ?? designedGiant(name);
  if (!planet) return designedStar(name) ?? designedPetrova(name);
  const { scene } = planet;
  const world = scene.spheres.find(sphere => scene.laid ? sphere.id === scene.laid[0]?.body : sphere.groundDesign && sphere.land || sphere.planet?.giant);
  const seed = world?.land?.seed ?? world?.planet?.seed ?? (scene.laid && 0);
  if (!world || seed === undefined) broken('A view names the body it designs');
  const missingGas = !!world.air && !world.groundDesign?.gases;
  const spheres = missingGas ? scene.spheres.map(sphere => sphere === world ? { ...world, air: undefined } : sphere) : scene.spheres;
  return { name: planet.name, seed, body: world.id, scene: { ...scene, spheres } };
}

export function designNamed(name: string): Design | undefined {
  const existing = designs.get(name);
  if (existing) return existing;
  const shown = made(name);
  if (!shown) return;
  const { scene: original, body, seed: worldSeed } = shown;
  const star = starPlace(worldSeed, original.frame.offset);
  const base = original.frame.parent!, root = base.parent!;
  const seed = galaxySeed(worldSeed, { scene: name, seed: worldSeed });
  // source: use the existing scene's galactic radius as the extent of the named address space
  const offset = [0, 1, 2].map(axis => (2 * draw(seed, 'chain.galaxy', axis) - 1) * base.radius * base.unitPc) as Vec3;
  const galaxy = childFrame(root, { id: name, kind: 'galaxy', unitPc: base.unitPc, cell: base.cell, offset });
  const system = placeKey({ galaxy: name, star });
  const frame = childFrame(galaxy, { ...original.frame, id: system, offset: [0, 0, 0] });
  const [x, y, z] = original.frame.offset, turn = 2 * Math.PI * draw(seed, 'chain.place'), out = QUIET[0] + (QUIET[1] - QUIET[0]) * draw(seed, 'chain.place', 1);
  const spot: Vec3 = [out * (x * Math.cos(turn) - y * Math.sin(turn)), out * (x * Math.sin(turn) + y * Math.cos(turn)), z];
  const fromMpc = webCentreMpc.map((at, axis) => at + webRadiusMpc * (2 * draw(seed, 'chain.group', axis) - 1) / Math.sqrt(3)) as Vec3;
  const design = { seed: worldSeed, home: { wish: { start: 'spiral' as const, fromMpc }, spot }, name: shown.name, address: placeKey({ galaxy: name, star, body }), body,
    ...shown.at && { at: shown.at }, scene: { ...original, frame, of: star } };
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
  return { ...design.scene, ...design.at && { spheres: design.at(time, frame).spheres }, frame, time };
}

export function seatOf({ home, scene }: Design, galaxy: Frame): Frame {
  const own = scene.frame.parent!;
  return childFrame(galaxy, { id: own.id, kind: 'galaxy', unitPc: own.unitPc, offset: [...home.spot] });
}
