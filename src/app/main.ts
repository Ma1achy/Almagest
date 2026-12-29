import { keepWork } from '../engine/run/jobs/index';
import { ENGINE_EVENT, type EngineNews } from '../engine/render/gpu/recovery/state';
import { workStore } from './work-store';
import { recovery } from './recovery';
import { visitControls } from './visit';
import { heard, noteFault } from '../core/workers/spawn';
import { BareSession } from '../session/index';
import { runFrameLoop } from '../session/flight/frame-loop';
import { read, type Moment } from '../universe/time/clock';
import { litNowAt, timeLimitWords } from '../universe/time/now';
import { NONE } from '../universe/common';
import { attempt } from '../core/result';
import { holdEye, readEye } from './flight/eye';
import { openingSaves, saveFor, worldDestination, worldQuery } from './destination';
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
const { shelf, fault } = openingSaves(location.search, store);
if (fault) noteFault('The list of saves could not be read', fault.kind);
const query = worldQuery(location.search, shelf);
const { font, uncapped } = pictureMode(query);
const destination = worldDestination(query, shelf), time = read(query.get('time') ?? '0');
if (!destination.ok) status.value = destination.error.why;
else if (!time.ok) status.value = time.error.message;
else launch(destination.value, time.value);

function launch(place: import('../session/workers/address').Destination, time: Moment) {
  const session = new BareSession(canvas, { ...place, time }, font, text => { status.value = text; }, recovery(store));
  session.uncapped = uncapped;
  const slot = saveFor(query, shelf)?.id ?? 0;
  session.saveOf = () => slot;
  const eye = readEye(query.get('eye'));
  if (eye) holdEye(session, eye);
  let kept = '';
  session.onStores = shelf => {
    const database = import('./change-db').then(({ keepChanges }) => keepChanges(shelf, words => { kept = words; session.markDirty(); }, () => session.changesMoved()));
    shelf.waitFor(database);
    heard(database, 'Changes are not being saved');
  };
  Object.assign(globalThis, { almagestPlace: () => barePlace(session) });
  let title: ReturnType<typeof import('./title').bareTitle> | undefined;
  let saved: Promise<void> | undefined;
  const loadTitle = () => saved ??= Promise.all([import('./title'), import('./world')]).then(([{ bareTitle }, { openBareWorld }]) => {
    const world = openBareWorld(session, query, store, next => { location.assign('?' + next); }, eye);
    title = bareTitle(canvas, store, world);
    if (startsOutside) title.open();
  });
  const showTitle = () => { if (!saved) heard(loadTitle(), 'The title screen could not be loaded'); };
  window.addEventListener(ENGINE_EVENT, event => {
    if ((event as CustomEvent<EngineNews>).detail.state === 'stopped') showTitle();
  });
  const visit = visitControls(session, canvas, query, () => !!title?.digicam.outside, () => {
    heard(loadTitle().then(() => { title?.enter(); }), 'The title screen could not be opened');
  });

  async function open() {
    if (!navigator.gpu) { showTitle(); status.value = 'WebGPU is unavailable'; return; }
    if (query.get('stamp') === '1') Object.assign(window, { screenStamp: (await import('./measure/capture/screen-stamp.dev')).stampScreen(canvas.getContext('webgpu')!) });
    if (!startsOutside) await visit.enter();
    runFrameLoop(session, canvas, now => {
      if (title && !title.digicam.outside) visit.show();
      visit.frame(now);
      title?.frame(now);
      session.look?.frame(now);
      const frame = session.frame(Math.round(canvas.clientWidth * devicePixelRatio), Math.round(canvas.clientHeight * devicePixelRatio));
      visit.drawn(!!frame);
      const flat = session.flat;
      if (frame || flat?.numbers.error) showTitle();
      const epoch = litNowAt(place.how ?? NONE, session.clock.now);
      if (!epoch.ok) status.value = timeLimitWords(epoch.error);
      else if (flat?.answer?.reading.eye.address === session.address && flat.answer.galaxyTime && !flat.answer.galaxyTime.ok) {
        status.value = flat.answer.galaxyTime.error.kind === 'merged' ? 'This galaxy has merged, so its last position is kept.' :
          'This galaxy has no place at this time, so its last position is kept.';
      }
      else if (flat?.numbers.error) status.value = 'Not in yet. ' + flat.numbers.error;
      else if (kept) status.value = kept;
      else if (frame) status.value = frame.held ? 'Making the galaxy' : flat?.answer?.reading.eye.address ?? '';
    }, undefined, () => performance.now());
    await session.gpu.connect();
  }
  window.almagest = {
    get ready() { return !!session.flat?.answer; },
    console: { entries: [] },
    run: async line => (await import('../ui/agent/console-answer.dev')).consoleAnswer(await window.almagest!.ask(line.trim().split(/\s+/))),
    ask: async (words, signal, waits?: { turn?(): Promise<void> }) => {
      signal?.throwIfAborted();
      await loadTitle();
      await visit.enter();
      return (await import('../ui/agent/serve.dev')).askBare(session, words, visit.steer, waits);
    },
  };
  open().catch((error: unknown) => { showTitle(); status.value = String(error); noteFault('The universe could not open', String(error)); });
}
