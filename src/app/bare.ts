import { bareControls } from './bare-controls';
import { heard } from '../core/spawn';
import { viewByName } from '../engine/debug-views';
import { selectedView } from '../engine/view-choice';
import { limiting } from '../engine/look-limits';
import { USUAL_UNIVERSE } from '../names/universe';
import { BareSession } from '../session/bare/session';
import { runFrameLoop } from '../session/frame-loop';
import { read } from '../universe/clock';
import { attempt } from '../core/result';
import { readLeft } from '../ui/left';
import { barePanel, pictureMode } from './bare-picture';
import type {} from '../ui/commands';
import { barePlace } from './place-reading';

const canvas = document.querySelector('canvas')!, status = document.querySelector('output')!;
const storage = attempt(() => localStorage, () => ({ kind: 'no storage' }));
const store = storage.ok ? storage.value : undefined;
const startsOutside = !location.search;
const query = new URLSearchParams(location.search || readLeft(store)?.view.hash);
const { font, uncapped } = pictureMode(query);
const seed = query.has('seed') ? Number(query.get('seed')) : USUAL_UNIVERSE;
const asked = query.get('how'), how = asked ? (await import('./bare-how')).howOf(asked) : undefined;
const session = new BareSession(canvas, { at: query.get('at'), seed, ...how?.ok && how.value && { how: how.value } }, font, text => { status.value = text; });
const panel = barePanel(session);
let noteFrame: ((made: boolean) => void) | undefined;
heard(import('./bare-line').then(({ watchFrames }) => { noteFrame = watchFrames(session); }), 'Late frames are not being kept');
session.uncapped = uncapped;
let kept = '';
session.onStores = shelf => {
  const database = import('./change-db').then(({ keepChanges }) => keepChanges(shelf, words => { kept = words; session.markDirty(); }, () => session.changesMoved()));
  shelf.waitFor(database);
  heard(database, 'Changes are not being saved');
};
const viewAsked = query.get('view') ?? query.get('cells');
const controls = bareControls(session, canvas, query, viewAsked ? (await import('../session/bare/view-words')).viewWords(viewAsked) : undefined);
Object.assign(globalThis, { almagestPlace: () => barePlace(session) });
let hands: import('./bare-hands').BareHands | undefined, fetching: Promise<void> | undefined;
let title: ReturnType<typeof import('./bare-title').bareTitle> | undefined;

/** Nothing of the steering is fetched before the first picture. */
function fetchHands() {
  if (fetching || session.flat?.numbers.firstMs == null) return;
  fetching = import('./bare-hands').then(({ bareHands }) => { hands = bareHands(session, canvas, controls, () => !!title?.digicam.outside); });
  heard(fetching, 'The controls could not be loaded');
}
let lookFetched = false;
function fetchLook() {
  if (lookFetched || !viewByName(selectedView(session))?.onBare && !controls.beside.value && !limiting(session.viewing)) return;
  lookFetched = true;
  heard(import('../session/bare/look').then(({ BareLook }) => { session.look = new BareLook(session); session.markDirty(); }), 'The views could not be loaded');
}
async function steer() {
  fetchHands();
  await fetching;
  return hands?.steer;
}
async function open() {
  if (!navigator.gpu) throw Error('WebGPU is unavailable');
  // Before the first picture is handed to the screen: each carries its number.
  if (query.get('stamp') === '1') Object.assign(window, { screenStamp: (await import('./screen-stamp.dev')).stampScreen(canvas.getContext('webgpu')!) });
  if (query.has('time')) session.clock.now = read(query.get('time')!);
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
  });
  if (how && !how.ok) { status.value = how.error.why; return; }
  await session.gpu.connect();
}
controls.button('Menu', () => { title?.enter(); });
const saved = import('./bare-world').then(({ openBareWorld }) => openBareWorld(session, query, store, next => { location.assign('?' + next); }));
heard(saved, 'The saves could not be loaded');
const titled = Promise.all([import('./bare-title'), saved]).then(([{ bareTitle }, world]) => {
  title = bareTitle(canvas, query, store, world);
  if (startsOutside) title.open();
});
heard(titled, 'The title screen could not be loaded');
// The door of agents, loaded when one asks (ui/bare-agent.ts).
window.almagest = {
  get ready() { return !!session.flat?.answer; },
  console: { entries: [] },
  run: async line => JSON.stringify(await window.almagest!.ask(line.split(' '))),
  ask: async (words, signal, waits?: { turn?(): Promise<void> }) => {
    signal?.throwIfAborted();
    await saved;
    return (await import('../ui/bare-agent')).askBare(session, words, steer, waits);
  },
};
heard(open().catch((error: unknown) => { status.value = String(error); throw error; }), 'The universe could not open');
