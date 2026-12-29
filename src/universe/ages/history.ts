import { bodyOf, pairOf, starsUnder } from '../systems/record';
import type { AgeState, Dated } from './face';
import type { History } from './gives';
import { momentFromDeltaGyr } from './cosmic-time';
import { lifeOfSystem } from './system';

type Timeline = History & { readonly dates: readonly Dated[] };

export function historyOf(changes: readonly Dated[], missing?: History['missing']): Timeline {
  const dates = [...changes].sort((a, b) => a.moment < b.moment ? -1 : a.moment > b.moment ? 1 : 0);
  return { dates, missing, between: (from, to) => dates.filter(({ moment }) => from <= moment && moment < to) };
}

export function historyOfAge(age: AgeState): Timeline {
  if (!age.system) return historyOf(age.changes);
  const life = lifeOfSystem(age.system.system.spec), original = life.today;
  const target = age.bodyId ? bodyOf(original, age.bodyId) : undefined;
  const line = new Set<string>();
  for (let id: string | null | undefined = target?.id; id && !line.has(id); id = (bodyOf(original, id) ?? pairOf(original, id))?.about) {
    line.add(id);
    for (const star of starsUnder(original, id)) line.add(star.id);
  }
  const missing: NonNullable<History['missing']>[number][] = [];
  if (target && target.kind !== 'star') {
    missing.push({ kind: 'part-not-in-yet', what: 'dated changes of the interior, crust, sea, air and life' });
  }
  const birth = life.formation.reference();
  if (!birth.ok) {
    missing.push({ kind: 'part-not-in-yet', what: birth.error.say });
    return historyOf(age.changes.filter(change => change.what !== 'born'), missing);
  }
  const { birthMoment, cloud, events: formation } = birth.value;
  const collapse: Dated = {
    what: 'Cloud starts to collapse',
    moment: birthMoment + momentFromDeltaGyr(-cloud.freeFallMyr / 1000),
    why: 'The cloud’s own gravity draws the gas and dust together',
  };
  const events = formation
    .filter(event => !target || line.has(event.targetId) || event.kind === 'core-collapse')
    .map(({ label, peakMoment, summary }) => ({ what: label, moment: peakMoment, why: summary }));
  const changes = life.changes.filter(change => !target || line.has(change.body))
    .map(({ kind, moment, why }) => ({ what: kind, moment, why }));
  return historyOf([collapse, ...events, ...changes], missing);
}
