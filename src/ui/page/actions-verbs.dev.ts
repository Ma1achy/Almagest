import type { BareSteer } from '../../app/flight/steer';
import type { BareSession } from '../../session/index';
import { fromUnixMs, moment, seconds, steps, toUnixMs } from '../../universe/time/clock';
import * as more from '../agent/more.dev';
import type { Waits } from '../agent/settled';
import { settledSoFar } from '../agent/settled.dev';
import * as moves from '../flight/moves.dev';
import { usage, type Request } from '../verbs.mjs';

export type Verb = (session: BareSession, ask: Request, waits: Waits, steer: () => Promise<BareSteer>) => unknown;

export interface PageHost {
  placeOf(s: BareSession): { address: string | null; frame: number | null; moment: string; build: string; settings: object };
  withinS(ask: Request): number;
  lateMs(ask: Request): number | undefined;
}

export function pageVerbs({ placeOf, withinS, lateMs }: PageHost): Readonly<Record<string, Verb>> {
  return {
    async gen(s, { args, flags }) {
      const { making, visiting } = await import('../universe/making.dev');
      visiting(s.travel?.stars.system?.spec);
      return making(args, flags);
    },
    async physics(s, { args, flags }) {
      if (args[0] === 'motion') return (await import('../inspect/motion.dev')).motionOf(args[1], flags.at ? moment(steps(+flags.at)) : s.clock.now);
      if (args[0] === 'orbits' || args[0] === 'frames') return (await import('../agent/frames/index.dev')).framesAsked(s, args[0], flags.at);
      const { contactAsked } = await import('../agent/subjects/contact.dev');
      const told = contactAsked(s, args);
      return told.ok ? told.value : usage(told.error.says);
    },
    sound: async (s, { args, flags }) => (await import('../sound/agent.dev')).soundAsked(args, flags, s.clock.now),
    way: async (s, ask) => (await import('../agent/subjects/ways.dev')).wayFor(s, ask),
    where: s => ({ address: placeOf(s).address, body: s.travel?.target || null, star: moves.starAt(s), seconds: seconds(s.clock.now), ...moves.poseOf(s) }),
    async time(s, ask, waits) {
      const [action, value] = ask.args;
      const before = s.clock.now;
      if (action === 'date') {
        if (value === undefined) return { seconds: seconds(s.clock.now), date: new Date(toUnixMs(s.clock.now)).toISOString() };
        const parsedMs = Date.parse(value);
        if (!Number.isFinite(parsedMs)) usage('Give a UTC date such as 2026-01-01T00:00:00Z');
        s.clock.now = fromUnixMs(parsedMs);
      } else if (action === 'set' || action === 'step') s.clock.now = moment((action === 'step' ? s.clock.now : 0n) + steps(+value!));
      else if (action !== undefined && Number.isFinite(+action)) s.clock.now = moment(steps(+action));
      else if (action !== undefined) usage('Use time, time set SECONDS, time step SECONDS or time date [UTC]');
      s.markDirty();
      if (action === undefined) return { seconds: seconds(s.clock.now), date: new Date(toUnixMs(s.clock.now)).toISOString() };
      const late = await settledSoFar(s, waits, lateMs(ask));
      if (s.clock.now === before) usage('The clock did not move');
      return { before: seconds(before), after: seconds(s.clock.now), date: new Date(toUnixMs(s.clock.now)).toISOString(), ...late };
    },
    expect: (s, { args, flags }) => {
      const typed = [...args, ...Object.entries(flags).map(([name, value]) => `--${name}=${String(value)}`)].join(' ');
      s.expectTyped(typed);
      return { expected: typed };
    },
    turn: async (s, ask, waits, steer) => moves.turn(s, await steer(), waits, Number(ask.args[0]), Number(ask.args[1] ?? 0), lateMs(ask)),
    lens: async (s, ask, waits, steer) => moves.lens(s, await steer(), waits, Number(ask.args[0]), lateMs(ask)),
    tp: async (s, { args }, _, steer) => more.teleport(s, await steer(), args.map(Number)),
    speed: async (_s, { args: [value] }, _waits, steer) => more.speed(await steer(), value),
    seed: (s, { args: [value] }) => more.seed(s, value),
    orbit: async (s, ask, waits, steer) => more.orbit(s, await steer(), waits, ask.args.join(' '), withinS(ask)),
    walk: async (s, ask, waits, steer) => more.walk(s, await steer(), waits, withinS(ask)),
    survey: async (_, ask) => (await import('../survey/systems.dev')).surveySystems(ask),
  };
}
