import { failed, succeeded } from '../../../core/result';
import { matterOfSystem } from '../../../makers/cosmos/galaxy/physics/gravity';
import type { Gravity } from '../../../makers/cosmos/galaxy/physics/gives';
import type { Answer, PlaceAsked } from '../../../universe/address/faces';
import type { StarSystem } from '../../../universe/systems/record';
import type { Design } from './index';

export function designGravity({ address, moment }: PlaceAsked, design: Design, system: StarSystem): Answer<Gravity> {
  const noGalaxy = (): Answer<never> => failed({ kind: 'nothing-there', address, what: 'a galaxy round this design' });
  return succeeded({ at: noGalaxy, pullMS2: noGalaxy, potentialM2S2: noGalaxy, matterAlong: matterOfSystem(system, { galaxy: design.scene.frame.parent!.id, star: design.scene.of! }, moment) });
}
