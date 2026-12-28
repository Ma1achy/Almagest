import { keepWork } from '../engine/run/jobs/index';
import { workStore } from './work-store';
import { recovery } from './recovery';
import { visitControls } from './visit';
import { heard, noteFault } from '../core/workers/spawn';
import { USUAL_UNIVERSE } from '../core/random/universe';
import { BareSession } from '../session/index';
import { runFrameLoop } from '../session/flight/frame-loop';
import { read } from '../universe/time/clock';
import { attempt } from '../core/result';
import { readLeft } from '../ui/saving/left';
import { pictureMode } from './picture-mode';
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
session.uncapped = uncapped;
let kept = '';
session.onStores = shelf => {
  const database = import('./change-db').then(({ keepChanges }) => keepChanges(shelf, words => { kept = words; session.markDirty(); }, () => session.changesMoved()));
  shelf.waitFor(database);
  heard(database, 'Changes are not being saved');
};
Object.assign(globalThis, { almagestPlace: () => barePlace(session) });
let title: ReturnType<typeof import('./title').bareTitle> | undefined;
const visit = visitControls(session, canvas, query, () => !!title?.digicam.outside, () => { title?.enter(); });

async function open() {
  if (!navigator.gpu) { status.value = 'WebGPU is unavailable'; return; }
  if (query.get('stamp') === '1') Object.assign(window, { screenStamp: (await import('./measure/capture/screen-stamp.dev')).stampScreen(canvas.getContext('webgpu')!) });
  if (!startsOutside) await visit.enter();
  const ticks = query.get('time');
  if (ticks !== null) {
    const time = read(ticks);
    if (!time.ok) { status.value = time.error.message; return; }
    session.clock.now = time.value;
  }
  runFrameLoop(session, canvas, now => {
    if (title && !title.digicam.outside) visit.show();
    visit.frame(now);
    title?.frame(now);
    session.look?.frame(now);
    const frame = session.frame(Math.round(canvas.clientWidth * devicePixelRatio), Math.round(canvas.clientHeight * devicePixelRatio));
    visit.drawn(!!frame);
    const flat = session.flat;
    if (flat?.numbers.error) status.value = 'Not in yet. ' + flat.numbers.error;
    else if (kept) status.value = kept;
    else if (frame) status.value = frame.held ? 'Making the galaxy' : flat?.answer?.reading.eye.address ?? '';
  }, undefined, () => performance.now());
  if (how && !how.ok) { status.value = how.error.why; return; }
  await session.gpu.connect();
}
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
  run: async line => (await import('../ui/agent/console-answer.dev')).consoleAnswer(await window.almagest!.ask(line.trim().split(/\s+/))),
  ask: async (words, signal, waits?: { turn?(): Promise<void> }) => {
    signal?.throwIfAborted();
    await saved;
    await visit.enter();
    return (await import('../ui/agent/serve.dev')).askBare(session, words, visit.steer, waits);
  },
};
open().catch((error: unknown) => { status.value = String(error); noteFault('The universe could not open', String(error)); });
