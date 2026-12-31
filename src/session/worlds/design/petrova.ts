import { childFrame, PC_PER_KM } from '../../../core/physics/frames/coordinates';
import { astronomicalUnitM } from '../../../core/physics/constants';
import { broken } from '../../../core/result';
import { arcAskForRecord, recordOfLived } from '../../../engine/render/star-life/record';
import { petrovaEyes, type PetrovaEyeName } from '../../../engine/render/star-life/eyes';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../../makers/cosmos/galaxy/catalogue/milky-way';
import { makeArc } from '../../../makers/life/star-life/flight/arc';
import { seededBloom } from './seeded-bloom';
import { galaxySeed } from '../../../universe/address';
import { catalogueAddress } from '../../../universe/catalogue/address';
import { sceneFrame } from '../../../universe/time/scene-frames';
import type { Moment } from '../../../universe/time/clock';
import type { BodyScene } from '../../../engine/simulate/worlds/scene';
import { placed } from '../../star-systems/scene';

const VIEWS: Readonly<Record<string, readonly [name: string, eye: PetrovaEyeName]>> = {
  'petrova-arc': ['Petrova line from the star to its planet', 'whole-line'],
  'petrova-seam': ['Petrova line where its veils begin to show', 'seam-40'],
  'petrova-veils-side': ['Veils of the Petrova line from the side', 'veils-side'],
  'petrova-veils-above': ['Veils of the Petrova line from above', 'veils-above'],
  'petrova-veils-inside': ['Between the veils of the Petrova line', 'veils-inside'],
  'petrova-sparks': ['Inside the Petrova line', 'sparks-inside'],
};
export const petrovaDesignNames = Object.keys(VIEWS);

export function designedPetrova(id: string) {
  if (!Object.hasOwn(VIEWS, id)) return;
  const [name, eyeName] = VIEWS[id]!, galaxy = catalogueAddress('10/273/448/247/0');
  if (!galaxy.ok) broken('The galaxy of the bloom has an address');
  const { system, host, face, arrival, moment } = seededBloom(galaxySeed(1, galaxy.value));
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: [...SUN_POSITION], radius: 40 * astronomicalUnitM });
  const at = (time: Moment, inFrame = frame): BodyScene => {
    const scene = placed(system, inFrame, time, null), star = scene.spheres.find(sphere => sphere.id === host.starId)!, quarry = scene.spheres.find(sphere => sphere.id === face.sourceWorld?.id);
    if (!quarry) broken('The planet the cells fly to stands in its scene');
    const life = { arrival, host, epoch: moment, orbitAngleAtEpochRad: Math.atan2(quarry.position[1] - star.position[1], quarry.position[0] - star.position[0]) };
    return { ...scene, spheres: scene.spheres.map(sphere => sphere === star ? { ...sphere, life } : sphere) };
  };
  const scene = at(moment), star = scene.spheres.find(sphere => sphere.life)!, record = recordOfLived(id, star.life!), ask = record && arcAskForRecord(record);
  if (!ask?.ok) broken('The arc of the bloom can be made');
  const { eyeRadii, fwd, up, fovYDeg } = petrovaEyes(makeArc(ask.value))[eyeName];
  const eye = [0, 1, 2].map(i => star.position[i]! + eyeRadii[i]! * star.radiusM) as [number, number, number];
  return { name, seed: system.spec.seed, body: star.id, at, scene: { ...scene, look: { eye, fwd: [...fwd] as [number, number, number], up: [...up] as [number, number, number], fov: fovYDeg } } };
}
