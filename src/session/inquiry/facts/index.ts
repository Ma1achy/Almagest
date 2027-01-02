import { failed, succeeded, type Result } from '../../../core/result';
import { Namer } from '../../../names/name';
import { numberOf } from '../../../names/number';
import { nameAt, renamed } from '../../../names/own';
import { starKind, worldKind } from '../../../names/place/where';
import { bodyTags } from '../../../search/catalogue/tags';
import type { AnswerFault, Face, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts, WHOLE_UNIVERSE, type PlaceParts } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import { isMilkyWay } from '../../../universe/address/home';
import { MILKY_WAY } from '../../../universe/systems/laid';
import type { Body } from '../../../universe/systems/record';
import { checkedCosmicGyr, cosmicGyrAt } from '../../../universe/time/now';
import { timeLimitWords } from '../../../universe/time/limit-words';
import { askOf, missingStep, reading, step, type Before } from './step';
import { birthSteps, galaxySteps } from './formation';
import type { FactPreview, FactStep, Facts, MissingFact } from '../gives';
import { siteFacts } from './site';
import { orbitFacts } from './orbit';
import { worldCauses } from './ground';

export function factsFace(take: Take, universe: UniverseAsked): Face<Facts> {
  const namer = new Namer(null, universe.seed);
  return { of: asked => factsAt(take, universe, namer, asked) };
}

async function factsAt(take: Take, universe: UniverseAsked, namer: Namer, asked: PlaceAsked): Promise<Result<Facts, AnswerFault>> {
  if (asked.address === WHOLE_UNIVERSE) {
    const age = checkedCosmicGyr(cosmicGyrAt(asked.moment, universe.how), 'light');
    if (!age.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(age.error) });
    const root = step(asked, 'universe', 'Universe', [reading('Seed', universe.seed, 'seed'), reading('Cosmic age', age.value, 'Gyr')]);
    return succeeded(answer(asked, root, [root], null, [root.value], []));
  }
  const place = placeParts(asked.address);
  if (!place.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'place' });
  const parts = place.value, galaxyAt = catalogueAddress(parts.galaxy), galaxy = galaxyAt.ok ? galaxyAt.value : { scene: parts.galaxy, seed: universe.seed };
  const galaxyAsked = { ...asked, address: parts.galaxy };
  const galaxyFacts = galaxySteps(take, galaxyAsked);
  const systemAsked = { ...asked, address: placeKey({ galaxy: parts.galaxy, star: parts.star }) };
  const bodyAsked = { ...asked, address: placeKey({ galaxy: parts.galaxy, star: parts.star, body: parts.body }) };
  const number = parts.ground || parts.thing ? null : numberOf({ galaxy, star: parts.star && { in: parts.star }, body: parts.body });
  const galaxyName = isMilkyWay(universe, parts.galaxy) ? MILKY_WAY : numberOf({ galaxy }) ?? parts.galaxy;
  const [outer, changes, system] = await Promise.all([
    galaxyFacts, editsAt(take, asked, parts), parts.star ? askOf(take, 'births', systemAsked) : undefined,
  ]);
  if (changes.removed) return failed({ kind: 'nothing-there', address: asked.address, what: 'Removed in this universe' });
  if (!parts.star) {
    const own = outer[0]!;
    if (own.fault) return failed(own.fault);
    return succeeded(answer(asked, own, [...changes.steps, ...outer], number, [changes.name ?? galaxyName], []));
  }
  const systemRecord = system?.ok ? system.value.system : undefined;
  const birthBody = systemRecord?.bodies.find(body => parts.body ? body.id === parts.body : body.kind === 'star');
  const planet = parts.body && (!systemRecord || birthBody?.kind === 'planet' || birthBody?.kind === 'moon')
    ? await askOf(take, 'planet', bodyAsked) : undefined;
  if (planet && !planet.ok) return planet;
  if (!planet?.ok && system && !system.ok) return system;
  const body = planet?.value.body ?? birthBody;
  if (!body) return failed({ kind: 'nothing-there', address: asked.address, what: 'body at this date' });
  const knownSystem = planet?.value.system ?? systemRecord!;
  const systemName = namer.systemWord(galaxy, { seed: knownSystem.spec.seed }, knownSystem);
  const namingSystem = system?.ok ? system.value.matureSystem ?? knownSystem : knownSystem;
  const names = galaxyAt.ok ? namer.bodyNames(galaxy, { seed: knownSystem.spec.seed }, namingSystem) : undefined;
  const bodyName = names?.get(body.id) ?? (body.name || body.id);
  const kind = kindOf(body);
  const bodyStep = step(bodyAsked, body.kind, kind, [
    reading('Mass', body.mass, 'kg'), reading('Radius', body.radius, 'm'),
    body.kind === 'star' ? reading('Effective temperature', body.temperature, 'K') : reading('Mean warmth', planet?.value.meanK ?? body.warmth, 'K'),
    ...planet?.ok ? [reading('Surface gravity', planet.value.gravityMS2, 'm/s²'), reading('Pressure', planet.value.airPa, 'Pa')] : [],
  ]);
  const orbit = await orbitFacts(take, asked, parts, universe.how.peoples);
  if (!orbit.ok) return orbit;
  const local = orbit.value.own
    ? succeeded({ steps: [orbit.value.own], nearby: [], unavailable: [], forward: undefined })
    : await siteFacts(take, asked, parts, body.radius, seed => namer.starWord(galaxy, { seed }));
  if (!local.ok) return local;
  const formation = birthSteps(systemAsked, parts, system!, knownSystem);
  const lineage = body.kind === 'star' && formation[0]?.stage === 'star' ? formation.slice(1) : formation;
  const own = local.value.steps[0] ?? bodyStep;
  const name = own === bodyStep ? [changes.name ?? bodyName, ...(parts.body && body.kind !== 'star' ? [systemName] : []), galaxyName]
    : [changes.name ?? own.value, bodyName, systemName, galaxyName];
  const nearby = [...local.value.nearby, ...orbit.value.nearby].map(entry => preview(entry, [entry.value, bodyName, systemName, galaxyName]));
  const bodies = parts.body ? [] : knownSystem.bodies.map(member => {
    const at = placeKey({ ...parts, body: member.id });
    const item = preview(step({ ...asked, address: at }, member.kind, kindOf(member), [reading('Mass', member.mass, 'kg'), reading('Radius', member.radius, 'm')]),
      [names?.get(member.id) ?? (member.name || member.id), systemName, galaxyName]);
    return { ...item, tags: [...new Set([...item.tags, ...bodyTags(member, knownSystem, universe.how, orbit.value.stations)])] };
  });
  const previews = await previewsAt(take, asked, [...nearby, ...bodies]);
  const forward = local.value.forward;
  const chain = forward ? [...worldCauses(systemAsked, bodyAsked, knownSystem, body, formation.find(entry => entry.stage === 'star')), ...forward]
    : [...changes.steps, ...local.value.steps, bodyStep, ...lineage, ...outer];
  const sheet = answer(asked, own, chain, number, name, previews.items,
    [...local.value.unavailable ?? [], ...orbit.value.faults, ...previews.faults], !!forward);
  return succeeded(own === bodyStep ? { ...sheet, tags: [...new Set([...sheet.tags, ...bodyTags(body, knownSystem, universe.how, orbit.value.stations)])] } : sheet);
}

