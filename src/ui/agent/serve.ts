import { asText, parse, usage, verbs, type Request } from '../verbs.mjs';
import { selectedView, selectView } from '../../engine/views/view-choice';
import { viewByName } from '../../engine/views/debug/views';
import { attemptAsync } from '../../core/result';
import { moment, seconds, steps } from '../../universe/time/clock';
import { commonIn } from '../../universe/common';
import type { BareSession } from '../../session/index';
import { USUAL_UNIVERSE } from '../../core/random/universe';
import { plugs } from '../../session/plug/cards';
import type { Live } from '../../session/plug/contract';
import { facesFor } from '../../session/plug/faces';
import { isOn, listPlugs, sayFault, verbNamed, viewNamed, viewsIn } from '../../session/plug/register';
import type { BareSteer } from '../../app/flight/steer';
import * as moves from '../flight/moves';
import { settled, settledOrFail, turnOf, type Waits } from './settled';
import { keep, pageVerbs } from '../page/actions-verbs';
import { drawsOnBare, notInYet, viewCards } from '../../app/views/cards';
import { setLimits } from '../../session/views/words';
import { viewWords } from '../../session/views/view-words';

const source = () => typeof __ALMAGEST_BUILD_SOURCE__ === 'object' ? __ALMAGEST_BUILD_SOURCE__ : undefined;
export function placeOf(session: BareSession) {
  const made = source();
  const build = made?.mode === 'build' ? 'published ' + __ALMAGEST_VERSION__ + ' ' + (made.commit ?? 'unknown') : 'local ' + __ALMAGEST_VERSION__;
  return { address: session.flat?.answer?.reading.eye.address ?? null, frame: session.flat?.host.stats.frame ?? null,
    moment: String(session.clock.now), build,
    settings: { engine: 'bare', view: selectedView(session), widthPx: session.camera.width, heightPx: session.camera.height } };
}

function controls() {
  return Array.from(document.querySelectorAll('button,select,input')).map(node => {
    const c = node as HTMLSelectElement;
    return { name: c.getAttribute('aria-label') ?? c.textContent, kind: c.tagName.toLowerCase(), value: c.value || undefined,
      options: c.options ? Array.from(c.options, o => ({ value: o.value, label: o.textContent })) : undefined,
      disabled: c.disabled, hidden: c.hidden };
  });
}

function state(session: BareSession) {
  const { camera, debug, travel } = session;
  return { view: selectedView(session), seconds: seconds(session.clock.now), uncapped: session.uncapped, held: session.held, late: session.flat?.numbers.late ?? 0, coming: session.flat?.numbers.coming ?? 0, debug,
    camera: { widthPx: camera.width, heightPx: camera.height, ...moves.poseOf(session) },
    system: travel ? { body: travel.target || null, bodies: travel.targets.map(b => b.id) } : null };
}

export function frameCounts(session: BareSession) {
  const flat = session.flat;
  if (!flat) usage('The graphics device is not open yet. Ask again');
  return { numbers: { ...flat.numbers }, startup: { ...flat.startup }, host: { ...flat.host.stats }, bytes: flat.host.bytes,
    chosen: flat.answer?.reading.chosen ?? {}, late: flat.numbers.late, coming: flat.numbers.coming, errors: flat.numbers.error ? flat.numbers.error.split('\n') : [] };
}

