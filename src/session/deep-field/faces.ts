import { failed, succeeded, type Result } from '../../core/result';
import type { AnswerFault, Faces, Take } from '../../universe/address/faces';
import { nitrogen } from '../../universe/systems/air/sea';
import type { PlanetNow } from '../../universe/systems/air/gives';
import { gravity } from '../../universe/systems/record';
import { describeFieldFault, describeInsideFault } from '../../engine/render/deep-field';
import { insideInputFromBody, solveInside, type InsideFault } from '../../makers/cosmos/interiors/face';
import { solveBodyEnvironment, type BodyEnvironment } from '../../makers/cosmos/magnetism/face';
import { bodyAsked } from './body';

function insideRefusal(fault: InsideFault): AnswerFault {
  return fault.kind === 'material-not-in-yet'
    ? { kind: 'part-not-in-yet', what: fault.material + ' interior' }
    : { kind: 'outside-law', law: 'interior', says: describeInsideFault(fault) };
}

export function interiorsFrom(take: Take): Faces['interior'] {
  return { of: async asked => {
    const at = await bodyAsked(take, asked);
    if (!at.ok) return at;
    const inside = solveInside(insideInputFromBody(at.value.system, at.value.body));
    return inside.ok ? inside : failed(insideRefusal(inside.error));
  } };
}

export function magnetismFrom(take: Take): Faces['magnetism'] {
  return { of: async (asked): Promise<Result<BodyEnvironment, AnswerFault>> => {
    const at = await bodyAsked(take, asked);
    if (!at.ok) return at;
    const environment = solveBodyEnvironment(at.value.system, at.value.body.id, asked.moment);
    if (environment.ok) return environment;
    return failed(environment.error.kind === 'inside-fault'
      ? insideRefusal(environment.error.fault)
      : { kind: 'outside-law', law: 'magnetism', says: describeFieldFault(environment.error) });
  } };
}

export function planetsFrom(take: Take): Faces['planet'] {
  return { of: async (asked): Promise<Result<PlanetNow, AnswerFault>> => {
    const at = await bodyAsked(take, asked);
    if (!at.ok) return at;
    const { system, body } = at.value;
    if (body.kind !== 'planet' && body.kind !== 'moon' && body.kind !== 'dwarf') {
      return failed({ kind: 'nothing-there', address: asked.address, what: 'planet, dwarf planet or moon' });
    }
    const gases = body.mix?.gases;
    if (!gases && body.air > 0) return failed({ kind: 'part-not-in-yet', what: 'atmospheric composition' });
    return succeeded({
      system, body, gravityMS2: gravity(body), meanK: body.warmth, airPa: body.air,
      airShares: gases ? { ...gases, n2: nitrogen(gases) } : {},
    });
  } };
}
