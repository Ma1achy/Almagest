import { failed, succeeded, type Result } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { PATCH_M } from '../../makers/life/biospheres';
import { carbonFuelEnergyJ, fuelCause, matureFuelKgC } from '../../makers/life/biospheres/habitat/fuel-survey';
import { dirAsked } from '../../search/place-asked';
import type { Spot } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { EXTINCTION, lifeEdits } from './edits';

export async function lifeAtAddress(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [action, ...rest] = ask.args, named = action === 'why' || action === 'gone' || action === 'remove';
  const raw = ask.flags.address ?? ask.address ?? '', parsed = placeParts(raw);
  if (!parsed.ok || !parsed.value.star || !parsed.value.body) {
    return failed({ kind: 'usage', say: 'Give a body address with --address' });
  }
  const { galaxy, star, body } = parsed.value, address = placeKey({ galaxy, star, body });
  const on = { address, moment: ask.moment };
  const found = await atPlace(ask.take, 'life', on);
  if (!found.ok) return found;
  const life = found.value;
  if (action === 'evolution') {
    const { evolution } = life;
    if (!evolution) return failed({ kind: 'part-not-in-yet', what: 'dated stages of life' });
    return succeeded({ address, moment: String(ask.moment), ...evolution, complexLifeSince: evolution.complexLifeSince?.toString() ?? null });
  }
  if (action === 'reserves') {
    const fuels = await life.fuelSurvey?.();
    if (!fuels) return failed({ kind: 'part-not-in-yet', what: 'dated fuel reserves' });
    if (!fuels.ok) return fuels;
    return succeeded({
      ...fuels.value,
      ...life.evolution && { evolution: { ...life.evolution, complexLifeSince: life.evolution.complexLifeSince?.toString() ?? null } },
    });
  }
  const dir = dirAsked(named ? rest.slice(1) : rest);
  if (!dir.ok) return dir;
  const spot: Spot = { direction: [...dir.value], cellM: Number(ask.flags.cell ?? PATCH_M) };
  const missing = failed({ kind: 'part-not-in-yet', what: 'inspection of the life web' });
  switch (action) {
    case 'web': return life.web(spot);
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
