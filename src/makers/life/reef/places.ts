import { BoundedMap } from '../../../core/memory/cache';
import type { LaidScene } from '../../shared/laid/scene';
import { sub, unit } from '../flora/growth/kit';
import { type Affine, type Vector3 } from '../flora/growth/kit';
import { coverAtSpot, habitatOrganisms, levelOfColony, settlePatch } from './habitat';
import { buildReefPicture, diveLampByBandWm2, wantOver } from './picture';
import { colonyStand } from './stand';
import type { ReefForm } from './standing';
import { PROOF_WORLDS } from './sea-worlds';
import { reefView, type ReefView, type ReferenceViewName } from './views';

export const REEF_PLACES = [
  'garden-2m', 'garden-10m', 'garden-20cm', 'garden-night', 'reef-wall', 'crest-surf', 'bleached', 'fish-school',
  'kelp-forest', 'seagrass-bank', 'vent-colony', 'drifters',
] as const satisfies readonly ReferenceViewName[];
export type ReefPlace = typeof REEF_PLACES[number];

const views = new BoundedMap<ReefPlace, ReefView>(REEF_PLACES.length);
export function reefPlace(name: ReefPlace): ReefView {
  let view = views.get(name);
  if (!view) views.set(name, view = reefView(name));
  return view;
}

export function reefPlaceLight(name: ReefPlace): readonly number[] {
  const { patch: { habitat }, picture } = reefPlace(name);
  return picture.blueDiveLamp ? diveLampByBandWm2(picture.lampPowerScale) : habitat.bandIrradianceWm2;
}

const scenes = new Map<ReefPlace, LaidScene>();
export function reefPlaceScene(name: ReefPlace): LaidScene {
  const known = scenes.get(name);
  if (known) return known;
  const { patch, want, picture } = reefPlace(name);
  const { surfaces } = buildReefPicture(patch, want, { ...picture, includeColonies: false });
  scenes.clear();
  scenes.set(name, surfaces);
  return surfaces;
}

export interface Colonies {
  readonly form: ReefForm;
  readonly stands: { readonly matrix: Affine; readonly tint: Vector3 }[];
  readonly nearestM: number;
}

// source: legacy reef-life/zone.ts levelOf, the forms finer than this are cups as shapes; coarser ones are cut from it by the engine at its own error
const FINEST_SHARED = 2;
const colonies = new BoundedMap<ReefPlace, readonly Colonies[]>(REEF_PLACES.length);
export function reefPlaceColonies(name: ReefPlace): readonly Colonies[] {
  const known = colonies.get(name);
  if (known) return known;
  const { patch, want: asked, picture } = reefPlace(name), { habitat, swell } = patch;
  const organisms = habitatOrganisms(habitat), cover = coverAtSpot(habitat, organisms), want = wantOver(cover, asked, picture.coverScale);
  const grows = cover.community !== 'hydrothermal-vent' && cover.community !== 'pelagic-drifters';
  const by = new Map<string, Colonies & { nearestM: number }>();
  for (const colony of grows ? settlePatch(patch, want, organisms) : []) {
    const fine = Math.max(picture.minColonyLevel ?? 0, levelOfColony(colony, want)), level = Math.min(fine, FINEST_SHARED);
    const { order, baseKey, matrix, tint } = colonyStand(colony, { habitat, swell, timeS: 0, fine, maxVariants: picture.maxShapesPerKind ?? 2 });
    const key = baseKey + '/' + level, awayM = Math.hypot(...sub(colony.p, want.eye));
    const same = by.get(key);
    if (!same) by.set(key, { form: { colony: { ...order, level } }, stands: [{ matrix, tint }], nearestM: awayM });
    else { same.stands.push({ matrix, tint }); same.nearestM = Math.min(same.nearestM, awayM); }
  }
  const all = [...by.values()].sort((a, b) => a.nearestM - b.nearestM);
  colonies.set(name, all);
  return all;
}

// source: ESTIMATE, the sheet of the bed in the scene lies on this ground and its mesh is coarser than the relief, so the ground keeps under it
const UNDER_BED_M = 0.6;
export function reefBedM(name: ReefPlace, xM: number, yM: number): number {
  const { patch } = reefPlace(name);
  return patch.at(patch.alongForX(xM), yM, 2).p[2] - UNDER_BED_M;
}

export function reefPlaceSeen(name: ReefPlace) {
  const { patch, want: { eye, look, fovDeg }, renderHints: hints } = reefPlace(name), world = PROOF_WORLDS[0]!;
  const [x, y, z] = unit(sub(look, eye));
  const shining = hints.dayScale > 0;
  return {
    world: { name: world.id, seed: world.seed, radiusM: 6.371e6, gravity: world.gravityMS2, star: world.starWarmthK, flux: 1361, dayS: 86400,
      locked: false, pressure: 101325, warmth: patch.habitat.warmthK, deep: 4000, ice: 0, oxygen: true },
    form: 'Reef', depth: patch.habitat.depthM, under: 0, eye: [...eye] as [number, number, number],
    az: Math.atan2(y, x) * 180 / Math.PI, pitch: Math.asin(z) * 180 / Math.PI, fov: fovDeg,
    sun: [hints.sunAzimuthDeg, hints.sunElevationDeg] as [number, number], gain: shining ? 1 : 0, sunless: !shining, lid: 0, pass: 1, wind: hints.waveSpeedMS,
    // source: reef-life scenes.ts sea and planet-ocean dive, the four numbers of a sea are pigment, brown matter, silt and wind
    sea: { chl: hints.seaKdPerM, cdom: hints.seaCdom, silt: hints.seaSilt, chalk: 0 }, dyes: [], milk: 0, murk: 0, strata: [], specks: 0,
    // source: reef-life scenes.ts lamp, two lamps beside the camera that shine every way
    lamps: hints.lamps.map(({ offsetLocalM: [right, up, ahead], powerW }) => ({ at: [right, up, ahead] as [number, number, number], to: [0, 0, 1] as [number, number, number], power: powerW, hot: 0, edge: 0, warm: 1 - (hints.warmLamp ?? 0) })),
    moons: [], ev: hints.stops, wb: hints.whiteBalance,
  };
}
