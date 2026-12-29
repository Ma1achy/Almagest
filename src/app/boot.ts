import { installFaults } from './debug-faults';
import type { Interface } from './interface';
import { runFrameLoop } from '../session/frame-loop';
import { showStatus } from '../status-banner';
import { ensureParamDefaults, makeDefaultObs } from '../session/defaults';
import { NO_FLY_INPUT, RendererSession, defaultSessionState } from '../session/renderer-session';
import { cameraViewKey, defaultCamera } from '../core/camera';
import { instrumentFor } from '../core/camera-state';
import { renderDebugOverlay, screenRay, type OctreeDebug } from '../photometric/debug-overlay';
import { exportSplatsToDotSplat, exportSplatsToPly } from '../photometric/export';
import { INITIAL_SCENARIO } from '../photometric/generated/config';
import { allowReload, keepState, takeState } from '../photometric/gpu/recovery';
import { installViewerApi } from './viewer-api';
import { installBenchmark } from '../ui/benchmark';
import { capture } from '../ui/capture';
import { exposureLimits } from '../photometric/observe/exposure';
import { tellProgress } from '../progress';
import { shaders } from '../photometric/gpu/pipelines';
import { ahead } from '../photometric/film/halation';
import { downloadBlob } from '../ui/download';
import { Engine } from '../ui/engine';
import { onFilm } from '../ui/film-parts';
import { besideLink, createHistory, readLink } from '../ui/history';
import { duration } from '../ui/say';
import { createSchema } from '../ui/schema';

