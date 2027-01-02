import { commonIn, KINDS, LAWS, LAW_KEYS, onStep, type Common, type Kind, type LawKey } from '../../universe/common';
import { sayFault, type FaceName } from '../../universe/address/faces';
import { plugs, type ToolPlug } from './cards';
import type { Cause, Plug } from './contract';

export interface ListedCause extends Cause { readonly id: string; readonly system?: string }

const isKind = (id: string): id is Kind => KINDS.some(k => k === id);
const isLaw = (id: string): id is LawKey => LAW_KEYS.some(k => k === id);
const kinds: Record<Kind, string> = { imagined: 'Imagined life', peoples: 'Peoples' };

export const causesIn = (list: readonly Plug[]): readonly ListedCause[] => [
  ...KINDS.map(id => ({ id, name: kinds[id], unit: 'share', usual: 0, least: 0, most: 1, step: .01 })),
  ...LAW_KEYS.map(id => ({ id, ...LAWS[id] })),
  ...list.flatMap(plug => Object.entries(plug.causes ?? {}).map(([key, cause]) => ({ ...cause, id: plug.id + '.' + key, system: plug.id }))),
];

export function valueOf(plug: Plug, cause: string, how: Common): number {
  if (isKind(cause)) return how[cause];
  if (isLaw(cause)) return how[cause] ?? LAWS[cause].usual;
  const own = plug.causes?.[cause];
  return own ? onStep(own, how.systems?.[plug.id + '.' + cause]) : 0;
}
export const isOn = (plug: Plug, how: Common) => !plug.onlyWith || valueOf(plug, plug.onlyWith, how) > 0;

const givings = (plug: Plug): Readonly<Record<string, { from?: readonly FaceName[] }>> => plug.gives ?? {};
export const giverOf = (list: readonly Plug[], face: FaceName) => list.find(plug => plug.gives?.[face]);
export function circleFrom(list: readonly Plug[], face: FaceName): readonly FaceName[] | undefined {
  const clear = new Set<FaceName>(), path: FaceName[] = [];
  function visit(next: FaceName): readonly FaceName[] | undefined {
    if (path.includes(next)) return [...path, next];
    if (clear.has(next)) return;
    path.push(next);
    for (const child of giverOf(list, next)?.gives?.[next]?.from ?? []) {
      const circle = visit(child);
      if (circle) return circle;
    }
    path.pop();
    clear.add(next);
  }
  return visit(face);
}
export { sayFault };

const names = (record: object | undefined) => Object.keys(record ?? {});
function twice(what: string, all: readonly string[]) {
  return [...new Set(all.filter((name, i) => all.indexOf(name) !== i))].map(name => `Two systems have the ${what} ${name}`);
}
export function plugFaults(list: readonly Plug[]): string[] {
  const each = list.flatMap(plug => {
    const { id, ticket, laws, causes, onlyWith, reads = [] } = plug, says: string[] = [];
    if (!/^[a-z][a-z-]*$/.test(id)) says.push('its id is not small letters and hyphens');
    if (!ticket) says.push('it has no ticket');
    if (onlyWith && !isKind(onlyWith) && !causes?.[onlyWith]) says.push(`it hangs on ${onlyWith}, which is no setting`);
    if (onlyWith && causes?.[onlyWith]?.usual) says.push(`${onlyWith} is not 0 at first`);
    for (const [key, { usual, least, most, step }] of [...Object.entries(laws ?? {}), ...Object.entries(causes ?? {})])
      if (!(least < most && step > 0 && usual >= least && usual <= most)) says.push(`the range of ${key} does not hold its usual value`);
    for (const view of plug.views ?? []) if (view.id.startsWith(id + '/')) says.push(`its view ${view.id} begins with its own id, which is put before it anyway`);
    for (const giving of Object.values(givings(plug)))
      for (const face of giving.from ?? []) if (!reads.includes(face)) says.push(`it gives from ${String(face)} and does not say that it reads it`);
    return says.map(say => `${id}: ${say}`);
  });
  const circles = list.flatMap(plug => names(plug.gives) as FaceName[]).flatMap(face => {
    const path = circleFrom(list, face);
    return path ? [sayFault({ kind: 'circle', path })] : [];
  });
  return [...each, ...circles, ...twice('id', list.map(p => p.id)), ...twice('law', list.flatMap(p => names(p.laws))), ...twice('face', list.flatMap(p => names(p.gives))),
    ...twice('view', list.flatMap(p => (p.views ?? []).filter(v => v.order !== undefined).map(v => v.id))),
    ...twice('verb', list.flatMap(p => (p.verbs ?? []).map(v => v.name)))];
}

export const viewsIn = (list: readonly Plug[]) => list.flatMap(plug => (plug.views ?? []).filter(v => v.order === undefined).map(view => ({
  ...view, id: plug.id + '/' + view.id, scale: Array.isArray(view.scale) ? view.scale.join(', ') : (view.scale ?? ''), system: plug,
})));
export const viewsOn = (settings: Parameters<typeof commonIn>[0]) => viewsIn(plugs.filter(plug => isOn(plug, commonIn(settings))));
export function viewNamed(name: string, list: readonly Plug[] = plugs) {
  const low = name.toLowerCase();
  return viewsIn(list).find(v => v.id === low || v.label.toLowerCase() === low || v.aliases?.includes(low));
}
export function verbNamed(name: string, list: readonly Plug[] = plugs) {
  for (const plug of list) for (const card of plug.verbs ?? []) if (card.name === name) return { plug, card };
}

export function listPlugs(how: Common, list: readonly ToolPlug[] = plugs) {
  return list.map(plug => ({
    id: plug.id, name: plug.name, ticket: plug.ticket, on: isOn(plug, how), ...plug.onlyWith && { onlyWith: plug.onlyWith },
    has: (['world', 'jobs', 'fields', 'views', 'verbs', 'gives', 'doctor'] as const).filter(part => plug[part]),
    causes: causesIn([plug]).filter(c => c.system).map(c => ({ ...c, value: valueOf(plug, c.id.slice(plug.id.length + 1), how) })),
    reads: (plug.reads ?? []).map(face => ({ face, from: giverOf(list, face)?.id ?? 'not in yet' })),
    changes: typeof plug.changes === 'function' ? 'asked when changed' : Object.entries(plug.changes ?? {}).map(([key, change]) => ({ key, ...change })),
  }));
}
