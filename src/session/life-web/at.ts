import { failed, succeeded, type Result } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import type { LifeEvolution } from '../../makers/life/biospheres/gives';
import { PATCH_M } from '../../makers/life/biospheres';
import { carbonFuelEnergyJ, fuelCause, matureFuelKgC } from '../../makers/life/biospheres/habitat/fuel-survey';
import { bodyAsked, dirAsked } from '../../search/place-asked';
import type { Spot } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { EXTINCTION, lifeEdits } from './edits';
import { TAKEN } from './crowds';

function evolutionReading({ toolUsers, complexLifeSince, ...stage }: LifeEvolution) {
  return {
    ...stage, complexLifeSince: complexLifeSince?.toString() ?? null,
    toolUsers: toolUsers.ok ? succeeded(toolUsers.value.map(origin => ({
      ...origin, since: String(origin.since),
      ...origin.evidence && { evidence: { ...origin.evidence, observed: String(origin.evidence.observed) } },
    }))) : toolUsers,
  };
}

function worldOf(ask: VerbAsk, named: string | undefined): string | undefined {
  if (ask.flags.address || named && ask.system?.bodies.some(body => body.id === named && body.kind !== 'star')) return named;
  const near = bodyAsked(ask);
  return near.ok ? near.value.body.id : named;
}

export async function lifeAtAddress(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [action, ...rest] = ask.args, named = action === 'why' || action === 'gone' || action === 'remove';
  const raw = ask.flags.address ?? ask.address ?? '', parsed = placeParts(raw), body = parsed.ok ? ask.flags.kind ?? worldOf(ask, parsed.value.body) : undefined;
  if (!parsed.ok || !parsed.value.star || !body) {
    return failed({ kind: 'usage', say: 'Give a body address with --address' });
  }
  const { galaxy, star } = parsed.value, address = placeKey({ galaxy, star, body });
  const on = { address, moment: ask.moment };
  if (action === 'crowds' || action === 'ones' || action === 'take') return crowdsAt(ask, address, action, rest);
  const found = await atPlace(ask.take, 'life', on);
  if (!found.ok) return found;
  const life = found.value;
  if (action === 'evolution') {
    const { evolution } = life;
    if (!evolution) return failed({ kind: 'part-not-in-yet', what: 'dated stages of life' });
    return succeeded({ address, moment: String(ask.moment), ...evolutionReading(evolution) });
  }
  if (action === 'reserves') {
    const fuels = await life.fuelSurvey?.();
    if (!fuels) return failed({ kind: 'part-not-in-yet', what: 'dated fuel reserves' });
    if (!fuels.ok) return fuels;
    return succeeded({
      ...fuels.value,
      ...life.evolution && { evolution: evolutionReading(life.evolution) },
    });
  }
  const dir = dirAsked(named ? rest.slice(1) : rest);
  if (!dir.ok) return dir;
  const spot: Spot = { direction: [...dir.value], cellM: Number(ask.flags.cell ?? PATCH_M) };
  const missing = failed({ kind: 'part-not-in-yet', what: 'inspection of the life web' });
  switch (action) {
    case 'web': {
      const web = life.web(spot);
      if (!web.ok) return web;
      const { stage, place, region, seaRegion, energyWm2, matter, species, meals } = web.value;
      return succeeded({ body, address, age: stage, landShare: place.landShare, region: (region ?? seaRegion)?.address, energyWm2, matter,
        kinds: species.map(({ record, trophicLevel, densityPerKm2 }) => ({ id: record.id, name: record.name, role: record.role, level: trophicLevel, perKm2: densityPerKm2 })), meals });
    }
    case 'kinds': {
      const web = life.web(spot);
      return web.ok ? succeeded(web.value.species.map(({ record }) => record)) : web;
    }
    case 'numbers': return life.inspect?.populations(spot) ?? missing;
    case 'fuels': {
      const fuel = await life.fuels(spot);
      if (!fuel.ok) return fuel;
      const areaM2 = spot.cellM * spot.cellM, buriedKgC = fuel.value.buriedKgCM2 * areaM2;
      const fossilFuelKgC = matureFuelKgC(fuel.value, areaM2);
      return succeeded({
        ...fuel.value, address, moment: String(ask.moment), spot, areaM2, fossilFuelKgC, buriedKgC,
        completeCarbonOxidationJ: carbonFuelEnergyJ(fossilFuelKgC),
        why: fuelCause(fossilFuelKgC, buriedKgC),
      });
    }
    case 'why': return life.inspect?.why(spot, rest[0]!) ?? missing;
    case 'gone': return life.inspect?.gone(spot, rest[0]!) ?? missing;
    case 'remove': {
      if (!ask.visit) return failed({ kind: 'part-not-in-yet', what: 'saving a removed species on this visit' });
      const changed = await atPlace(ask.take, 'changes', on);
      if (!changed.ok) return changed;
      const edits = lifeEdits(changed.value);
      if (!edits.ok) return edits;
      if (edits.value.length) return failed({ kind: 'usage', say: 'Undo the saved species removal on this body before making another' });
      const web = life.web(spot);
      if (!web.ok) return web;
      const id = rest[0]!;
      if (!web.value.species.some(species => species.record.id === id)) {
        return failed({ kind: 'nothing-there', address, what: `${id} in the life web at this spot` });
      }
      const saved = await ask.visit.change(address, EXTINCTION, id);
      return saved.ok ? succeeded({ address, speciesId: id, moment: String(ask.moment) }) : saved;
    }
    default: return failed({ kind: 'usage', say: 'Choose web, numbers, fuels, why, gone or remove at this address' });
  }
}

const MOST_ONES = 200;

async function crowdsAt(ask: VerbAsk, address: string, action: 'crowds' | 'ones' | 'take', rest: readonly string[]): Promise<Result<unknown, VerbFault>> {
  const on = { address, moment: ask.moment };
  if (action === 'take') {
    if (!ask.visit) return failed({ kind: 'part-not-in-yet', what: 'saving what was taken away on this visit' });
    const saved = await ask.visit.change(address, TAKEN, rest[0]!);
    return saved.ok ? succeeded({ address, taken: rest[0]!, moment: String(ask.moment) }) : saved;
  }
  const dir = dirAsked(rest);
  if (!dir.ok) return dir;
  const found = await atPlace(ask.take, 'crowds', on);
  if (!found.ok) return found;
  const crowds = found.value, spot: Spot = { direction: [...dir.value], cellM: Number(ask.flags.cell ?? PATCH_M) }, cell = crowds.cellAt(spot);
  if (action === 'ones') {
    const ones = crowds.ones(cell, 0, MOST_ONES);
    return ones.ok ? succeeded({ address, moment: String(ask.moment), cell, ...ones.value }) : ones;
  }
  const crowded = crowds.cell(cell), census = crowds.census(spot);
  if (!crowded.ok) return crowded;
  if (!census.ok) return census;
  return succeeded({
    address, moment: String(ask.moment), cell, areaM2: crowded.value.areaM2, why: census.value.why,
    forms: crowded.value.forms.map(({ entry, living }) => ({ id: entry.form.id, name: entry.form.name, group: entry.form.group, medium: entry.form.medium, motion: entry.form.motion, count: living, cover: entry.cover, heightM: entry.form.heightM, season: entry.leaf, why: entry.why })),
  });
}
