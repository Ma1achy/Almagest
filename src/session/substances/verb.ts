import { failed, succeeded, type Result } from '../../core/result';
import type { StuffElement } from '../../core/physics/matter/substances/tables/elements';
import { allStuffs, stuffById, stuffNumbers, type StuffFault } from '../../core/physics/matter/substances/face';
import type { PhysicalNumber, Stuff, StuffKind } from '../../core/physics/matter/substances/tables/numbers';

export type StuffAskFault = StuffFault | { readonly kind: 'no-such-question'; readonly action: string };

const told = (entry: PhysicalNumber) => entry.known ? { value: entry.value, unit: entry.unit, range: entry.range,
  measured: entry.measured, source: entry.source } : { unknown: entry.why, unit: entry.unit };

function shown(stuff: Stuff) {
  const { id, row, kind, formula, elements, optics } = stuff;
  return { id, row, kind, formula, massShares: Object.fromEntries((Object.entries(elements) as [StuffElement, number][]).filter(([, share]) => share > 0)),
    numbers: Object.fromEntries(stuffNumbers(stuff).map(({ name, entry }) => [name, told(entry)])),
    light: { wavelengthUm: optics.wavelengthUm, lossPerM: optics.lossPerM, scatterPerM: optics.scatterPerM?.value, sent: optics.metal ? undefined : optics.sent, metal: optics.metal, source: optics.source, measured: optics.measured } };
}

function listed(text: string) {
  const all = allStuffs();
  if (text) return { named: all.filter(s => s.kind === text || s.id.includes(text)).map(s => s.id) };
  const kinds = new Map<StuffKind, number>();
  for (const { kind } of all) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  return { stuffs: all.length, kinds: Object.fromEntries(kinds) };
}

export function stuffAsked([action = 'list', ...name]: readonly string[]): Result<ReturnType<typeof listed> | ReturnType<typeof shown>, StuffAskFault> {
  if (action === 'list') return succeeded(listed(name.join(' ')));
  if (action !== 'show') return failed({ kind: 'no-such-question', action });
  const found = stuffById(name.join(' '));
  return found.ok ? succeeded(shown(found.value)) : found;
}
