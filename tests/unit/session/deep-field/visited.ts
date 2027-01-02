import histories from '../../../../src/makers/cosmos/interiors/plug';
import deepField from '../../../../src/session/deep-field/plug';
import type { Plug, VerbAsk } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import births from '../../../../src/universe/births/plug';
import { systemAt } from '../../../../src/universe/births/face';
import { placeKey } from '../../../../src/universe/address/place-key';
import type { FaceName } from '../../../../src/universe/address/faces';
import type { StarSystem } from '../../../../src/universe/systems/record';
import { NONE } from '../../../../src/universe/common';
import { succeeded } from '../../../../src/core/result';
import { valueOf } from '../../names/value';

const place = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const };

export function visitTo(spec: StarSystem['spec'], body?: string, cut?: FaceName) {
  const born = valueOf(systemAt(spec, 0n));
  const provider: Plug = {
    ...births, gives: { births: { open: async () => ({ of: async asked => succeeded({ ...born, moment: asked.moment }) }) } },
  };
  const cards = [provider, histories, deepField as Plug].map(card => cut
    ? { ...card, gives: Object.fromEntries(Object.entries(card.gives ?? {}).filter(([face]) => face !== cut)) }
    : card);
  const take = facesFor(cards, { seed: spec.seed, how: NONE })(deepField as Plug);
  const ask: Omit<VerbAsk, 'args'> = { seed: spec.seed, how: NONE, moment: 0n, flags: {}, address: placeKey({ ...place, body }), take };
  return { system: born.system, take, ask, answer: (...args: string[]) => deepField.verbs[0]!.answer({ ...ask, args }) };
}
