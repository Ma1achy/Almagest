import { failed, succeeded, type Result } from '../../core/result';
import { cutGeometry } from '../../engine/render/deep-field/geometry';
import { EDGE_ROW, PLATE_ROW, VENT_ROW } from '../../makers/land/planet-sites/living/crust';
import { placeParts } from '../../universe/address/place-key';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { addressAsked } from './subject';

export async function answerCut({ args, take, moment, flags, address }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const ids = args.slice(1);
  if (ids.length !== 3 || new Set(ids.map(id => id.toUpperCase())).size !== 3) {
    return failed({ kind: 'usage', say: 'Choose three different worlds by body ID' });
  }
  const at = placeParts(address ?? '');
  if (!at.ok || !at.value.star) return failed({ kind: 'usage', say: 'Visit a star before asking for its worlds' });
  const [births, crusts, magnetism] = await Promise.all([take('births'), take('crust'), take('magnetism')]);
  if (!births.ok) return births;
  if (!crusts.ok) return crusts;
  if (!magnetism.ok) return magnetism;
  const geometry = Object.hasOwn(flags, 'geometry');
  const worlds = [];
  for (const id of ids) {
    const bodyAddress = await addressAsked({ take, address, moment }, id, 'body');
    if (!bodyAddress.ok) return bodyAddress;
    if (!bodyAddress.value) return failed({ kind: 'usage', say: `No planet or moon ${id} in this system` });
    const asked = { address: bodyAddress.value, moment };
    const [birth, env, crust] = await Promise.all([births.value.of(asked), magnetism.value.of(asked), crusts.value.of(asked)]);
    if (!birth.ok) return birth;
    if (!env.ok) return env;
    if (env.value.kind !== 'world') return failed({ kind: 'usage', say: `No planet or moon ${id} in this system` });
    const { inside, field, loss } = env.value;
    const name = birth.value.system.bodies.find(body => body.id === inside.id)?.name;
    const grid = crust.ok ? crust.value.grid : undefined;
    const plates = grid
      ? {
        count: grid.plates.length / PLATE_ROW,
        boundaries: grid.edges.length / EDGE_ROW,
        volcanicSites: grid.vents.length / VENT_ROW,
        ...geometry && { boundaryRows: [...grid.edges] },
      }
      : crust.ok ? { kind: 'part-not-in-yet', what: 'a plate grid for this surface' } : crust.error;
    worlds.push({
      id: inside.id, name, kind: inside.bodyClass, ageGyr: inside.ageGyr,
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
  return succeeded({ address, moment: String(moment), worlds });
}
