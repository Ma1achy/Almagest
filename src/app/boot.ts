import { mark } from '../core/start';
import { keepChanges } from './change-db';
import { keepWork } from '../engine/work';
import { browserShelf } from '../engine/shelf';
import { liveView } from '../engine/view-choice';
import { barePanel, pictureMode } from './bare-picture';
import { showInspection } from './inspection';
import { isMobile } from '../core/browser';
import { AutoSize } from '../ui/auto-size';
import { heard as said } from '../core/spawn';
import { Fade } from './fade';
import { installFaults } from './debug-faults';
import type { Interface } from './interface';
import { runFrameLoop } from '../session/frame-loop';
import { logMessage } from '../core/messages';
import { buildName } from '../core/build';
import { ensureParamDefaults, makeDefaultObs } from '../session/defaults';
import { NO_FLY_INPUT, RendererSession, defaultSessionState } from '../session/renderer-session';
import { cameraViewKey, defaultCamera } from '../core/camera';
import { instrumentFor } from '../engine/camera/camera-state';
import { layOver, renderDebugOverlay } from './debug-overlay';
import { screenRay, type OctreeDebug } from '../engine/debug-overlay';
import { INITIAL_SCENARIO } from '../engine/config/initial-scenario';
import { allowReload, keepState, takeState } from '../engine/gpu/recovery';
import { installViewerApi } from './viewer-api';
import { installBenchmark } from '../ui/benchmark';
import { capture } from '../ui/capture';
import { exposureLimits } from '../engine/camera/observe/exposure';
import { tellProgress } from './progress';
import { shaders } from '../engine/gpu/pipelines';
import { ahead } from '../engine/film/halation';
import { Engine } from '../ui/engine';
import { Overlay } from '../ui/overlay';
import { Instruments } from './instruments';
import { onFilm } from '../ui/film-parts';
import { createHistory, readLink } from '../ui/history';
import { duration } from '../ui/say';
import { createSchema } from '../ui/schema';
import { readHash } from '../names/place';

