import { broken, failed, succeeded, type Result } from '../../../../core/result';
import type { Bases } from './bases';
import type { RecordFault } from '../faults';
import type { Family } from '../family';
import type { DesignRecord, Handles, NumberHandle, Recipe } from '../form';
import { nameOf } from '../names';
import { inRange, moveInto, settingOf } from '../places';

const ROUNDS = 6;

function lawful(family: Family, start: unknown, original: unknown): Result<{ body: unknown; mended: string[] }, RecordFault> {
  const mended: string[] = [];
  let body = start, last = { law: '', why: '' };
  for (let round = 0; round < ROUNDS; round++) {
    let quiet = true;
    for (const law of family.laws) {
      const said = law.judge(body, original);
      if (said.holds) continue;
      if (said.mended === undefined) return failed({ kind: 'breaks-law', law: law.name, why: said.why });
      body = said.mended; quiet = false; last = { law: law.name, why: said.why };
      if (!mended.includes(said.why)) mended.push(said.why);
    }
    if (quiet) return succeeded({ body, mended });
  }
  return failed({ kind: 'breaks-law', ...last });
}

function widened(own: Handles, partner: Handles): Handles {
  const numbers: Record<string, NumberHandle> = {};
  for (const [key, a] of Object.entries(own.numbers)) {
    const b = partner.numbers[key];
    numbers[key] = b?.scale === a.scale ? { ...a, range: [Math.min(a.range[0], b.range[0]), Math.max(a.range[1], b.range[1])] } : a;
  }
  const choices = Object.fromEntries(Object.entries(own.choices).map(([key, c]) => [key, { ...c, options: [...new Set([...c.options, ...partner.choices[key]?.options ?? []])] }]));
  return { ...own, numbers, choices };
}

function refusedSetting(recipe: Recipe, handles: Handles): RecordFault | undefined {
  for (const [key, value] of Object.entries(recipe.numbers)) {
    const handle = handles.numbers[key];
    if (!handle) return { kind: 'no-handle', key };
    if (!inRange(handle, value)) return { kind: 'out-of-range', key, value, range: handle.range };
  }
  for (const [key, value] of Object.entries(recipe.choices)) {
    const choice = handles.choices[key];
    if (!choice) return { kind: 'no-handle', key };
    if (!choice.options.includes(value)) return { kind: 'no-such-choice', key, value };
  }
  return undefined;
}

const nothingMoved = (r: Recipe): boolean => !r.blended && !r.lent.length && !Object.keys(r.numbers).length && !Object.keys(r.choices).length;

export function grown(recipe: Recipe, bases: Bases): Result<DesignRecord, RecordFault> {
  const found = bases.original(recipe.base);
  if (!found.ok || nothingMoved(recipe)) return found;
  const base = found.value, family = bases.familyOf(base);
  let body = structuredClone(base.body), goesWith = base.goesWith, imagined = base.imagined;
  for (const { slot, from, fromSlot } of recipe.lent) {
    const donor = bases.original(from);
    if (!donor.ok) return donor;
    if (donor.value.family !== base.family) return failed({ kind: 'unlike-kinds', first: base.id, second: from });
    const fits = base.parts[slot]?.fits;
    if (fits === undefined || fits !== donor.value.parts[fromSlot]?.fits) return failed({ kind: 'does-not-fit', slot, from, fromSlot });
    body = family.lent(body, slot, structuredClone(donor.value.body), fromSlot);
    imagined ??= donor.value.imagined;
  }
  let handles = family.handles(body);
  if (recipe.blended) {
    const partner = bases.original(recipe.blended.with);
    if (!partner.ok) return partner;
    if (partner.value.family !== base.family) return failed({ kind: 'unlike-kinds', first: base.id, second: partner.value.id });
    handles = widened(widened(handles, base), partner.value);
    goesWith = [...new Set([...goesWith, ...partner.value.goesWith])];
    imagined ??= partner.value.imagined;
  }
  const refused = refusedSetting(recipe, handles);
  if (refused) return failed(refused);
  moveInto(body, handles, recipe.numbers, recipe.choices);

  const held = lawful(family, body, base.body);
  if (!held.ok) return held;
  for (const [key, handle] of Object.entries(handles.numbers)) {
    const value = settingOf(held.value.body, handle);
    if (!inRange(handle, value) && handle.scale !== 'light') return failed({ kind: 'out-of-range', key, value, range: handle.range });
  }
  const { id, name } = nameOf(base.kind, recipe);
  const { author: _, imagined: __, ...of } = base;
  return succeeded({ ...of, ...handles, id, name, author: 'grown', body: family.named(held.value.body, id, name), goesWith, ...imagined && { imagined }, recipe, mended: held.value.mended });
}

export const buildOf = (record: DesignRecord, bases: Bases): unknown => bases.familyOf(record).build(record.body);
export const originOf = (record: DesignRecord, bases: Bases): DesignRecord => {
  const found = bases.original(record.recipe.base);
  return found.ok ? found.value : broken(`${record.id} grew from ${record.recipe.base}, which is gone`);
};
