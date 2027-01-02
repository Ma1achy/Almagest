import { keepWork } from '../engine/run/memory/held';
import { ENGINE_EVENT, type EngineNews } from '../engine/render/gpu/recovery/state';
import { recordBuild } from '../core/runtime/build';
import { linkedStore } from './storage/work/link';
import { recovery } from './storage/recovery';
import { asksForTools, visitControls } from './visit';
import { heard, noteFault } from '../core/workers/spawn';
import { mark } from '../core/tape/start';
import { thisIsThePage } from '../core/workers/page-thread';
import { BareSession } from '../session/index';
import { runFrameLoop } from '../session/flight/frame-loop';
import { read, type Moment } from '../universe/time/clock';
import { timeLimitWords } from '../universe/time/limit-words';
import { NONE } from '../universe/common';
import { attempt, succeeded } from '../core/result';
import { arrivesHome, FIRST_PLACE, openingSaves, saveFor, worldDestination, worldQuery } from './destination';
import { pictureMode } from './picture/mode';
import { firstLightWaiting } from '../engine/render/frame/light-readiness';
import { barePlace } from './place-reading';
import { installJobPort } from '../session/workers/job-port';
import { pageReader } from '../session/workers/page-reader';
import { keepOffCatalogue } from '../universe/catalogue/access';
import { supplyCatalogue } from '../universe/catalogue/read';

