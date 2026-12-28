import { keepWork } from '../engine/run/jobs/index';
import { workStore } from './work-store';
import { recovery } from './recovery';
import { bareControls } from './views/controls';
import { heard, noteFault } from '../core/workers/spawn';
import { viewByName } from '../engine/render/views/debug/views';
import { selectedView } from '../engine/render/views/view-choice';
import { limiting } from '../engine/render/views/limits';
import { USUAL_UNIVERSE } from '../core/random/universe';
import { BareSession } from '../session/index';
import { runFrameLoop } from '../session/flight/frame-loop';
import { read } from '../universe/time/clock';
import { attempt } from '../core/result';
import { readLeft } from '../ui/saving/left';
import { barePanel, pictureMode } from './views/picture';
import { barePlace } from './place-reading';

const canvas = document.querySelector('canvas')!, status = document.querySelector('output')!;
const storage = attempt(() => localStorage, cause => ({ kind: 'no storage', cause } as const));
if (!storage.ok) noteFault('This browser cannot keep your settings', String(storage.error.cause));
const store = storage.ok ? storage.value : undefined;
const cache = workStore(globalThis);
if (cache.ok) keepWork(cache.value);
else noteFault('This browser cannot keep finished work for another visit', String(cache.error.cause));
const startsOutside = !location.search;
const query = new URLSearchParams(location.search || readLeft(store)?.view.hash);
const { font, uncapped } = pictureMode(query);
const seed = query.has('seed') ? Number(query.get('seed')) : USUAL_UNIVERSE;
const asked = query.get('how'), how = asked ? (await import('./settings')).howOf(asked) : undefined;
const session = new BareSession(canvas, { at: query.get('at'), seed, ...how?.ok && how.value && { how: how.value } }, font, text => { status.value = text; }, recovery(store));
const panel = barePanel(session);
let noteFrame: ((made: boolean) => void) | undefined;
heard(import('./measure/frame/late').then(({ watchFrames }) => { noteFrame = watchFrames(session); }), 'Late frames are not being kept');
session.uncapped = uncapped;
let kept = '';
session.onStores = shelf => {
  const database = import('./change-db').then(({ keepChanges }) => keepChanges(shelf, words => { kept = words; session.markDirty(); }, () => session.changesMoved()));
  shelf.waitFor(database);
  heard(database, 'Changes are not being saved');
};
const viewAsked = query.get('view') ?? query.get('cells');
const controls = bareControls(session, canvas, query, viewAsked ? (await import('../session/views/view-words')).viewWords(viewAsked) : undefined);
Object.assign(globalThis, { almagestPlace: () => barePlace(session) });
let hands: import('./flight/hands').BareHands | undefined, fetching: Promise<void> | undefined;
let title: ReturnType<typeof import('./title').bareTitle> | undefined;

function fetchHands() {
  if (fetching || session.flat?.numbers.firstMs == null) return;
  fetching = import('./flight/hands').then(({ bareHands }) => { hands = bareHands(session, canvas, controls, () => !!title?.digicam.outside); });
  heard(fetching, 'The controls could not be loaded');
}
let lookFetched = false;
function fetchLook() {
  if (lookFetched || !viewByName(selectedView(session))?.onBare && !controls.beside.value && !limiting(session.viewing)) return;
  lookFetched = true;
  heard(import('../session/views/index').then(({ BareLook }) => { session.look = new BareLook(session); session.markDirty(); }), 'The views could not be loaded');
}
async function steer() {
  fetchHands();
  await fetching;
  return hands?.steer;
}
async function open() {
  if (!navigator.gpu) { status.value = 'WebGPU is unavailable'; return; }
  if (query.get('stamp') === '1') Object.assign(window, { screenStamp: (await import('./measure/capture/screen-stamp.dev')).stampScreen(canvas.getContext('webgpu')!) });
  const ticks = query.get('time');
  if (ticks !== null) {
    const time = read(ticks);
    if (!time.ok) { status.value = time.error.message; return; }
    session.clock.now = time.value;
  }
  runFrameLoop(session, canvas, now => {
    hands?.frame(now);
    title?.frame(now);
    fetchLook();
    controls.steerLook();
    session.look?.frame(now);
    const frame = session.frame(Math.round(canvas.clientWidth * devicePixelRatio), Math.round(canvas.clientHeight * devicePixelRatio));
    noteFrame?.(!!frame);
    const flat = session.flat;
    if (flat?.numbers.error) status.value = 'Not in yet. ' + flat.numbers.error;
    else if (kept) status.value = kept;
    else if (frame) status.value = frame.held ? 'Making the galaxy' : flat?.answer?.reading.eye.address ?? '';
    if (frame && query.get('numbers') !== '0') panel();
    fetchHands();
  }, undefined, () => performance.now());
  if (how && !how.ok) { status.value = how.error.why; return; }
  await session.gpu.connect();
}
controls.button('Menu', () => { title?.enter(); });
const saved = import('./world').then(({ openBareWorld }) => openBareWorld(session, query, store, next => { location.assign('?' + next); }));
heard(saved, 'The saves could not be loaded');
const titled = Promise.all([import('./title'), saved]).then(([{ bareTitle }, world]) => {
  title = bareTitle(canvas, query, store, world);
  if (startsOutside) title.open();
});
heard(titled, 'The title screen could not be loaded');
window.almagest = {
  get ready() { return !!session.flat?.answer; },
  console: { entries: [] },
  run: async line => (await import('../ui/agent/console-answer')).consoleAnswer(await window.almagest!.ask(line.trim().split(/\s+/))),
  ask: async (words, signal, waits?: { turn?(): Promise<void> }) => {
    signal?.throwIfAborted();
    await saved;
    return (await import('../ui/agent/serve')).askBare(session, words, steer, waits);
  },
};
open().catch((error: unknown) => { status.value = String(error); noteFault('The universe could not open', String(error)); });
