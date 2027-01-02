import { failed, succeeded, unhandled } from '../../../../core/result';
import type { Answer, AnswerFault, Faces, Take } from '../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../universe/address/place-key';
import type { Body } from '../../../../universe/systems/record';
import type { Moment } from '../../../../universe/time/clock';
import type { BodyEnvironment as Environment } from '../../magnetism/face';
import type { PastFault, Space, WorldState } from './record';
import type { AddressedWorldPast } from '../gives';
import { worldPast } from './history';

export function pastRefusal(fault: PastFault, address: string): AnswerFault {
  switch (fault.kind) {
    case 'before-birth': return { kind: 'nothing-there', address, what: 'this world before it was born' };
    case 'beyond-law': return { kind: 'outside-law', law: 'stellar evolution', says: `The stars are known up to ${fault.mostGyr} billion years of age, asked ${fault.ageGyr.toPrecision(4)}` };
    case 'gone': return { kind: 'nothing-there', address, what: `this world after ${fault.ageGyr.toPrecision(3)} billion years of age, when ${fault.why}` };
    case 'no-orbit': return { kind: 'nothing-there', address, what: 'an orbit round a star' };
    case 'no-inside': return { kind: 'part-not-in-yet', what: 'the inside of this world: ' + fault.why };
    case 'face': return fault.fault;
    default: return unhandled(fault);
  }
}

export function spaceOf(environment: Environment): Space | null {
  if (environment.kind !== 'world') return null;
  const { inside, field, bubble, loss } = environment;
  return {
    radiusM: inside.shape.meanRadiusM, xuvLossKgS: loss.xuvLossKgS,
    windLossKgS: loss.windSputteringKgS + loss.polarOutflowKgS,
    fieldT: field.surfaceEquatorialDipoleT, shield: bubble.shieldKind,
  };
}

export function worldPastFrom(take: Take): Faces['worldPast'] {
  const byBody = new WeakMap<Body, Promise<Answer<AddressedWorldPast>>>();
  return { of: async (asked): Promise<Answer<AddressedWorldPast>> => {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a planet or moon' });
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body });
    const planets = await take('planet');
    if (!planets.ok) return planets;
    const found = await planets.value.of({ address, moment: 0n });
    if (!found.ok) return found;
    const input = found.value, record = input.body;
    const held = byBody.get(record);
    if (held) return held;
    const pending = open().then(result => {
      if (!result.ok) byBody.delete(record);
      return result;
    });
    byBody.set(record, pending);
    return pending;

    async function open(): Promise<Answer<AddressedWorldPast>> {
      const space = await take('magnetism');
      if (!space.ok) return space;
      const past = await worldPast(input, async moment => {
        const there = await space.value.of({ address, moment });
        if (!there.ok) return there.error.kind === 'nothing-there' ? succeeded(null) : there;
        return succeeded(spaceOf(there.value));
      });
      if (!past.ok) return failed(pastRefusal(past.error, address));
      const history = past.value;
      return succeeded({ ...history, stateAt(moment: Moment): Answer<WorldState> {
        const state = history.at(moment);
        return state.ok ? state : failed(pastRefusal(state.error, address));
      } });
    }
  } };
}
