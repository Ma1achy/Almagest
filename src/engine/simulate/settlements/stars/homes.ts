import { succeeded } from '../../../../core/result';
import type { StarNear } from '../../../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { WorldCauses, WorldPeopleRecord } from '../../../../makers/built/settlements/people';
import type { Answer, PlaceAsked, Take } from '../../../../universe/address/faces';
import { placeKey } from '../../../../universe/address/place-key';
import type { Body } from '../../../../universe/systems/record';
import { atPlace } from '../../../run/fields/addressed';
import { habitatAt } from '../habitat';
import { lifeHistory } from '../life-history';

export interface StarWorldReadings {
  readonly native: readonly WorldPeopleRecord[];
  readonly worlds: readonly WorldCauses[];
}

const solid = (body: Body) => (body.kind === 'planet' || body.kind === 'moon') &&
  (body.make === 'sea' || body.make === 'rock' || body.make === 'ice');

export async function starWorlds(take: Take, galaxy: string, star: Pick<StarNear, 'place'>, asked: PlaceAsked, seed: number, survey: boolean):
Promise<Answer<StarWorldReadings>> {
  const onStar = { address: placeKey({ galaxy, star: star.place }), moment: asked.moment };
  const ages = await atPlace(take, 'ages', onStar);
  if (!ages.ok) return ages;
  const native: WorldPeopleRecord[] = [], worlds: WorldCauses[] = [];
  const bodies = ages.value.system?.system.bodies ?? [];
  for (const body of bodies.filter(solid)) {
    const onWorld = { ...onStar, address: placeKey({ galaxy, star: star.place, body: body.id }) };
    const own = await atPlace(take, 'native-peoples', onWorld);
    if (own.ok) {
      native.push(own.value);
      worlds.push(own.value.causes);
    } else if (own.error.kind !== 'nothing-there') return own;
    else if (survey) {
      const life = await atPlace(take, 'life', onWorld);
      if (!life.ok) return life;
      const history = await lifeHistory(life.value);
      if (!history.ok) return history;
      const habitat = await habitatAt(take, onWorld, seed, history.value);
      if (!habitat.ok) return habitat;
      worlds.push(habitat.value);
    }
  }
  return succeeded({ native, worlds });
}