/** Starts the engine and joins the interface to it. */
export async function boot(ui: Interface): Promise<void> {
  mark('modules ready');
  keepWork(browserShelf());
  const {digicam, glass} = ui;
  glass.auto = new AutoSize(() => isMobile() ? 1 : devicePixelRatio || 1);
  tellProgress({ step: 'load', done: 1, of: 1 });
  ahead.fetch = (name, quiet) => ui.files.named(name, quiet);
  // The bar is for the start alone. After the first true picture nothing tells of a wait: the picture before stays until the next is there.
  let standing = false;
  shaders.hear = () => tellProgress({ step: 'prepare', done: shaders.made, of: shaders.asked });
  const heard = (tel: { held?: boolean; stands?: boolean; coarse?: boolean }) => {
    if (!standing && !tel.held && (tel.coarse || tel.stands)) {
      standing = true;
      shaders.hear = undefined;
      digicam.stands();
      digicam.reveal();
      glass.ask();
    }
    // A file that failed for a film no longer in the camera is nobody's concern.
    if (standing && !tel.held && !digicam.opening && digicam.wait.forget()) { digicam.console.clearAction('retry-file'); digicam.touch(); glass.ask(); }
  };
  const canvas = document.getElementById('galaxy-canvas') as HTMLCanvasElement;
  const overlayCanvas = document.getElementById('debug-overlay') as HTMLCanvasElement;
  // A view's own picture, beside the lines: a canvas keeps the first way it was drawn on.
  const viewCanvas = document.getElementById('view-picture') as HTMLCanvasElement;
  // The octree view's cursor (camera pixels), for its content / footprint level readout.
  let octreeCursor: [number, number] | null = null;
  const octreeDebug = (): OctreeDebug | null => {
    if (!debugCfg.showOctree) return null;
    const ch = debugCfg.octreeChannel;
    let cursor: OctreeDebug['cursor'] = null;
    if (octreeCursor && ch !== 'stars') {
      const ray = screenRay(camera, octreeCursor[0], octreeCursor[1]);
      const hit = renderer.probeOctree(ray.eye, ray.dir, ray.pix);
      cursor = { x: octreeCursor[0], y: octreeCursor[1], text: hit
        ? `content root+${hit.contentLevel} · pixel footprint root+${hit.footprintLevel} · ${hit.distance.toFixed(2)} u`
        : 'no content on this ray' };
    }
    const tree = renderer.getDebugOctree(ch);
    return tree ? { ...tree, cursor } : null;
  };

  // A page that reloaded to recover its graphics device continues the same view.
  const recovered = takeState();
  const opened = recovered ?? window.location.hash;
  const fromHash = readLink(opened, message => logMessage(message, 'warning'));
  // ?scenario=<id> opens another scenario's first frame, e.g. the former spiral default.
  const scenarioId = new URLSearchParams(location.search).get('scenario') ?? INITIAL_SCENARIO;
  const session = await RendererSession.create(canvas, () => {
    if (!fromHash) {
      return defaultSessionState(...glass.pictureSize(), scenarioId);
    }
    return {
      params: ensureParamDefaults(fromHash.params),
      camera: {
        ...defaultCamera(...glass.pictureSize()),
        ...fromHash.camera,
        width: glass.pictureSize()[0],
        height: glass.pictureSize()[1],
      },
      obs: { ...makeDefaultObs(), ...fromHash.obs },
    };
  }, fromHash ? undefined : scenarioId, pictureMode(new URLSearchParams(location.search)));
  const showBare = barePanel(session);
  const { renderer, camera, debug: debugCfg } = session;
  canvas.addEventListener('pointermove', e => {
    if (renderer.bare || !debugCfg.showOctree) return;
    const r = canvas.getBoundingClientRect();
    session.markDirty();
    octreeCursor = [(e.clientX - r.left) * camera.width / r.width, (e.clientY - r.top) * camera.height / r.height];
  });
  canvas.addEventListener('pointerleave', () => { if (octreeCursor) session.markDirty(); octreeCursor = null; });
  window.__galaxyRenderer = renderer;
  installFaults(renderer);
  addEventListener('almagest:dust-field-ready', () => session.markDirty());
  addEventListener('almagest:vt-ready', () => session.markDirty());

  const engine = new Engine(session);
  engine.observes = new URLSearchParams(location.search).get('observe') === '1';
  engine.guides = new URLSearchParams(location.search).get('guide') === '1';
  engine.all = new URLSearchParams(location.search).get('all') === '1';
  session.senses = new URLSearchParams(location.search).get('senses') === '1';
  const changed = () => engine.changed();
  const schema = createSchema(session, {
    applyPreset: id => session.applyPreset(id),
    runSurprise: () => engine.surprise(),
    togglePointerLock: () => digicam.out.lockPointer(),
    switchCameraMode: mode => engine.setMode(mode),
  });
  const history = createHistory(session, schema, changed, fromHash, engine);
  engine.connect(schema, history);
  keepChanges(session.changeShelf, words => { digicam.tell(words, 'amber', 8000); }, () => { session.changesMoved(); changed(); });
  if (fromHash?.extra) engine.putExtra(fromHash.extra as ReturnType<Engine['extra']>);

  const setGuiVisible = (visible: boolean) => { if (digicam.hidden === visible) digicam.act('hide'); glass.ask(); };
  installViewerApi(session, digicam, {syncModeUi: changed, applyPreset: id => engine.loadScene(id), runSurprise: () => engine.surprise(), setAllGuiVisible: setGuiVisible, switchCameraMode: mode => engine.setMode(mode)});
  digicam.out.benchmark = installBenchmark(session, canvas, digicam, () => glass.ask(), () => keepState(history.hash()));
  // The developer's numbers (docs/controls.md). Hidden, they count nothing.
  const tools = new Instruments(session, engine, buildName()), overlay = new Overlay(document.getElementById('viewport-root')!, () => tools.read(digicam.tools.stages, digicam.tools.graph), () => glass.grid());
  digicam.instruments = tools;
  digicam.console.meta.graphics = () => {
    const i = renderer.gpu.adapter?.info;
    return [i?.vendor, i?.architecture, i?.device, i?.description].filter(Boolean).join(', ') || 'Unknown';
  };
  digicam.out.numbers = t => { if (t.on) tools.numbers.open(); else tools.numbers.close(); overlay.show(t.on); };
  digicam.out.report = () => tools.copy();
  digicam.out.record = () => { if (tools.recording) return false; tools.record(60, () => { digicam.console.info('Recording saved', { tone: 'green' }); glass.ask(); }); return true; };
  digicam.attach(engine);
  // A short link holds the place alone (names/place.ts); the settings stay as they are here.
  const goTo = (hash: string) => { const at = readHash(hash); if (!at || !engine.restore(engine.fromPlace(at.record))) digicam.tell('This link holds no place', 'amber'); else if (at.missing.includes('settings')) digicam.tell('Its settings were changed; the link does not hold them', 'amber', 8000); glass.ask(); };
  // ?place=<name> opens a place that stands in no list (ui/by-name.ts), or any scene by its id.
  const asked = new URLSearchParams(location.search), wanted = asked.get('place');
  if (opened.startsWith('#at=')) goTo(opened);
  else if (wanted && !fromHash) engine.loadScene(wanted);
  // With no place in the address one begins in the menu. `?menu=0` leaves it out, for tools.
  else if (!opened && !renderer.bare && !['place', 'scenario', 'record', 'measure'].some(k => asked.has(k)) && asked.get('menu') !== '0' && digicam.menu) {
    digicam.menu.begin();
    digicam.opened();
    mark('menu');
  }
  engine.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  glass.ask();
  // WebKit gives a page no adapter after its device is lost: reload once, keeping
  // the view and the picture, then only when asked. A running benchmark reloads itself with its checkpoint.
  renderer.gpu.onAdapterGone = asked => {
    if (!asked && (window.__galaxyBenchmark?.running || !allowReload())) return false;
    keepState(history.hash());
    renderer.picture.save();
    location.reload();
    return true;
  };
  addEventListener('hashchange', () => { if (location.hash.startsWith('#at=')) goTo(location.hash); else if (location.hash.startsWith('#state=') && location.hash !== opened) { digicam.menu?.leave(); history.open(location.hash); glass.ask(); } });

  // Each pass is timed only while its numbers are on screen, during the benchmark, or with ?profile=1.
  if (new URLSearchParams(location.search).get('profile') === '1') renderer.setProfiling('url', true);
  if (new URLSearchParams(location.search).get('measure') === 'live') said(import('./measure/live').then(({startLive}) => startLive(() => renderer.device)), 'The live measurement did not start');

  const minute = new URLSearchParams(location.search).get('record');
  if (minute !== null) said(import('./record').then(({ record, offerFile }) => record(renderer, Math.min(600, Number(minute) || 60), offerFile)), 'The recording did not start');

  let lastFrameTime = performance.now(), view = '', readAt = 0, reading = false;
  const readExposure = (now: number) => {
    // The exposure is read back only while the camera is in the hand.
    if (renderer.bare || digicam.mode !== 'camera' || !digicam.awake || reading || now - readAt < 400) return;
    readAt = now;
    const show = (text: string) => { if (text !== digicam.exposure) { digicam.exposure = text; digicam.touch(); glass.ask(); } };
    if (onFilm(session)) { const n = renderer.filmMetered; digicam.camera?.metered(n && { f: n[0], seconds: n[1] }); return show(renderer.filmReading ?? ''); }
    if (!session.obs.exposureProgram) { digicam.camera?.metered(null); return show(''); }
    reading = true;
    // Shorter than the body can: a grey filter of whole stops is in front of the lens.
    const least = exposureLimits(instrumentFor(session.obs)).min, grey = (t: number) => instrumentFor(session.obs).lens && t < .99 * least ? Math.ceil(Math.log2(least / t) - .01) : 0;
    void renderer.readExposurePlan().then(([t, n, , iso, count]) => { digicam.camera?.metered({ f: n, seconds: t * 2 ** grey(t), iso, count }); show([(count > 1 ? Math.round(count) + ' × ' : '') + duration(t * 2 ** grey(t)) + (grey(t) ? ' ND ' + grey(t) : ''), 'f/' + n.toFixed(1), ['ideal_space', 'alexa65'].includes(instrumentFor(session.obs).presetId) ? 'ISO ' + Math.round(iso) : ''].filter(Boolean).join('  ')); })
      .catch(() => {}).finally(() => { reading = false; });
  };
  const fade = new Fade(canvas, () => session.markDirty(), () => !!engine.trip);
  digicam.out.hold = then => fade.hold(then); digicam.out.drop = () => fade.drop();
  digicam.out.drawn = () => { const k = session.telemetry?.renderScale; return k ? { size: [Math.floor(camera.width * k), Math.floor(camera.height * k)], less: renderer.gpu.smaller } : null; };
  digicam.out.again = () => { renderer.gpu.fullAgain(); digicam.touch(); glass.ask(); };
  digicam.out.peek = then => fade.peek(then); digicam.out.small = () => fade.small ?? undefined;
  let flight: { frame(nowMs: number, drawn: boolean): void } | undefined;
  let inspection: (() => void) | null = null;
  digicam.out.inspection = reading => {
    if (!reading && !inspection) return;
    inspection = reading && showInspection(viewCanvas, reading);
    if (inspection) { viewCanvas.width = camera.width; viewCanvas.height = camera.height; viewCanvas.hidden = false; inspection(); }
    else session.markDirty();
  };
  const tick = (now: number) => {
    const dtSec = Math.max(0, (now - lastFrameTime) * 0.001);
    lastFrameTime = now;
    // The hands in steps of their own, then what goes by itself.
    engine.given = NO_FLY_INPUT; glass.read(now);
    if (!digicam.running && !digicam.opening) engine.pass(dtSec);
    if (session.advance(dtSec, engine.given, true)) digicam.touch();
    const picture = engine.wantsPicture ? session.pictureFrame(now, engine.askedAt(now)) : null;
    const tel = picture ? picture.tel : engine.previews.busy && !session.dirty ? null : session.frame(now);
    if (tel) {
      showBare();
      heard(tel);
      if (!tel.held) engine.previews.drawn(canvas);
      const view = liveView(session);
      viewCanvas.hidden = (!view || !!view.flat) && !inspection;
      if (inspection) inspection();
      else if (view && !tel.held) void import('../ui/view-picture').then(m => m.paintView(engine, viewCanvas, fill => layOver(overlayCanvas, session, octreeDebug, fill))).catch(error => console.error(error));
      renderDebugOverlay(overlayCanvas, session, octreeDebug);
      if (picture?.keep) { const view = engine.saved(); engine.captured(capture(session, canvas, tel, view), view); }
      if (!tel.held) fade.drawn(tel.coarse, session.paramsEpoch, camera);
    }
    // At rest with nothing on its way: this is the picture, whatever the engine calls it.
    else if ((!standing || digicam.opening === 'shut') && session.lastTelemetry && !session.lastTelemetry.held && !session.lastTelemetry.waiting && !session.wantsFrame(now)) heard({ stands: true });
    readExposure(now);
    // The view shown, whatever the size of the picture; what is drawn over a new picture follows it.
    const shown = session.shownCamera ?? camera;
    const key = [cameraViewKey({ ...shown, width: 1000, height: 1000 }), shown.digitalZoom, shown.width / shown.height].join('/');
    glass.follow(key !== view || !!tel && !tel.held && (engine.mapped || !!digicam.mapPick));
    view = key;
    glass.suit(now, key, !!tel && !tel.held, session.atRest(now), !fade.busy && !picture && !engine.previews.busy && !engine.trip);
    glass.settle();
    if (tel && !session.scriptedRafActive) flight?.frame(now, !tel.held);
    return tel;
  };
  const bench = () => import('./workbench.dev').then(m => { const made = m.workbench(session, ui, engine, canvas, tick); flight = made; return made; });
  if (import.meta.hot) said(Promise.all([bench(), import('../../tools/page/workbench-live')]).then(([made, m]) => m.live(session, made)), 'Development tools did not start');
  else if (['workbench', 'fault', 'uncapped'].some(name => new URLSearchParams(location.search).has(name))) said(bench(), 'The tools did not start');
  else {
    const first = (e: KeyboardEvent) => {
      if (!e.altKey || e.code !== 'KeyK' || e.repeat || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      window.removeEventListener('keydown', first, true);
      said(bench().then(made => made.keep()), 'The tools did not start');
    };
    window.addEventListener('keydown', first, true);
  }
  runFrameLoop(session, canvas, now => { if (!session.scriptedRafActive) tick(now); }, () => digicam.settings.frames);
}
