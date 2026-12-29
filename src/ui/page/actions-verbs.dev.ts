import { viewCards } from '../../app/views/cards.dev';
import type { BareSteer } from '../../app/flight/steer';
import { selectedView } from '../../engine/render/views/view-choice.dev';
import type { BareSession } from '../../session/index';
import { plugs } from '../../session/plug/cards';
import { viewsIn } from '../../session/plug/register';
import { moment, seconds, steps } from '../../universe/time/clock';
import * as more from '../agent/more.dev';
import { lateness, settledOrFail, type Waits } from '../agent/settled.dev';
import * as moves from '../flight/moves.dev';
import { usage, type Request } from '../verbs.mjs';

const said: more.Said[] = [];
// source: OURS, enough for a day of asking
const MOST_SAID = 500;
const OF_THE_LIST: ReadonlySet<string> = new Set(['export', 'copy', 'clear']);
export function keep(verb: string, note: more.Said) {
  if (OF_THE_LIST.has(verb)) return;
  said.push(note);
  if (said.length > MOST_SAID) said.shift();
}

function controls() {
  return Array.from(document.querySelectorAll('button,select,input')).map(node => {
    const c = node as HTMLSelectElement;
    return { name: c.getAttribute('aria-label') ?? c.textContent, kind: c.tagName.toLowerCase(), value: c.value || undefined,
      options: c.options ? Array.from(c.options, o => ({ value: o.value, label: o.textContent })) : undefined,
      disabled: c.disabled, hidden: c.hidden };
  });
}

const apart = () => import('../agent/frames/data.gpu');

export type Verb = (session: BareSession, ask: Request, waits: Waits, steer: () => Promise<BareSteer>) => unknown;

export interface PageHost {
  state(s: BareSession): object;
  frameCounts(s: BareSession): object;
  placeOf(s: BareSession): { address: string | null; frame: number | null; moment: string; build: string; settings: object };
  showView(s: BareSession, waits: Waits, name: string, mostMs?: number): Promise<unknown>;
  withinS(ask: Request): number;
  lateMs(ask: Request): number | undefined;
}

export function pageVerbs({ state, frameCounts, placeOf, showView, withinS, lateMs }: PageHost): Readonly<Record<string, Verb>> {
  const rootOf = (s: BareSession) => ({ ...state(s), frame: frameCounts(s), late: lateness(s).late, settled: !lateness(s).late.length });
  return {
    stop: async (s, ask, waits) => (await apart()).stop(s, waits, Number(ask.flags.within ?? 0)),
    step: async (s, { args: [unit, ...name] }, waits) => (await apart()).step(s, waits, unit, name.join(' ') || undefined),
    run: async s => (await apart()).resume(s),
    passes: async s => (await apart()).passes(s),
    buffer: async (s, { args: [action = 'list', ...name], flags }) => (await apart()).buffer(s, action, name.join(' '), flags),
    texture: async (s, { args: [action = 'list', ...name], flags }) => (await apart()).texture(s, action, name.join(' ') || undefined, flags),
    async gen(s, { args, flags }) {
      const { making, visiting } = await import('../universe/making.dev');
      visiting(s.travel?.stars.system?.spec);
      return making(args, flags);
    },
    async happenings(s, { args, flags }) {
      const { happeningsAsked } = await import('../agent/happenings.dev');
      const told = happeningsAsked(s, args, !!flags.here);
      return told.ok ? told.value : usage(told.error.says);
    },
    async physics(s, { args, flags }) {
      if (args[0] === 'motion') return (await import('../inspect/motion.dev')).motionOf(args[1], flags.at ? moment(steps(+flags.at)) : s.clock.now);
      if (args[0] === 'orbits' || args[0] === 'frames') return (await import('../agent/frames/index.dev')).framesAsked(s, args[0], flags.at);
      const { contactAsked } = await import('../agent/contact.dev');
      const told = contactAsked(s, args);
      return told.ok ? told.value : usage(told.error.says);
    },
    sound: async (s, { args, flags }) => (await import('../sound/agent.dev')).soundAsked(args, flags, s.clock.now),
    way: async (s, ask) => (await import('../agent/ways.dev')).wayFor(s, ask),
    state,
    stamp: s => {
      const stamp = window.screenStamp ?? usage('Open the page with ?stamp=1');
      return { build: placeOf(s).build, layout: stamp.layout, columns: ['tick', 'clock', 'picture'], rows: stamp.rows().map(r => [r.tick, Math.round(r.clock * 1000) / 1000, r.picture]) };
    },
    where: s => ({ address: placeOf(s).address, body: s.travel?.target || null, star: moves.starAt(s), seconds: seconds(s.clock.now), ...moves.poseOf(s) }),
    frame: frameCounts,
    fps: s => ({ framesPerSecond: s.flat?.numbers.framesPerSecond || null, pageMs: s.flat?.numbers.pageMs ?? null }),
    views: () => viewCards(viewsIn(plugs)),
    page: () => ({ status: document.querySelector('output')?.textContent ?? '', controls: controls() }),
    view: (s, ask, waits) => ask.args.length ? showView(s, waits, ask.args.join(' '), lateMs(ask)) : { view: selectedView(s) },
    async time(s, ask, waits) {
      const [action, value] = ask.args;
      const before = s.clock.now;
      if (action === 'set' || action === 'step') s.clock.now = moment((action === 'step' ? s.clock.now : 0n) + steps(+value!));
      else if (action !== undefined && Number.isFinite(+action)) s.clock.now = moment(steps(+action));
      else if (action !== undefined) usage('Use time, time set SECONDS or time step SECONDS');
      s.markDirty();
      if (action === undefined) return { seconds: seconds(s.clock.now) };
      await settledOrFail(s, waits, lateMs(ask));
      if (s.clock.now === before) usage('The clock did not move');
      return { before: seconds(before), after: seconds(s.clock.now) };
    },
    go: async (s, ask, waits, steer) => moves.goToPlace(s, await steer(), waits, ask.args, withinS(ask), !ask.flags.arrive),
    turn: async (s, ask, waits, steer) => moves.turn(s, await steer(), waits, Number(ask.args[0]), Number(ask.args[1] ?? 0), lateMs(ask)),
    lens: async (s, ask, waits, steer) => moves.lens(s, await steer(), waits, Number(ask.args[0]), lateMs(ask)),
    async look(s, ask, waits, steer) {
      if (s.held && (ask.args.length || ask.flags.view)) usage('A frame is held. Use look alone for its picture, or run first');
      if (ask.args.length) await moves.goToPlace(s, await steer(), waits, ask.args, withinS(ask), !ask.flags.arrive);
      if (ask.flags.view) await showView(s, waits, ask.flags.view, lateMs(ask));
      return (await apart()).look(s, waits, withinS(ask) * 1000);
    },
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
    survey: async (_, ask) => (await import('../survey/systems.dev')).surveySystems(ask),
    doctor: async s => (await import('../agent/doctor.dev')).doctor(s),
  };
}
