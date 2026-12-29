import { failed, succeeded, unhandled } from '../../../../core/result';
import type { Answer, AnswerFault, Faces, Take } from '../../../../universe/address/faces';
import { placeParts } from '../../../../universe/address/place-key';
import type { BodyEnvironment as Environment } from '../../magnetism/face';
import type { PastFault, Space, WorldPast } from './record';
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

function spaceOf(environment: Environment): Space | null {
  if (environment.kind !== 'world') return null;
  const { inside, field, bubble, loss } = environment;
  return {
    radiusM: inside.shape.meanRadiusM, xuvLossKgS: loss.xuvLossKgS,
    windLossKgS: loss.windSputteringKgS + loss.polarOutflowKgS,
    fieldT: field.surfaceEquatorialDipoleT, shield: bubble.shieldKind,
  };
}

export function worldPastFrom(take: Take): Faces['worldPast'] {
  return { of: async (asked): Promise<Answer<WorldPast>> => {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a planet or moon' });
    const planets = await take('planet');
    if (!planets.ok) return planets;
    const found = await planets.value.of({ ...asked, moment: 0n });
    if (!found.ok) return found;
    const space = await take('magnetism');
    if (!space.ok) return space;
    const past = await worldPast(found.value, async moment => {
      const there = await space.value.of({ address: asked.address, moment });
      if (!there.ok) return there.error.kind === 'nothing-there' ? succeeded(null) : there;
      return succeeded(spaceOf(there.value));
    });
    return past.ok ? succeeded(past.value) : failed(pastRefusal(past.error, asked.address));
  } };
}
