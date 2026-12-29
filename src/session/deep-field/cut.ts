import { failed, succeeded, type Result } from '../../core/result';
import { cutGeometry } from '../../engine/render/deep-field/geometry';
import { describeFieldFault } from '../../engine/render/deep-field';
import { solveBodyEnvironment } from '../../makers/cosmos/magnetism/face';
import { EDGE_ROW, PLATE_ROW, VENT_ROW } from '../../makers/land/planet-sites/living/crust';
import { placeKey, placeParts, WHOLE_UNIVERSE } from '../../universe/address/place-key';
import { bodyOf } from '../../universe/systems/record';
import { elapsedGyr } from '../../universe/time/now';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { groundFromInterior } from './crust';

export async function answerCut({ args, system, moment, flags, address }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const ids = args.slice(1);
  if (ids.length !== 3 || new Set(ids.map(id => id.toUpperCase())).size !== 3) {
    return failed({ kind: 'usage', say: 'Choose three different worlds by body ID' });
  }
  if (!system) return failed({ kind: 'usage', say: 'Visit a star before asking for its worlds' });
  const atDate = { ...system, spec: { ...system.spec, age: system.spec.age + elapsedGyr(moment) } };
  const at = address === null ? undefined : placeParts(address);
  const geometry = Object.hasOwn(flags, 'geometry');
  const worlds = [];
  for (const id of ids) {
    const body = bodyOf(atDate, id);
    if (!body || (body.kind !== 'planet' && body.kind !== 'moon')) {
      return failed({ kind: 'usage', say: `No planet or moon ${id} in this system` });
    }
    const env = solveBodyEnvironment(atDate, body.id, moment);
    if (!env.ok) return failed({ kind: 'outside-law', law: 'magnetism', says: describeFieldFault(env.error) });
    if (env.value.kind !== 'world') return failed({ kind: 'outside-law', law: 'interior', says: `No world interior for ${body.id}` });
    const { inside, field, loss } = env.value;
    const bodyAddress = at?.ok && at.value.star
      ? placeKey({ galaxy: at.value.galaxy, star: at.value.star, body: body.id })
      : WHOLE_UNIVERSE;
    const ground = await groundFromInterior(bodyAddress, atDate, body, inside);
    const plates = ground.ok
      ? {
        count: ground.value.plates.length / PLATE_ROW,
        boundaries: ground.value.edges.length / EDGE_ROW,
        volcanicSites: ground.value.vents.length / VENT_ROW,
        ...geometry && { boundaryRows: [...ground.value.edges] },
      }
      : ground.error;
    worlds.push({
      id: body.id, name: body.name, kind: inside.bodyClass, ageGyr: inside.ageGyr,
      massKg: inside.massKg, radiusM: inside.shape.meanRadiusM, spinPeriodS: inside.spinPeriodS,
      warmthK: inside.surfaceWarmthK, heat: inside.heat, windLossKgS: loss.totalLossKgS, plates,
      core: inside.zones.map(({ name, matter, phase, innerRadiusM, outerRadiusM }) => ({ name, matter, phase, innerRadiusM, outerRadiusM })),
      field: {
        regime: field.regime, surfaceDipoleT: field.surfaceEquatorialDipoleT, shell: inside.dynamo.shellKind,
        convectivePowerW: inside.dynamo.convectivePowerW, rossbyNumber: inside.dynamo.rossbyNumber,
      },
      ...cutGeometry(field, geometry),
    });
  }
  return succeeded({ systemSeed: system.spec.seed, moment: String(moment), worlds });
}
