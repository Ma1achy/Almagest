import { tellPictures } from '../../core/tape/visitor';
import { workerFaults } from '../../core/workers/spawn';
import { isUnderWay } from '../../engine/run/level/passing';
import { asText, parse, usage, verbs, type Request } from '../verbs.mjs';
import { selectedView, selectPlugView, selectView } from '../../engine/render/views/view-choice.dev';
import { viewByName } from '../../engine/render/views/debug/views.dev';
import { plugViewForm } from '../../engine/render/views/view-forms.dev';
import { attemptAsync } from '../../core/result';
import { fetchTimes } from '../../core/tape/fetched.dev';
import { startTimes } from '../../core/tape/start';
import { commonIn, NONE } from '../../universe/common';
import type { BareSession } from '../../session/index';
import { USUAL_UNIVERSE } from '../../core/random/universe';
import type { Live } from '../../session/plug/contract';
import { faceNames, faceRoom } from './face-room.dev';
import type { AgentRequest } from '../../session/agent-tools/visit';
import type { MeasureRequest } from '../../session/profile/measure';
import { isOn, sayFault, verbNamed, viewNamed } from '../../session/plug/register';
import type { BareSteer } from '../../app/flight/steer';
import * as moves from '../flight/moves.dev';
import { turnOf, type Waits } from './settled';
import { settledOrFail, settledSoFar, settledView } from './settled.dev';
import { keep } from './history.dev';
import { agentVisit } from './tools.dev';
import { addressOfVisit, placeOfVisit } from '../../session/inquiry/visit-address';
import { commandVisit } from './visit.dev';
import { drawsOnBare, notInYet, plugDrawsOnBare, plugNotInYet, plugViewNeeds } from '../../app/views/cards.dev';
import { setLimits } from '../../session/views/words';
import { inTime } from './subjects/in-time.dev';
import { viewWords } from '../../session/views/view-words.dev';
import { inspectVisit } from '../inspect/inspection.dev';
import { questionLogs, type QuestionTrace } from './subjects/question-log.dev';

const source = () => typeof __ALMAGEST_BUILD_SOURCE__ === 'object' ? __ALMAGEST_BUILD_SOURCE__ : undefined;
export function placeOf(session: BareSession) {
  const made = source();
  const build = made?.mode === 'build' ? 'published ' + __ALMAGEST_VERSION__ + ' ' + (made.commit ?? 'unknown') : 'local ' + __ALMAGEST_VERSION__;
  const design = session.travel?.stars.focus.design;
  return { address: design ? addressOfVisit(session) : session.flat?.answer?.reading.eye.address ?? null, frame: session.flat?.host.stats.frame ?? null,
    moment: String(session.clock.now), build,
    settings: { engine: 'bare', view: selectedView(session), widthPx: session.camera.width, heightPx: session.camera.height } };
}

function state(session: BareSession) {
  const { camera, debug, travel } = session;
  return { view: selectedView(session), seconds: session.clock.seconds, uncapped: session.uncapped, held: session.held, late: session.flat?.numbers.late ?? 0, coming: session.flat?.numbers.coming ?? 0, leftOut: session.flat?.answer?.reading.leftOut ?? 0, debug,
    camera: { widthPx: camera.width, heightPx: camera.height, ...moves.poseOf(session) },
    system: travel ? { body: travel.target || null, bodies: travel.targets.map(b => b.id) } : null };
}

export function frameCounts(session: BareSession) {
  const flat = session.flat;
  if (!flat) usage('The graphics device is not open yet. Ask again');
  return { visitor: tellPictures() ?? ['No guard: the times of this page are a visitor\'s own'], numbers: { ...flat.numbers }, startup: { ...flat.startup }, marks: startTimes(), fetched: fetchTimes(), host: { ...flat.host.stats }, bytes: flat.host.bytes,
    chosen: flat.answer?.reading.chosen ?? {}, late: flat.numbers.late, coming: flat.numbers.coming, leftOut: flat.answer?.reading.leftOut ?? 0, errors: flat.numbers.error ? flat.numbers.error.split('\n') : [] };
}

const settingsOf = (session: BareSession) => session.travel?.obs ?? session.obs;
export type Steers = () => Promise<BareSteer | undefined>;
const withinS = (ask: Request) => Number(ask.flags.within ?? 60);
const lateMs = (ask: Request) => ask.flags.within ? Number(ask.flags.within) * 1000 : undefined;