const settingsOf = (session: BareSession) => session.travel?.obs ?? session.obs;
export type Steers = () => Promise<BareSteer | undefined>;
export type Verb = (session: BareSession, ask: Request, waits: Waits, steer: () => Promise<BareSteer>) => unknown;
const withinS = (ask: Request) => Number(ask.flags.within ?? 60);
const lateMs = (ask: Request) => Number(ask.flags.within ?? 30) * 1000;
const apart = () => import('./frame-data.gpu');
const served: Record<string, Verb> = {
  see: () => usage('see works on the whole page: open with page bare'),
  hand: () => usage('hand works on the whole page: open with page bare'),
  faults: () => usage('faults works on the whole page: open with page bare'),
  film: () => usage('film is made by the tool, not by the page'),
  stop: async (s, ask, waits) => (await apart()).stop(s, waits, Number(ask.flags.within ?? 0)),
  step: async (s, { args: [unit, ...name] }, waits) => (await apart()).step(s, waits, unit, name.join(' ') || undefined),
  run: async s => (await apart()).resume(s),
  passes: async s => (await apart()).passes(s),
  buffer: async (s, { args: [action = 'list', ...name], flags }) => (await apart()).buffer(s, action, name.join(' '), flags),
  texture: async (s, { args: [action = 'list', ...name], flags }) => (await apart()).texture(s, action, name.join(' ') || undefined, flags),
  dump: async (s, { args: [kind], flags }) => (await apart()).dump(s, kind!, flags.fields),
  async gen(s, { args, flags }) {
    const { making, visiting } = await import('../universe/making');
    visiting(s.travel?.stars.system?.spec);
    return making(args, flags);
  },
  async records(s, { args, flags }) {
    const [{ recordsAsked }, { designs }] = await Promise.all([import('../../makers/records/verb'), import('../../makers/records/design/designs')]);
    const how = commonIn(settingsOf(s)), allowed = [...how.imagined > 0 ? ['life'] : [], ...how.peoples > 0 ? ['peoples'] : []];
    const told = recordsAsked({ args, flags: { ...flags, place: [flags.place, ...allowed].filter(Boolean).join(',') } }, designs());
    return told.ok ? told.answer : usage(told.says);
  },
  async happenings(s, { args, flags }) {
    const { happeningsAsked } = await import('./happenings');
    const told = happeningsAsked(s, args, !!flags.here);
    return told.ok ? told.value : usage(told.error.says);
  },
  async physics(s, { args, flags }) {
    if (args[0] === 'motion') return (await import('../inspect/motion')).motionOf(args[1], flags.at ? moment(steps(+flags.at)) : s.clock.now);
    if (args[0] === 'orbits' || args[0] === 'frames') return (await import('./frames')).framesAsked(s, args[0], flags.at);
    const { contactAsked } = await import('./contact');
    const told = contactAsked(s, args);
    return told.ok ? told.value : usage(told.error.says);
  },
  sound: async (s, { args, flags }) => (await import('../sound/agent')).soundAsked(args, flags, s.clock.now),
  way: async (s, ask) => (await import('./ways')).wayFor(s, ask),
  particles: async (s, { args, flags }) => (await import('../inspect/particles')).particlesOf(args, flags.at ? moment(steps(+flags.at)) : s.clock.now),
  state: state,
  stamp: s => {
    const stamp = window.screenStamp ?? usage('Open the page with ?stamp=1');
    return { build: placeOf(s).build, layout: stamp.layout, columns: ['tick', 'clock', 'picture'], rows: stamp.rows().map(r => [r.tick, Math.round(r.clock * 1000) / 1000, r.picture]) };
  },
  where: s => ({ address: placeOf(s).address, body: s.travel?.target || null, star: moves.starAt(s), seconds: seconds(s.clock.now), ...moves.poseOf(s) }),
  frame: frameCounts,
  fps: s => ({ framesPerSecond: s.flat?.numbers.framesPerSecond || null, pageMs: s.flat?.numbers.pageMs ?? null }),
  plugs: (s, { args: [id] }) => {
    const list = listPlugs(commonIn(settingsOf(s)));
    return id ? list.find(p => p.id === id) ?? usage('No system ' + id + ' on the plug. It holds ' + list.map(p => p.id).join(', ')) : list;
  },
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
};

Object.assign(served, pageVerbs({ state, frameCounts, withinS }));

