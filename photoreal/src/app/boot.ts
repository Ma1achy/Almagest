import { installFaults } from './debug-faults';
import { runFrameLoop } from '../session/frame-loop';
import { showStatus } from '../status-banner';
import { ensureParamDefaults, makeDefaultObs } from '../session/defaults';
import { RendererSession, defaultSessionState } from '../session/renderer-session';
import { defaultCamera, type CameraControlMode } from '../rosse-core/camera';
import { renderDebugOverlay, screenRay, type OctreeDebug } from '../photometric/debug-overlay';
import { generateSurpriseGalaxy } from '../photometric/surprise';
import { INITIAL_SCENARIO } from '../photometric/generated/config';
import { installViewerApi } from './viewer-api';
import { installCameraControls } from '../ui/camera-controls';
import { createCapture } from '../ui/capture';
import { createStatus } from '../ui/status';
import { createSchema } from '../ui/schema';
import { createHistory, readLink } from '../ui/history';
import { installHeader } from '../ui/header-actions';
import { installPanel } from '../ui/panel';
import { installBenchmark } from '../ui/benchmark';
import { allowReload, keepState, takeState } from '../photometric/gpu/recovery';

export async function boot(): Promise<void> {
  const viewportRoot = document.getElementById('viewport-root') as HTMLDivElement;
  const canvas = document.getElementById('galaxy-canvas') as HTMLCanvasElement;
  const overlayCanvas = document.getElementById('debug-overlay') as HTMLCanvasElement;
  // The octree view's cursor (camera pixels), for its content / footprint level readout.
  let octreeCursor: [number, number] | null = null;
  canvas.addEventListener('pointermove', e => {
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
  const panel = document.getElementById('imgui-hud') as HTMLElement;
  const openPanel = document.getElementById('btn-open-panel') as HTMLButtonElement;
  const closePanel = document.getElementById('btn-collapse-panel') as HTMLButtonElement;
  const help = document.getElementById('help-dialog') as HTMLDialogElement;
  const statBackend = document.getElementById('stat-backend') as HTMLElement;
  const controlsHint = document.getElementById('controls-hint') as HTMLElement;
  const btnToggleGui = document.getElementById('btn-toggle-gui') as HTMLButtonElement;

  // A page that reloaded to recover its graphics device continues the same view.
  const recovered = takeState();
  const fromHash = readLink(recovered ?? window.location.hash, showStatus);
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
  const backendKind = session.backend;
  window.__galaxyRenderer = renderer;
  installFaults(renderer);

  statBackend.textContent = backendKind === 'webgpu' ? 'WebGPU' : 'Canvas 2D';
  if (backendKind !== 'webgpu') {
    showStatus('WebGPU is unavailable in this browser, so the renderer is on its Canvas 2D fallback.', 'notice');
  }
  statBackend.classList.toggle('ready', backendKind === 'webgpu');

  let viewportCapturePending = false;
  let lastHudUpdateMs = -1e9;
  const status = createStatus(session);
  const saveViewportPng = createCapture(session, canvas, overlayCanvas, viewportRoot);
  let interactivePresentation = false;
  let presentationFocus: HTMLElement | null = null;
  const setInspectorOpen = (open: boolean, moveFocus = false): void => {
    panel.hidden = !open;
    openPanel.hidden = open;
    openPanel.setAttribute('aria-expanded', String(open));
    if (moveFocus) (open ? closePanel : openPanel).focus();
  };

  const setAllGuiVisible = (visible: boolean): void => {
    interactivePresentation = false;
    viewportRoot.classList.toggle('ui-cinema-hidden', !visible);
    if (!visible && help.open) {
      help.close();
    }
  };

  setInspectorOpen(true);
  closePanel.addEventListener('click', () => setInspectorOpen(false, true));
  openPanel.addEventListener('click', () => setInspectorOpen(true, true));

  const toggleHelp = (): void => {
    if (help.open) {
      help.close();
    } else if (!viewportRoot.classList.contains('ui-cinema-hidden')) {
      help.showModal();
    }
  };
  document.getElementById('btn-help')?.addEventListener('click', toggleHelp);

  const toggleAllGui = (): void => {
    const currentlyHidden = viewportRoot.classList.contains('ui-cinema-hidden');
    if (currentlyHidden) {
      setAllGuiVisible(true);
      if (presentationFocus?.getClientRects().length) presentationFocus.focus({preventScroll: true});
      presentationFocus = null;
    } else {
      presentationFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setAllGuiVisible(false);
      interactivePresentation = true;
    }
  };

  addEventListener('rosse:dust-field-ready', () => session.markDirty());
  addEventListener('rosse:vt-ready', () => session.markDirty());

  const syncModeUi = () => {
    session.markDirty();
    const isFly = camera.mode === 'fly';
    const isLocked = document.pointerLockElement === canvas;
    canvas.classList.toggle('fly-cursor', isFly);
    controlsHint.textContent = isFly
      ? `${isLocked ? 'Pointer locked.' : 'Drag to look around.'} Use WASD to fly, Space or Shift to move up or down, and Q or E to roll. Scroll to change speed, Option-scroll to zoom the lens, hold F and scroll to change the observing wavelength.`
      : 'Drag to orbit. Right-drag or Shift-drag to pan. Scroll or pinch to move closer, Option-scroll to zoom the lens, hold F and scroll to change the observing wavelength, or double-click to set the orbit centre.';
    if (!session.hasTimeline() || (!session.params.mergerActive && !session.obs.enableLensedSource)) session.timelinePlaying = false;
    status.updateDebugLegend();
    refresh();
    lastHudUpdateMs = -Infinity;
  };
  const switchCameraMode = (targetMode: CameraControlMode): void => {
    const cur = camera.mode ?? 'orbit';
    if (cur === targetMode) return;
    if (targetMode !== 'fly' && document.pointerLockElement === canvas) {
      document.exitPointerLock();
    }
    session.setCameraMode(targetMode);
    syncModeUi();
  };
  btnToggleGui.addEventListener('click', toggleAllGui);
  function afterPreset() {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    syncModeUi();
  }
  function applyPreset(id: string) {
    session.applyPreset(id);
    afterPreset();
  }
  function runSurprise() {
    const {params, camera, obsPatch, baseScenario} = generateSurpriseGalaxy();
    session.applyScenarioSpec(params, camera, obsPatch, baseScenario.id);
    afterPreset();
  }
  const actions = {syncModeUi, applyPreset, runSurprise, setAllGuiVisible, switchCameraMode};
  const input = installCameraControls(session, canvas, {
    ...actions, toggleHelp, toggleAllGui, setInspectorOpen, presenting: () => interactivePresentation,
    runSurprise: () => history.edit(runSurprise),
    switchCameraMode: mode => history.edit(() => switchCameraMode(mode)),
  });
  const schema = createSchema(session, {
    ...actions, togglePointerLock: input.togglePointerLock,
    setExperiment(key, enabled) {
      const url = new URL(location.href);
      if (enabled) url.searchParams.set(key, '1');
      else if (key === 'g2') url.searchParams.set(key, '0');
      else url.searchParams.delete(key);
      url.hash = history.hash();
      location.assign(url);
    },
  });
  const history = createHistory(session, schema, syncModeUi, fromHash);
  const {refresh, updateTime, updateCamera} = installPanel(session, schema, history, syncModeUi);
  installHeader(session, history, () => {
    // Wait for the converged scene (the brick tree builds asynchronously),
    // then save the next frame, which is a converged snapshot.
    void renderer.complete().then(() => {
      viewportCapturePending = true;
      session.markDirty();
    });
  });
  installViewerApi(session, viewportRoot, actions);
  installBenchmark(session, canvas, viewportRoot, setAllGuiVisible, () => keepState(history.hash()));
  // WebKit gives a page no adapter after its device is lost: reload once, keeping
  // the view and the picture, then only when asked. A running benchmark reloads itself with its checkpoint.
  renderer.gpu.onAdapterGone = asked => {
    if (!asked && (window.__galaxyBenchmark?.running || !allowReload())) return false;
    keepState(history.hash());
    renderer.picture.save();
    location.reload();
    return true;
  };
  if (recovered) showStatus('The page reloaded to recover the graphics device.', 'notice');
  syncModeUi();

  // Per-pass GPU timestamps only while the Performance panel is on screen,
  // during the benchmark, or with ?profile=1 (cache audit #15).
  const performancePanel = document.getElementById('performance-panel') as HTMLElement;
  if (new URLSearchParams(location.search).get('profile') === '1') renderer.setProfiling('url', true);
  const syncProfiling = () => renderer.setProfiling('overlay', !performancePanel.hidden && !panel.hidden &&
    !viewportRoot.classList.contains('ui-cinema-hidden'));
  const watch = new MutationObserver(syncProfiling);
  for (const node of [performancePanel, panel]) watch.observe(node, {attributes: true, attributeFilter: ['hidden']});
  watch.observe(viewportRoot, {attributes: true, attributeFilter: ['class']});
  syncProfiling();
  if (new URLSearchParams(location.search).get('measure') === 'live') void import('../measure/live').then(({startLive}) => startLive(() => renderer.device));

  const minute = new URLSearchParams(location.search).get('record');
  if (minute !== null) void import('./record').then(({ record, offerFile }) => record(renderer, Math.min(600, Number(minute) || 60), offerFile));

  let lastFrameTime = performance.now();
  const tick = (now: number): void => {
    if (session.scriptedRafActive) {
      return;
    }
    const dtSec = Math.min(Math.max((now - lastFrameTime) * 0.001, 0.001), 0.1);
    lastFrameTime = now;

    if (session.advance(dtSec, input.readInput(dtSec))) updateTime();
    const tel = session.frame(now, viewportCapturePending);
    if (tel) {
      renderDebugOverlay(
        overlayCanvas,
        camera,
        debugCfg,
        renderer.getDebugSnapshot(),
        4.5,
        0.6,
        octreeDebug(),
      );

      if (viewportCapturePending) {
        viewportCapturePending = false;
        try {
          saveViewportPng(tel);
        } catch (error) {
          console.warn('Viewport PNG could not be saved', error);
        }
      }

      // Throttle HUD DOM text & sparkline updates to ~7 Hz (140 ms) so UI layout never steals frame budget
      updateCamera();
      if (now - lastHudUpdateMs >= 140 || lastHudUpdateMs < 0) {
        lastHudUpdateMs = now;
        status.update(tel);
      }
    }
  };
  runFrameLoop(session, canvas, tick);
}
