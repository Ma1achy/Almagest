import type { PopulationCount } from '../units';

export interface Need<F> { readonly holds: (facts: F) => boolean; readonly why: (facts: F) => string }
export interface Way<F, A extends string, P> {
  readonly via: string | null;
  readonly after?: readonly A[];
  readonly needs?: readonly Need<F>[];
  readonly pace?: P;
}
export interface Ability<F, A extends string, P> {
  readonly id: A;
  readonly hands: PopulationCount;
  readonly opens: string;
  readonly choosable?: boolean;
  readonly ways: readonly Way<F, A, P>[];
}
export type Standing<A extends string, P> =
  | { readonly reached: true; readonly id: A; readonly via: string | null; readonly after: readonly A[]; readonly pace?: P }
  | { readonly reached: false; readonly id: A; readonly why: string };
export type Web<A extends string, P> = Readonly<Record<A, Standing<A, P>>>;

export function solveWeb<F, A extends string, P>(abilities: readonly Ability<F, A, P>[], facts: F, choosesNotTo: boolean): Web<A, P> {
  const found = new Map<A, Standing<A, P>>();
  const CHOSEN = 'they know how and choose not to';
  for (let grew = true; grew;) {
    grew = false;
    for (const ability of abilities) {
      if (found.has(ability.id) || choosesNotTo && ability.choosable) continue;
      const way = ability.ways.find(w => (w.after ?? []).every(a => found.get(a)?.reached) && (w.needs ?? []).every(n => n.holds(facts)));
      if (!way) continue;
      found.set(ability.id, { reached: true, id: ability.id, via: way.via, after: way.after ?? [], pace: way.pace });
      grew = true;
    }
  }
  const byId = new Map(abilities.map(a => [a.id, a]));
  const reason = (ability: Ability<F, A, P>): string => {
    let best = -1, said = `no way to ${ability.opens} is known`;
    for (const way of ability.ways) {
      const after = way.after ?? [], needs = way.needs ?? [];
      const missing = after.find(a => !found.get(a)?.reached), unmet = needs.find(n => !n.holds(facts));
      const passed = after.filter(a => found.get(a)?.reached).length + (unmet ? needs.indexOf(unmet) : needs.length);
      if (passed <= best) continue;
      best = passed;
      said = missing ? `no ${missing}${byId.get(missing)?.choosable && choosesNotTo ? `: ${CHOSEN}` : ''}` : unmet ? unmet.why(facts) : said;
      if (!missing && !unmet && choosesNotTo && ability.choosable) said = CHOSEN;
    }
    return said;
  };
  return Object.fromEntries(abilities.map(a => [a.id, found.get(a.id) ?? { reached: false, id: a.id, why: reason(a) }])) as Record<A, Standing<A, P>>;
}

export function keptWith<A extends string, P>(abilities: readonly { readonly id: A; readonly hands: PopulationCount }[], web: Web<A, P>, heads: PopulationCount): ReadonlySet<A> {
  const hands = new Map(abilities.map(a => [a.id, a.hands]));
  const kept = new Set<A>();
  for (let grew = true; grew;) {
    grew = false;
    for (const standing of Object.values<Standing<A, P>>(web)) {
      if (!standing.reached || kept.has(standing.id) || heads < hands.get(standing.id)! || !standing.after.every(a => kept.has(a))) continue;
      kept.add(standing.id);
      grew = true;
    }
  }
  return kept;
}