async function showView(s: BareSession, waits: Waits, name: string, mostMs: number) {
  const [verb = '', ...rest] = name.split(/\s+/);
  if (verb.toLowerCase() === 'fields') {
    const { fieldList, findFields } = await import('../../search/field/list');
    return { fields: (rest.length ? findFields(rest.join(' ')) : fieldList).map(f => ({ id: f.id, name: f.name, unit: f.unit, state: f.state })) };
  }
  if (verb.toLowerCase() === 'field') {
    const { showFields } = await import('../commands/fields');
    const result = showFields(s, rest.join(' '));
    if (!result.ok) usage(result.error.message);
    const choice = result.value;
    s.markDirty();
    const done = await settled(s, waits, mostMs);
    return { shown: choice?.list.map(f => f.id) ?? [], notInYet: choice?.list.filter(f => f.why).map(f => f.id) ?? [], ...!done.ok && { late: done.error.late } };
  }
  const words = viewWords(name), before = selectedView(s);
  if (!words.ok) usage(words.error.say);
  name = words.value.view || before;
  if (words.value.said) setLimits(s.viewing, words.value.limits);
  const own = viewNamed(name);
  if (own) {
    if (!isOn(own.system, commonIn(settingsOf(s)))) usage(`${own.system.name} is off in this universe: ${own.system.onlyWith} is 0`);
    selectView(s, 'bare');
    s.debug.system = own.id;
    s.markDirty();
    await settledOrFail(s, waits, mostMs);
    return { before, after: own.id, changed: before !== own.id };
  }
  const view = viewByName(name);
  if (!view) usage('Run views for what the bare engine draws');
  if (!drawsOnBare(view)) usage(notInYet(view));
  selectView(s, view.id);
  s.markDirty();
  const done = await settled(s, waits, mostMs);
  if (selectedView(s) !== view.id) usage('The page did not take that view');
  return { before, after: view.id, changed: before !== view.id, ...s.look && { reading: s.look.readings() }, ...!done.ok && { late: done.error.late } };
}

function liveOf(session: BareSession, waits: Waits): Live | undefined {
  const flat = session.flat;
  if (!flat) return;
  return {
    numbers: () => {
      const { numbers, host: { stats }, answer } = flat;
      const chosen = Object.entries(answer?.reading.chosen ?? {}).map(([level, count]) => [`chosen.${level}`, count] as const);
      return { ...numbers, late: flat.answer ? numbers.late : Math.max(1, numbers.late), firstMs: numbers.firstMs ?? -1, error: 0, faults: numbers.error ? numbers.error.split('\n').length : 0,
        frame: stats.frame, seconds: seconds(session.clock.now), ...Object.fromEntries(chosen) };
    },
    failure: () => flat.numbers.error,
    ms: () => flat.seenMs,
    turn: () => { session.markDirty(); return turnOf(waits); },
    inquire: ask => { const told = flat.inquire(ask); session.markDirty(); return told; },
  };
}

async function answerOfSystem(session: BareSession, ask: Request, waits: Waits) {
  const { name, args, flags } = ask;
  const found = verbNamed(name);
  if (!found) usage(`${name} is not in yet on the bare engine. It takes ${verbs.filter(v => v.bare).map(v => v.name).join(', ')}`);
  const obs = settingsOf(session), how = commonIn(obs), { plug, card } = found;
  const told = await card.answer({ args, flags, how, seed: obs.universeSeed ?? USUAL_UNIVERSE, moment: session.clock.now, address: placeOf(session).address,
    live: liveOf(session, waits), bodies: session.travel?.targets, system: session.travel?.stars.system ?? undefined, take: facesFor(plugs, how)(plug),
    page: async verb => (await import('../page/verbs')).pageVerb(verb, { session, args, settle: () => settledOrFail(session, waits, lateMs(ask)) }) });
  return told.ok ? told.value : usage(told.error.kind === 'usage' ? told.error.say : sayFault(told.error));
}

export async function askBare(session: BareSession, words: string[], steer: Steers = async () => undefined, waits: Waits = {}) {
  const ask = parse(words), answer = await attemptAsync(() => answered(session, ask, steer, waits), thrown => ({ kind: 'thrown', thrown: thrown instanceof Error ? thrown : Error(String(thrown)) }));
  keep(ask.name, { asked: words.join(' '), went: answer.ok ? 'ok' : answer.error.thrown.message });
  return answer.ok ? answer.value : Promise.reject(answer.error.thrown);
}
async function answered(session: BareSession, ask: Request, steer: Steers, waits: Waits) {
  const verb = served[ask.name];
  const value = await (verb ? verb(session, ask, waits, async () => await steer() ?? usage('The first picture is not up yet. Ask again')) : answerOfSystem(session, ask, waits));
  return JSON.parse(asText({ at: placeOf(session), value: value ?? null }));
}
export { served };