async function showView(s: BareSession, waits: Waits, name: string, mostMs?: number) {
  const [verb = '', ...rest] = name.split(/\s+/);
  if (verb.toLowerCase() === 'fields') {
    const { fieldList, findFields } = await import('../../search/field/list.dev');
    return { fields: (rest.length ? findFields(rest.join(' ')) : fieldList).map(f => ({ id: f.id, name: f.name, unit: f.unit, state: f.state })) };
  }
  if (verb.toLowerCase() === 'field') {
    const { showFields } = await import('../commands/fields.dev');
    const result = showFields(s, rest.join(' '));
    if (!result.ok) usage(result.error.message);
    const choice = result.value;
    s.markDirty();
    const done = await settledView(s, waits, mostMs);
    return { shown: choice?.list.map(f => f.id) ?? [], notInYet: choice?.list.filter(f => f.why).map(f => f.id) ?? [], ...!done.ok && { late: done.error.late } };
  }
  const words = viewWords(name), before = selectedView(s);
  if (!words.ok) usage(words.error.say);
  name = words.value.view || before;
  if (words.value.said) setLimits(s.viewing, words.value.limits);
  const own = viewNamed(name), view = own?.id === name.toLowerCase() ? undefined : viewByName(name);
  if (own && !view) {
    if (!isOn(own.system, commonIn(settingsOf(s)))) usage(`${own.system.name} is off in this universe: ${own.system.onlyWith} is 0`);
    if (!plugDrawsOnBare(own)) usage(plugNotInYet(own));
    const missingParent = plugViewNeeds(own, s.flat?.answer?.reading);
    if (missingParent) usage(missingParent);
    const form = plugViewForm(own.system.id, own);
    if (form?.panel) s.look ??= new (await import('../../session/views/index.dev')).BareLook(s);
    selectPlugView(s, own);
    if (!s.held) {
      await settledOrFail(s, waits, mostMs);
      return { before, after: own.id, changed: before !== own.id, ...s.look && { reading: s.look.readings() } };
    }
    const done = await settledView(s, waits, mostMs, !!(form?.panel || form?.look || form?.field));
    return { before, after: own.id, changed: before !== own.id, ...s.look && { reading: s.look.readings() }, ...!done.ok && { late: done.error.late } };
  }
  if (!view) usage('Run views for what the bare engine draws');
  if (!drawsOnBare(view)) usage(notInYet(view));
  selectView(s, view.id);
  s.markDirty();
  const done = await settledView(s, waits, mostMs, !!(view.onBare?.look || view.onBare?.field));
  if (selectedView(s) !== view.id) usage('The page did not take that view');
  return { before, after: view.id, changed: before !== view.id, ...s.look && { reading: s.look.readings() }, ...!done.ok && { late: done.error.late } };
}

function liveOf(session: BareSession, waits: Waits): Live | undefined {
  const flat = session.flat;
  if (!flat) return;
  return {
    build: placeOf(session).build, measureHeap: waits.measureHeap,
    numbers: () => {
      const { numbers, host: { stats }, answer } = flat;
      const chosen = Object.entries(answer?.reading.chosen ?? {}).map(([level, count]) => [`chosen.${level}`, count] as const);
      return { ...numbers, late: flat.answer ? numbers.late : Math.max(1, numbers.late), firstMs: numbers.firstMs ?? -1, error: 0, faults: (numbers.error ? numbers.error.split('\n').length : 0) + workerFaults.length,
        frame: stats.frame, seconds: session.clock.seconds, ...Object.fromEntries(chosen) };
    },
    layings: host => flat.host.picture.states()[host]?.layings ?? [],
    failure: () => flat.numbers.error,
    lacks: () => [...flat.host?.hitsLack ?? [], ...flat.scene.volumes.late(performance.now())],
    tables: () => flat.host?.lightTables ?? [],
    batches: () => flat.host?.lightBatches ?? [],
    holds: () => flat.host?.holds() ?? [],
    passes: () => [flat.host?.passing, flat.answer?.reading.eye.passing].some(passing => !!passing && isUnderWay(passing)),
    watchHolds: starts => flat.host?.watchHolds(starts),
    watchFirsts: starts => flat.host?.watchFirsts(starts),
    refusal: () => session.gpu.faults.refusal,
    refused: () => session.gpu.faults.told,
    ms: () => flat.seenMs,
    turn: () => { session.markDirty(); return turnOf(waits); },
    aside: ask => flat.askAside(ask),
    inquire: ask => { if (session.held) return flat.inquireHeld(ask); const told = flat.inquire(ask); session.markDirty(); return told; },
  };
}

const pageHost = { placeOf, withinS, lateMs };

