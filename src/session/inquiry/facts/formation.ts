import type { GalaxyLawRecord } from '../../../makers/cosmos/galaxy/laws/types';
import { galaxyNumbers, galaxyTags } from '../../../search/catalogue/galaxy';
import { spacing, TIDE } from '../../../universe/address/field';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { PlaceParts } from '../../../universe/address/place-key';
import { mpcOf } from '../../../universe/catalogue';
import type { SystemAtMoment } from '../../../universe/births/types';
import { starsUnder, type StarSystem } from '../../../universe/systems/record';
import { starKind } from '../../../names/place/where';
import { askOf, missingStep, reading, step, type Before } from './step';

export async function galaxySteps(take: Take, asked: PlaceAsked): Promise<readonly Before[]> {
  const [galaxy, ages, web] = await Promise.all([askOf(take, 'galaxy', asked), askOf(take, 'ages', asked), askOf(take, 'web', asked)]);
  const born = ages.ok ? ages.value.changes.find(event => event.what === 'born') : undefined;
  const own = galaxy.ok ? galaxyStep(asked, galaxy.value.record, born ? [`Formed at ${born.moment}. ${born.why}`] : [])
    : missingStep(asked, 'galaxy', galaxy.error);
  if (!web.ok) return [own, missingStep(asked, 'web', web.error)];
  if (!ages.ok) return [own, missingStep(asked, 'web', ages.error)];
  const position = ages.value.galaxy?.record?.place;
  if (!position) return [own, missingStep(asked, 'web', { kind: 'part-not-in-yet', what: 'Position of this galaxy in the web' })];
  const scaleMpc = spacing(TIDE), density = web.value.overdensity(mpcOf(position), scaleMpc);
  return [own, density.ok ? step(asked, 'web', 'Matter around the galaxy', [
    reading('Matter overdensity', density.value, 'ratio'), reading('Sample size', scaleMpc, 'Mpc'),
  ]) : missingStep(asked, 'web', density.error)];
}

export function birthSteps(asked: PlaceAsked, parts: PlaceParts, births: Answer<SystemAtMoment>, system?: StarSystem): readonly Before[] {
  if (!births.ok) return ['disc', 'star', 'cloud'].map(stage => missingStep(asked, stage, births.error));
  if (births.value.stage === 'drifter') {
    const drifter = births.value.company.drifter;
    const origin = drifter ? step(asked, 'drifter', drifter.origin)
      : missingStep(asked, 'drifter', { kind: 'part-not-in-yet', what: 'Origin of this drifter' });
    return [origin, missingStep(asked, 'cloud', { kind: 'part-not-in-yet', what: 'Birth cloud of this drifter' })];
  }
  const { birthMoment, embryos, events, cloud, discs } = births.value;
  const embryo = embryos.find(world => world.bodyId === parts.body);
  const known = system ?? births.value.system;
  const bodies = known.bodies;
  const body = bodies.find(member => member.id === parts.body);
  const planet = body?.kind === 'moon' ? bodies.find(member => member.id === body.about) : body;
  const host = embryo?.hostId ?? planet?.about;
  const suns = bodies.filter(member => member.kind === 'star');
  const stars = body?.kind === 'star' ? [body] : host ? starsUnder(known, host) : suns;
  const disc = discs.find(disc => disc.hostId === host || stars.some(star => star.id === disc.hostId));
  const when = (kind: string, id: string) => events.find(event => event.kind === kind && event.targetId === id)?.peakMoment;
  const formation: Before[] = [];
  if (body && body.kind !== 'star') formation.push(disc ? step({ ...asked, moment: when('disc-birth', disc.hostId) ?? asked.moment }, 'disc', `Disc around ${disc.hostId}`, [
    reading('Disc lifetime', disc.lifetimeMyr, 'Myr'), ...embryo ? [reading('Orbit at formation', embryo.formedAu, 'AU')] : [],
  ]) : missingStep(asked, 'disc', { kind: 'part-not-in-yet', what: 'Parent disc of this world' }));
  formation.push(stars.length ? step(asked, 'star', stars.map(star => `${star.name} (${starKind(star)})`).join(', '),
    stars.map(star => reading(`${star.id} mass`, star.mass, 'kg'))) : missingStep(asked, 'star', { kind: 'nothing-there', address: asked.address, what: 'host star at this date' }));
  formation.push(step({ ...asked, moment: birthMoment }, 'cloud', 'Collapsing cloud', [
    reading('Core mass', cloud.coreMassKg, 'kg'), reading('Dust mass', cloud.dustMassKg, 'kg'), reading('Free fall', cloud.freeFallMyr, 'Myr'),
  ], events.filter(event => event.kind === 'core-collapse').map(event => event.summary)));
  return formation;
}

function galaxyStep(asked: PlaceAsked, { causes, shape, censusKind }: GalaxyLawRecord, reasons: string[]): Before {
  const kind = censusKind ?? shape.kind.replaceAll('-', ' ');
  const fields = { halo: causes.haloMassMsun, stars: causes.stellarMassMsun, age: causes.meanStellarAgeGyr,
    sfr: causes.sfrMsunPerYr, hi: causes.hiMassMsun, h2: causes.h2MassMsun, arms: shape.armCount,
    pitch: shape.pitchDeg, bar: shape.barStrength, barLength: shape.barLengthKpc, bulge: causes.bulgeShare };
  return { ...step(asked, 'galaxy', kind, [...galaxyNumbers(fields), reading('Cosmic age at observation', causes.cosmicTimeGyr, 'Gyr')], reasons),
    tags: galaxyTags(fields, kind) };
}
