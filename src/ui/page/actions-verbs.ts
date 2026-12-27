import type { BareSession } from '../../session/index';
import type { Verb } from '../agent/serve';
import * as moves from '../flight/moves';
import * as more from '../agent/more';
import { lateness } from '../agent/settled';
import type { Request } from '../verbs.mjs';

const said: more.Said[] = [];
// source: OURS, enough for a day of asking
const MOST_SAID = 500;
const OF_THE_LIST: ReadonlySet<string> = new Set(['export', 'copy', 'clear']);
export function keep(verb: string, note: more.Said) {
  if (OF_THE_LIST.has(verb)) return;
  said.push(note);
  if (said.length > MOST_SAID) said.shift();
}

interface Page { state(s: BareSession): object; frameCounts(s: BareSession): object; withinS(ask: Request): number }
export function pageVerbs({ state, frameCounts, withinS }: Page): Readonly<Record<string, Verb>> {
  const rootOf = (s: BareSession) => ({ ...state(s), frame: frameCounts(s), late: lateness(s).late, settled: !lateness(s).late.length });
  return {
    lod: (s, { args: [level] }) => more.lod(s, level),
    goto: async (s, ask, waits, steer) => moves.goToPlace(s, await steer(), waits, ask.args, withinS(ask)),
    tp: async (s, { args }, _, steer) => more.teleport(s, await steer(), args.map(Number)),
    speed: async (_s, { args: [value] }, _waits, steer) => more.speed(await steer(), value),
    seed: (s, { args: [value] }) => more.seed(s, value),
    debug: (s, { args: [on] }) => more.debug(s, on),
    orbit: async (s, ask, waits, steer) => more.orbit(s, await steer(), waits, ask.args.join(' '), withinS(ask)),
    walk: async (s, ask, waits, steer) => more.walk(s, await steer(), waits, withinS(ask)),
    set: async (s, { args: [path = '', ...value] }, _, steer) => more.set(s, await steer(), path, value.join(' ')),
    read: (s, { args: [path] }) => more.read(s, rootOf(s), path),
    check: (s, { args }) => more.check(rootOf(s), args.join(' ')),
    copy: () => more.copy(said),
    export: () => more.exported(said),
    clear: () => { const cleared = said.length; said.length = 0; return { cleared }; },
    survey: async (_, ask) => (await import('../survey/systems')).surveySystems(ask),
    doctor: async s => (await import('../agent/doctor')).doctor(s),
  };
}