/** Starts the engine and joins the interface to it. */
export async function boot(ui: Interface): Promise<void> {
  const {digicam, glass} = ui;
  tellProgress({ step: 'load', done: 1, of: 1 });
  ahead.fetch = (name, quiet) => ui.files.named(name, quiet);
  // The bar is for the start alone. After the first true picture nothing tells of a wait: the picture before stays until the next is there.
  let standing = false;
  shaders.hear = () => tellProgress({ step: 'prepare', done: shaders.made, of: shaders.asked });
  const heard = (tel: { held?: boolean; stands?: boolean }) => {
    if (!standing && tel.stands) { standing = true; shaders.hear = undefined; digicam.wait.stands(); digicam.waited(); digicam.touch(); glass.ask(); }
    // A file that failed for a film no longer in the camera is nobody's concern.
    if (standing && !tel.held && digicam.wait.forget()) { digicam.touch(); glass.ask(); }
  };
  const canvas = document.getElementById('galaxy-canvas') as HTMLCanvasElement;
  const overlayCanvas = document.getElementById('debug-overlay') as HTMLCanvasElement;
  // The octree view's cursor (camera pixels), for its content / footprint level readout.
  let octreeCursor: [number, number] | null = null;
  canvas.addEventListener('pointermove', e => {
    if (!debugCfg.showOctree) return;
    const r = canvas.getBoundingClientRect();
    octreeCursor = [(e.clientX - r.left) * camera.width / r.width, (e.clientY - r.top) * camera.height / r.height];
  });
  canvas.addEventListener('pointerleave', () => { octreeCursor = null; });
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
    const tree = ch === 'stars' ? { nodes: [], rootLevel: 0 } : renderer.getDebugOctree(ch);
    return { ...tree, stars: ch === 'stars' ? renderer.getDebugOctreeBoxes() : [], cursor };
  };

  // A page that reloaded to recover its graphics device continues the same view.
  const recovered = takeState();
  const opened = recovered ?? window.location.hash;
  const fromHash = readLink(opened, showStatus);
  // ?scenario=<id> opens another scenario's first frame, e.g. the former spiral default.
  const scenarioId = new URLSearchParams(location.search).get('scenario') ?? INITIAL_SCENARIO;
  const session = await RendererSession.create(canvas, () => {
    if (!fromHash) {
      return defaultSessionState(Math.max(256, window.innerWidth), Math.max(256, window.innerHeight), scenarioId);
    }
    return {
      params: ensureParamDefaults(fromHash.params),
      camera: {
        ...defaultCamera(window.innerWidth, window.innerHeight),
        ...fromHash.camera,
        width: Math.max(256, window.innerWidth),
        height: Math.max(256, window.innerHeight),
      },
      obs: { ...makeDefaultObs(), ...fromHash.obs },
    };
  }, fromHash ? undefined : scenarioId);
  const { renderer, camera, debug: debugCfg } = session;
  window.__galaxyRenderer = renderer;
  installFaults(renderer);
  addEventListener('almagest:dust-field-ready', () => session.markDirty());
  addEventListener('almagest:vt-ready', () => session.markDirty());

  const engine = new Engine(session);
  const changed = () => engine.changed();
  const schema = createSchema(session, {
    applyPreset: id => session.applyPreset(id),
    runSurprise: () => engine.surprise(),
    togglePointerLock: () => digicam.out.lockPointer(),
    switchCameraMode: mode => engine.setMode(mode),
    setExperiment(key, enabled) {
      const url = new URL(location.href);
      if (enabled) url.searchParams.set(key, '1');
      else if (key === 'g2') url.searchParams.set(key, '0');
      else url.searchParams.delete(key);
      url.hash = history.hash();
      location.assign(url);
    },
  });
  const history = createHistory(session, schema, changed, fromHash, {save: () => engine.extra(), load: x => engine.putExtra(x as ReturnType<Engine['extra']>)});
  engine.connect(schema, history);
  const beside = besideLink(opened);
  if (fromHash && beside) engine.putExtra(beside as ReturnType<Engine['extra']>);

  Object.assign(digicam.out, {
    exportScene(format: 'ply' | 'splat') {
      const data = renderer.splatBuffers;
      if (!data) return false;
      downloadBlob((format === 'ply' ? exportSplatsToPly : exportSplatsToDotSplat)(data.splats, data.count), `almagest-${session.params.seed}.${format}`, 'application/octet-stream');
      return true;
    },
  });
  const setGuiVisible = (visible: boolean) => { if (digicam.hidden === visible) digicam.act('hide'); glass.ask(); };
  installViewerApi(session, digicam, {syncModeUi: changed, applyPreset: id => engine.loadScene(id), runSurprise: () => engine.surprise(), setAllGuiVisible: setGuiVisible, switchCameraMode: mode => engine.setMode(mode)});
  digicam.out.benchmark = installBenchmark(session, canvas, digicam, () => glass.ask(), () => keepState(history.hash()));
  digicam.attach(engine);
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
  addEventListener('hashchange', () => { if (location.hash.startsWith('#state=') && location.hash !== opened) { history.open(location.hash); glass.ask(); } });

  // Each pass is timed only while its numbers are on screen, during the benchmark, or with ?profile=1.
  if (new URLSearchParams(location.search).get('profile') === '1') renderer.setProfiling('url', true);
  if (new URLSearchParams(location.search).get('measure') === 'live') void import('../measure/live').then(({startLive}) => startLive(() => renderer.device));

  const minute = new URLSearchParams(location.search).get('record');
  if (minute !== null) void import('./record').then(({ record, offerFile }) => record(renderer, Math.min(600, Number(minute) || 60), offerFile));

  let lastFrameTime = performance.now(), view = '', readAt = 0, reading = false, timed = false, numbers = 0;
  const readExposure = (now: number) => {
    // The exposure is read back only while the camera is in the hand.
    if (digicam.mode !== 'camera' || !digicam.awake || reading || now - readAt < 400) return;
    readAt = now;
    const show = (text: string) => { if (text !== digicam.exposure) { digicam.exposure = text; digicam.touch(); glass.ask(); } };
    if (onFilm(session)) return show(renderer.filmReading ?? '');
    if (!session.obs.exposureProgram) return show('');
    reading = true;
    // Shorter than the body can: a grey filter of whole stops is in front of the lens.
    const least = exposureLimits(instrumentFor(session.obs)).min, grey = (t: number) => instrumentFor(session.obs).lens && t < .99 * least ? Math.ceil(Math.log2(least / t) - .01) : 0;
    void renderer.readExposurePlan().then(([t, n, , iso, count]) => show([(count > 1 ? Math.round(count) + ' × ' : '') + duration(t * 2 ** grey(t)) + (grey(t) ? ' ND ' + grey(t) : ''), 'f/' + n.toFixed(1), ['ideal_space', 'alexa65'].includes(instrumentFor(session.obs).presetId) ? 'ISO ' + Math.round(iso) : ''].filter(Boolean).join('  ')))
      .catch(() => {}).finally(() => { reading = false; });
  };
  const tick = (now: number): void => {
    if (session.scriptedRafActive) return;
    const dtSec = Math.min(Math.max((now - lastFrameTime) * 0.001, 0.001), 0.1);
    lastFrameTime = now;
    const {fast, ...keys} = glass.read(now);
    if (session.advance(dtSec, digicam.running ? NO_FLY_INPUT : engine.tick(dtSec, keys, fast))) digicam.touch();
    const tel = engine.previews.busy && !session.dirty && !engine.wantsPicture ? null : session.frame(now, engine.wantsPicture);
    if (tel) {
      heard(tel);
      if (!tel.held) engine.previews.drawn(canvas);
      renderDebugOverlay(overlayCanvas, camera, debugCfg, renderer.getDebugSnapshot(), 4.5, 0.6, octreeDebug());
      if (engine.wantsPicture) engine.captured(capture(session, canvas, tel, engine.saved()));
    }
    // At rest with nothing on its way: this is the picture, whatever the engine calls it.
    else if (!standing && session.lastTelemetry && !session.lastTelemetry.held && !session.lastTelemetry.waiting && !session.wantsFrame(now)) heard({ stands: true });
    readExposure(now);
    const page = digicam.page?.id === 'settings' && digicam.page.tab === 4;
    if (page !== timed) { timed = page; renderer.setProfiling('overlay', page); }
    if (page && now - numbers > 500) { numbers = now; digicam.touch(); }
    const key = cameraViewKey(camera);
    glass.follow(key !== view);
    view = key;
  };
  runFrameLoop(session, canvas, tick);
}