async function answerOfSystem(session: BareSession, ask: Request, given: Waits, steer: Steers, trace?: QuestionTrace) {
  const { name, args, flags } = ask, waits = flags.rays ? { ...given, rays: Number(flags.rays) } : given;
  const found = verbNamed(name);
  if (!found) usage(`${name} is not in yet on the bare engine. It takes ${verbs.filter(v => v.bare).map(v => v.name).join(', ')}`);
  const obs = settingsOf(session), how = obs ? commonIn(obs) : NONE, { plug, card } = found;
  const readySteer = async () => {
    for (const untilMs = performance.now() + withinS(ask) * 1000;;) {
      const ready = await steer();
      if (ready) return ready;
      if (performance.now() > untilMs) usage('The first picture is not up yet. Give a longer --within');
      await turnOf(waits);
    }
  };
  const faces = await session.faces();
  const seed = obs?.universeSeed ?? USUAL_UNIVERSE, request: MeasureRequest & AgentRequest = { args, flags, how, seed, moment: session.clock.now, address: addressOfVisit(session),
    findEye: name === 'find' ? placeOfVisit(session) : undefined,
    findProgress: name === 'find' ? waits.findProgress : undefined,
    finders: name === 'find' ? faces.cards.flatMap(own => (own.finders ?? []).map(card => ({ card, take: faces.take(own) }))) : undefined,
    live: liveOf(session, waits), bodies: session.travel?.targets, system: session.travel?.stars.system ?? undefined,
    systemEyeM: session.travel?.stars.system ? session.travel.place().at : undefined,
    spherePositions: session.travel?.stars.scene
      ? new Map(session.travel.stars.scene.spheres.map(sphere => [sphere.id, { position: sphere.position, radiusM: sphere.radiusM }]))
      : undefined,
    take: faces.take(card.readsAll ? { ...plug, reads: faceNames(faces.cards) } : plug), room: card.readsAll ? faceRoom(how, faces.cards) : undefined,
    visit: { ...commandVisit(session, waits, readySteer, (name, withinS) => showView(session, waits, name, withinS === undefined ? undefined : withinS * 1000), faces),
      get inspection() { return inspectVisit(session, faces, request); } },
    get agent() { return agentVisit(session, () => state(session), () => frameCounts(session), readySteer); },
    measure: async () => (await import('../../app/measure/visit.dev')).measureVisit(session, waits, readySteer),
    page: async verb => (await import('../page/verbs.dev')).pageVerb(verb, { session, request, ask, waits, host: pageHost, steer: readySteer, settle: () => settledSoFar(session, waits, lateMs(ask)) }) };
  trace?.start(plug.id, request.address);
  const apart = import.meta.env.DEV && card.calculates && !card.liveActions?.includes(args[0] ?? '') && !plug.reads?.length && typeof Worker !== 'undefined' ? await import('./apart.dev') : undefined;
  const answering = apart ? apart.askApart(card.name, request) : card.answer(request);
  trace?.end();
  const told = await (card.calculates ? inTime(card.name, answering, flags.within ? Number(flags.within) : undefined, apart?.endApart) : answering);
  return told.ok ? told.value : usage(told.error.kind === 'usage' ? told.error.say : sayFault(told.error));
}

export async function askBare(session: BareSession, words: string[], steer: Steers = async () => undefined, waits: Waits = {}) {
  const ask = parse(words), log = questionLogs.get(session), trace = log?.active && ask.name !== 'late' ? log.start(ask.name, words) : undefined;
  const taping = ask.name === 'flight' ? undefined : await (await import('./tape.dev')).recordingOn(session, waits)?.before(words);
  const answer = await attemptAsync(() => answered(session, ask, steer, waits, trace), thrown => ({ kind: 'thrown', thrown: thrown instanceof Error ? thrown : Error(String(thrown)) }));
  if (!answer.ok) trace?.finish(asText({ error: answer.error.thrown.message }), 'failed');
  keep(ask.name, { asked: words.join(' '), went: answer.ok ? 'ok' : answer.error.thrown.message });
  await taping?.();
  return answer.ok ? answer.value : Promise.reject(answer.error.thrown);
}
async function answered(session: BareSession, ask: Request, steer: Steers, waits: Waits, trace?: QuestionTrace) {
  const value = await answerOfSystem(session, ask, waits, steer, trace);
  const wire = asText({ at: placeOf(session), value: value ?? null });
  const answer = JSON.parse(wire);
  trace?.finish(wire, 'answered');
  return answer;
}