mark('first script');
thisIsThePage();
installJobPort('page');
supplyCatalogue(pageReader());
keepOffCatalogue(() => { noteFault('The page searches the catalogue itself and stands still meanwhile', Error().stack); });
const canvas = document.querySelector('canvas')!, status = document.querySelector('output')!;
const storage = attempt(() => localStorage, cause => ({ kind: 'no storage', cause } as const));
if (!storage.ok) noteFault('This browser cannot keep your settings', String(storage.error.cause));
const store = storage.ok ? storage.value : undefined;
if (recordBuild()) keepWork(linkedStore());
const linked = /^#(?:save|at)=/.test(location.hash) ? await import('../names/picture/doors/codec').then(({ readDoorLink }) => readDoorLink(location.hash)) : undefined;
const door = linked?.ok ? linked.value.save : undefined;
const startsOutside = !location.search && !door;
// source: OURS, a link names its own place, so the place that was left last does not come with it
const asked = location.search || (door ? '?' : '');
const { shelf, fault } = openingSaves(asked, store);
if (fault) noteFault('The list of saves could not be read', fault.kind);
const opens = worldQuery(asked, shelf), isAgain = location.search && !door && (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';
const query = isAgain && !asksForTools(opens, false) ? (await import('./again')).placeAgain(opens, openingSaves('', store).shelf.left) : opens;
const eyeText = query.get('eye'), eyes = eyeText ? await import('./flight/eye') : undefined;
const { uncapped, lightView } = pictureMode(query);
const destination = door ? succeeded((await import('./picture/door')).pictureDestination(door)) : worldDestination(query, shelf);
const time = read(door ? String(door.moment) : query.get('time') ?? '0');
if (!destination.ok) status.value = destination.error.why;
else if (!time.ok) status.value = time.error.message;
else launch(destination.value, time.value);

// source: OURS, as long as the road of a typed address may take
const HOME_WITHIN_S = 60;

function launch(place: import('../session/workers/address').Destination, time: Moment) {
  const session = new BareSession(canvas, { ...place, time, ...eyeText && { goal: undefined } }, text => { status.value = text; }, recovery(store));
  const visibility = (hidden: boolean) => {
    session.control(hidden ? 'hidden' : 'visible');
  };
  document.addEventListener('visibilitychange', () => visibility(document.hidden));
  window.addEventListener('pagehide', () => visibility(true));
  window.addEventListener('pageshow', () => visibility(document.hidden));
  window.addEventListener('memorypressure', () => session.control('pressure'));
  visibility(document.hidden);
  session.uncapped = uncapped;
  session.debug.system = lightView;
  const waitingForLight = firstLightWaiting(session);
  if (!startsOutside && waitingForLight) status.value = waitingForLight;
  const savedHeader = saveFor(query, shelf), slot = savedHeader?.id ?? 0;
  session.saveOf = () => slot;
  session.saveName = () => savedHeader?.name;
  const eye = eyes?.readEye(eyeText);
  if (eye) eyes?.holdEye(session, eye);
  let kept = linked && !linked.ok ? linked.error.message : '';
  session.onStores = shelf => {
    const database = import('./storage/changes').then(({ keepChanges }) => keepChanges(shelf, words => { kept = words; session.markDirty(); }, () => session.changesMoved()));
    shelf.waitFor(database);
    heard(database, 'Changes are not being saved');
  };
  Object.assign(globalThis, { almagestPlace: () => barePlace(session) });
  let title: ReturnType<typeof import('./title').bareTitle> | undefined;
  let saved: Promise<void> | undefined;
  const loadTitle = () => saved ??= Promise.all([import('./title'), import('./world'), import('./picture/door')]).then(([{ bareTitle }, { openBareWorld }, { connectPictures }]) => {
    const go = (next: string) => { location.assign('?' + next); };
    const world = openBareWorld(session, query, store, go, eye);
    title = bareTitle(canvas, store, world, connectPictures(session, go, store), session);
    if (startsOutside) title.open();
  });
  const showTitle = () => { if (!saved) heard(loadTitle(), 'The title screen could not be loaded'); };
  window.addEventListener(ENGINE_EVENT, event => {
    if ((event as CustomEvent<EngineNews>).detail.state === 'stopped') showTitle();
  });
  const visit = visitControls(session, canvas, query, () => !!title?.digicam.outside, () => {
    heard(loadTitle().then(() => { title?.enter(); }), 'The title screen could not be opened');
  });
  type Visits = ReturnType<typeof import('./flight/addressed-visit').addressedVisit>;
  const visits = () => import('./flight/addressed-visit').then(({ addressedVisit }) => addressedVisit(session, visit.steer));
  Object.assign(globalThis, { almagestVisit: {
    view: async (name: string) => (await visits()).view(name),
    go: async (request: Parameters<Visits['go']>[0]) => (await visits()).go(request),
  } });

  let isHome = !arrivesHome(query) || !!eye || !!door;
  // source: OURS, a page that flies home has its flight at hand when the first picture stands
  if (!isHome) heard(visits(), 'The flight home could not be loaded');
  const goHome = async () => {
    await visit.steer();
    if (session.camera.goToFlight) return;
    mark('first place asked');
    const askedMs = performance.now();
    const went = await (await visits()).go({ address: FIRST_PLACE, flags: {}, withinS: HOME_WITHIN_S, arrive: true });
    mark('first place reached');
    if (went.ok) for (const [what, ms] of Object.entries(went.value.waitedMs)) mark('first place, ' + what + ' known', askedMs + ms);
    else noteFault('The first place could not be opened', went.error.message);
  };

  // source: OURS, the law of the cosmos comes after the first picture: a date that has no light is told by the frame worker until then
  let datedAt: typeof import('../universe/time/now').litNowAt | undefined, dates: Promise<void> | undefined;
  const readDates = () => { if (!dates) heard(dates = import('../universe/time/now').then(({ litNowAt }) => { datedAt = litNowAt; session.markDirty(); }), 'The limits of the clock could not be loaded'); };

  async function open() {
    if (!navigator.gpu) { showTitle(); status.value = 'WebGPU is unavailable'; return; }
    if (query.get('stamp') === '1') Object.assign(window, { screenStamp: (await import('./measure/capture/screen-stamp.dev')).stampScreen(canvas.getContext('webgpu')!) });
    // source: MEASURED, the built page with its tools (2 January 2027, 16aab81079), 458 ms from the first script to the frame worker and the adapter, for the panels of the tools were loaded before either was asked
    session.openPlace();
    const connected = session.gpu.connect();
    heard(connected, 'The chip could not be opened');
    if (!startsOutside) await visit.enter();
    runFrameLoop(session, canvas, now => {
      if (title && !title.digicam.outside) visit.show();
      visit.frame(now);
      title?.frame(now);
      session.look?.frame(now);
      const frame = session.frame(Math.round(canvas.clientWidth * devicePixelRatio), Math.round(canvas.clientHeight * devicePixelRatio));
      visit.drawn(!!frame);
      if (!isHome && session.flat?.numbers.firstMs != null) {
        isHome = true;
        heard(goHome(), 'The first place could not be opened');
      }
      const flat = session.flat, answer = flat?.answer;
      if (frame || flat?.numbers.error) { showTitle(); readDates(); }
      const epoch = datedAt?.(place.how ?? NONE, session.clock.now);
      const openingLight = firstLightWaiting(session);
      if (epoch && !epoch.ok) status.value = timeLimitWords(epoch.error);
      else if (answer?.galaxyTime && !answer.galaxyTime.ok && answer.reading.eye.address === session.address) {
        status.value = answer.galaxyTime.error.kind === 'merged' ? 'This galaxy has merged, so its last position is kept.' :
          'This galaxy has no place at this time, so its last position is kept.';
      }
      else if (session.startFault) status.value = session.startFault;
      else if (flat?.numbers.error) status.value = flat.numbers.error;
      else if (openingLight && !title?.digicam.outside) status.value = openingLight;
      else if (session.findingStart) status.value = 'Finding the opening galaxy';
      else if (kept) status.value = kept;
      else if (session.unreached) status.value = session.unreached.says;
      else if (frame) status.value = frame.held ? 'Making the galaxy' : answer?.reading.eye.address ?? '';
    }, undefined, () => performance.now());
    await connected;
    if (door) {
      await session.whenOpened();
      const restored = await (await import('./picture/door')).restorePicture(session, door);
      if (!restored.ok) session.notice(restored.error.message);
      else if (linked?.ok && linked.value.missing.length) session.notice('Opened with missing parts: ' + linked.value.missing.join(', '));
    }
  }
  if (asksForTools(query)) window.almagest = {
    get ready() { return !!session.flat?.answer; },
    console: { entries: [] },
    run: async line => (await import('../ui/agent/console-answer.dev')).consoleAnswer(await window.almagest!.ask(line.trim().split(/\s+/))),
    ask: async (words, signal, waits?: import('../ui/agent/settled').Waits) => {
      signal?.throwIfAborted();
      await loadTitle();
      await visit.enter();
      return (await import('../ui/agent/serve.dev')).askBare(session, words, visit.steer, waits);
    },
  };
  open().catch((error: unknown) => { showTitle(); status.value = String(error); noteFault('The universe could not open', String(error)); });
}