async function previewsAt(take: Take, asked: PlaceAsked, previews: readonly FactPreview[]) {
  const changed = previews.length ? await take('changes') : undefined;
  if (!changed?.ok) return { items: previews, faults: [] };
  const faults: MissingFact[] = [];
  const reads = await Promise.all(previews.map(preview => changed.value.of({ ...asked, address: preview.address })));
  const items = previews.flatMap((preview, index) => {
    const read = reads[index]!;
    if (!read.ok) {
      faults.push({ address: preview.address, stage: 'change', fault: read.error });
      return [];
    }
    if (read.value.records.some(record => record.op === 'remove' && BigInt(record.since) <= asked.moment)) return [];
    return [{ ...preview, name: renamed(preview.name, nameAt(read.value.records, asked.moment)) }];
  });
  return { items, faults };
}

const kindOf = (body: Body) => body.kind === 'star' ? starKind(body) : body.kind === 'comet' ? 'comet' : worldKind(body);

function preview(own: Before, [name, ...parents]: readonly string[]): FactPreview {
  return { address: own.address, name: { name: name!, full: [name, ...parents].join(', ') }, tags: [...new Set([own.stage, own.value, ...own.tags ?? []])], numbers: own.numbers };
}

function answer(asked: PlaceAsked, own: Before, chain: readonly Before[], number: string | null,
  names: readonly string[], nearby: readonly FactPreview[], unavailable: readonly MissingFact[] = [], forward = false): Facts {
  const steps: FactStep[] = chain.map((entry, index) => {
    const source = chain[index + (forward ? -1 : 1)];
    return { ...entry, from: source ? [source.stage] : [] };
  });
  return { ...preview(own, names), ...asked, number, nearby, ...unavailable.length && { unavailable }, why(what) {
    const start = what ? steps.findIndex(entry => entry.stage === what || entry.numbers.some(reading => reading.what.toLowerCase() === what)) : 0;
    return start >= 0 ? succeeded(steps.slice(start)) : failed({ kind: 'nothing-there', address: asked.address, what });
  } };
}

async function editsAt(take: Take, asked: PlaceAsked, parts: PlaceParts) {
  const chain = [parts.galaxy, placeKey({ galaxy: parts.galaxy, star: parts.star }),
    placeKey({ ...parts, ground: undefined, thing: undefined }), placeKey({ ...parts, thing: undefined }), asked.address];
  const changes = await take('changes');
  if (!changes.ok) return { steps: [missingStep(asked, 'change', changes.error)], removed: false };
  const answers = await Promise.all([...new Set(chain)].map(async address => ({ address, read: await changes.value.of({ ...asked, address }) })));
  const steps: Before[] = [], reasons: string[] = [];
  let name: string | undefined, lastChange: bigint | undefined, removed = false;
  for (const { address, read } of answers) {
    if (!read.ok) { steps.push(missingStep({ ...asked, address }, 'change', read.error)); continue; }
    if (address === asked.address) name = nameAt(read.value.records, asked.moment);
    for (const record of read.value.records) {
      const since = BigInt(record.since);
      if (since > asked.moment) continue;
      if (record.op === 'remove') removed = true;
      if (lastChange === undefined || lastChange < since) lastChange = since;
      reasons.push(`${address} ${record.op} ${record.field} ${record.value ?? ''} at ${record.since}`.trim());
    }
  }
  if (lastChange !== undefined) steps.unshift(step({ ...asked, moment: lastChange }, 'change', 'Edited in this universe', [], reasons));
  return { name, steps, removed };
}
