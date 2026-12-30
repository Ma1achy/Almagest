import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import type { AgeState } from '../../../universe/ages/face';
import { SUN_K, SUN_M, type Body } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import { starRecordFromAge } from './picture/records';
import { stellarSurface } from './surface-reading';
import { stellarVariability } from './variability';

type VerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

interface DatedStar {
  readonly address: string;
  readonly galaxy: string;
  readonly dated: AgeState;
  readonly body: Body;
}

const usage = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });

async function datedStarAt(take: Take, address: string | null, moment: Moment): Promise<Result<DatedStar, VerbFault>> {
  if (!address) return usage('Give a star address or use go star');
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.star) return failed({ kind: 'nothing-there', address, what: 'a catalogue star' } as const);
  const ages = await take('ages');
  if (!ages.ok) return ages;
  const dated = await ages.value.of({ address, moment });
  if (!dated.ok) return dated;
  const body = dated.value.body;
  if (!body || body.kind !== 'star') return failed({ kind: 'nothing-there', address, what: 'a star at this date' } as const);
  return succeeded({ address, galaxy: parts.value.galaxy, dated: dated.value, body });
}

export async function inspectStellarVariable(take: Take, address: string | null, moment: Moment): Promise<Result<unknown, VerbFault>> {
  const found = await datedStarAt(take, address, moment);
  if (!found.ok) return found;
  const { body } = found.value;
  const radiusM = body.radius;
  const temperatureK = body.temperature;
  const luminositySolar = (radiusM / SUN_M) ** 2 * (temperatureK / SUN_K) ** 4;
  const state = stellarVariability(body, (body.seed ?? 1) >>> 0, moment);
  return succeeded({
    address: found.value.address,
    moment,
    meanRadiusM: radiusM,
    meanTemperatureK: temperatureK,
    radiusM: radiusM * state.radiusScale,
    temperatureK: temperatureK * state.temperatureScale,
    luminositySolar: luminositySolar * state.luminosityScale,
    ...state,
    why: state.variable
      ? `${state.classes.join(', ')}: ${state.causes.join('; ')}${state.periodDays !== null ? ` (period ${state.periodDays.toPrecision(3)} d, amplitude ${state.amplitudeMag.toPrecision(2)} mag)` : ''}`
      : 'Steady photosphere outside the pulsation instability strips and slow enough to show minimal rotational spot modulation',
  });
}

export async function inspectStellarLook(take: Take, address: string | null, moment: Moment): Promise<Result<unknown, VerbFault>> {
  const found = await datedStarAt(take, address, moment);
  if (!found.ok) return found;
  const { galaxy, dated } = found.value;
  const lifeFace = await take('star-life');
  const starLife = lifeFace.ok ? await lifeFace.value.of({ address: found.value.address, moment }) : undefined;
  const record = starRecordFromAge(dated, found.value.address, galaxy, [0, 0, 0], moment, {
    ...(starLife?.ok && { starLife: starLife.value }),
  });
  if (!record) return failed({ kind: 'nothing-there', address: found.value.address, what: 'a star at this date' });
  const surface = await stellarSurface(take, { address: found.value.address, moment });
  const activeTraits = Object.keys(record.traits);
  return succeeded({
    address: found.value.address,
    moment,
    stage: dated.stage,
    radiusM: record.radiusM,
    temperatureK: record.temperatureK,
    reachRadii: record.reachRadii,
    activeTraits,
    variability: record.variability,
    starLifeActive: !!record.traits.starLife,
    activity: surface.ok ? surface.value.activity : surface.error.kind,
    why: `Drawn through the shared light picture with ${activeTraits.join(', ') || 'analytic photosphere'} up to ${record.reachRadii.toPrecision(3)} stellar radii`,
  });
}
