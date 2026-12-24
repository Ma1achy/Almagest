import { setFocalLength, optics } from '../rosse-core/optical-zoom';
import { filmCamera } from '../photometric/film/camera';
import { CAMERA_RESPONSE_SEC, orbitDragScreenDelta, panOrbitScreenDelta, screenPointToGalaxyTarget3D, startGoToPoint3D,
  zoomOrbitAtScreenPoint, type CameraControlMode, type FlyInputState } from '../rosse-core/camera';
import { NO_FLY_INPUT, type RendererSession } from '../session/renderer-session';

export function installCameraControls(session: RendererSession, canvas: HTMLCanvasElement, actions: {
  syncModeUi(): void;
  toggleAllGui(): void;
  toggleHelp(): void;
  setAllGuiVisible(visible: boolean): void;
  setInspectorOpen(open: boolean, focus: boolean): void;
  switchCameraMode(mode: CameraControlMode): void;
  runSurprise(): void;
  presenting(): boolean;
}) {
  const {camera, renderer} = session;
  function view() {
    const id = session.obs.filmDevice;
    return id && id !== 'telescope' ? filmCamera(camera,id,session.obs.filmCrop,session.obs.filmPresentation) : camera;
  }
  function pan(dx: number,dy: number) {
    const c = view();
    panOrbitScreenDelta(c,dx,dy);
    camera.panGal = c.panGal;
  }
  function dolly(...args: [number,number,number,ReturnType<typeof renderer.getStructureAnchors>]) {
    const c = view();
    const lens = optics(camera,session.obs);
    // Orbit zoom moves the camera; only fly mode zooms the lens. The focal
    // length stays on its Observe control, so a pinch never changes the field.
    if (lens.adjustable && camera.mode === 'fly') {
      setFocalLength(camera,session.obs,lens.resolve(lens.focal*args[0]));
      return;
    }
    zoomOrbitAtScreenPoint(c,...args);
    if (c !== camera) {
      camera.panGal = c.panGal;
      if (camera.orbitDistance && c.orbitDistance) camera.zoom *= camera.orbitDistance/c.orbitDistance;
      camera.orbitDistance = c.orbitDistance;
    }
  }
  const {syncModeUi, toggleAllGui, toggleHelp, setAllGuiVisible, setInspectorOpen, switchCameraMode, runSurprise} = actions;
  const markDirty = () => session.markDirty();
  const viewportRoot = document.getElementById('viewport-root') as HTMLDivElement;
  const panel = document.getElementById('imgui-hud') as HTMLElement;
  const help = document.getElementById('help-dialog') as HTMLDialogElement;
  let justLockedIgnoreEvents = 0;
  const togglePointerLock = (): void => {
    if (camera.mode !== 'fly') switchCameraMode('fly');
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock();
    } else {
      justLockedIgnoreEvents = 2;
      canvas.requestPointerLock?.();
    }
  };
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) {
      justLockedIgnoreEvents = 2;
    }
    syncModeUi();
  });

  const keysDown = new Set<string>();
  let fTap = false;
  let dragging = false;
  let pendingLogDolly = 0;
  let cursor: [number,number] = [0,0];
  let dragButton = 0;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let accumYawRad = 0;
  let accumPitchRad = 0;
  let presentationTap: {id: number; x: number; y: number} | null = null;
  // Active touch points. One finger orbits through the mouse path; two fingers
  // pinch-zoom about their midpoint and pan with it.
  const touches = new Map<number, {x: number; y: number}>();
  let pinch: {dist: number; mx: number; my: number} | null = null;
  const pinchState = () => {
    const [a, b] = [...touches.values()] as [{x: number; y: number}, {x: number; y: number}];
    return {dist: Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1), mx: 0.5 * (a.x + b.x), my: 0.5 * (a.y + b.y)};
  };
  const releaseTouch = (e: PointerEvent) => {
    if (!touches.delete(e.pointerId)) return;
    pinch = touches.size >= 2 ? pinchState() : null;
    const rest = [...touches.values()][0];
    if (rest) {
      // Hand the drag to the remaining finger without a jump.
      dragging = true;
      dragButton = 0;
      lastMouseX = rest.x;
      lastMouseY = rest.y;
    }
  };

  // Every size has planes of its own. While the window is being dragged the picture is stretched; the last size is drawn.
  let settling: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener('resize', () => {
    clearTimeout(settling);
    settling = setTimeout(() => {
      camera.width = Math.max(256, window.innerWidth);
      camera.height = Math.max(256, window.innerHeight);
      markDirty();
    }, 120);
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    pendingLogDolly = 0;
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, {x: e.clientX, y: e.clientY});
      if (touches.size >= 2) {
        pinch = pinchState();
        presentationTap = null;
      }
    }
    if (actions.presenting() && e.pointerType === 'touch') {
      presentationTap = {id: e.pointerId, x: e.clientX, y: e.clientY};
    }
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    ) {
      document.activeElement.blur();
    }
    dragging = true;
    dragButton = e.button;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  });

  window.addEventListener('pointerup', (e) => {
    dragging = false;
    releaseTouch(e);
    if (presentationTap?.id !== e.pointerId) return;
    const {x, y} = presentationTap;
    presentationTap = null;
    if (actions.presenting() && Math.hypot(e.clientX - x, e.clientY - y) < 8) toggleAllGui();
  });

  canvas.addEventListener('pointercancel', (e) => {
    presentationTap = null;
    dragging = false;
    releaseTouch(e);
  });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.set(e.pointerId, {x: e.clientX, y: e.clientY});
      if (touches.size >= 2 && pinch) {
        const next = pinchState();
        const rect = canvas.getBoundingClientRect();
        const sx = camera.width / Math.max(rect.width, 1);
        const sy = camera.height / Math.max(rect.height, 1);
        const scale = next.dist / pinch.dist;
        if (camera.mode === 'fly' && !optics(camera,session.obs).adjustable) {
          const nextSpeed = Math.min(Math.max((camera.flySpeed ?? 1.8) * scale, 0.001), 50.0);
          camera.flySpeed = Number(nextSpeed.toFixed(4));
        } else {
          if (camera.mode !== 'fly') pan((next.mx - pinch.mx) * sx, (next.my - pinch.my) * sy);
          dolly(scale, (next.mx - rect.left) * sx, (next.my - rect.top) * sy, renderer.getStructureAnchors());
        }
        pinch = next;
        presentationTap = null;
        markDirty();
        return;
      }
    }
    const isLocked = document.pointerLockElement === canvas;
    if (camera.mode === 'fly') {
      if (isLocked || dragging) {
        if (isLocked && justLockedIgnoreEvents > 0) {
          justLockedIgnoreEvents--;
          lastMouseX = e.clientX;
          lastMouseY = e.clientY;
          return;
        }
        const rawDx = isLocked ? e.movementX : e.clientX - lastMouseX;
        const rawDy = isLocked ? e.movementY : e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        // Clamp synthetic macOS cursor-warp spikes so pointer-lock never whips orientation!
        const dx = Math.min(Math.max(rawDx, -140), 140);
        const dy = Math.min(Math.max(rawDy, -140), 140);
        const sens = 0.0024;
        accumYawRad += dx * sens;
        accumPitchRad += dy * sens;
        markDirty();
      }
      return;
    }

    if (!dragging) return;
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;

    if (e.shiftKey || dragButton === 1 || dragButton === 2) {
      pan(dx, dy);
    } else {
      orbitDragScreenDelta(camera, dx, dy);
    }
    markDirty();
  });

  let lastPointerPx = 0.5 * canvas.clientWidth;
  let lastPointerPy = 0.5 * canvas.clientHeight;
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    lastPointerPx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * camera.width;
    lastPointerPy = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * camera.height;
  });

  canvas.addEventListener('dblclick', (e) => {
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * camera.width;
    const py = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * camera.height;
    const target3D = screenPointToGalaxyTarget3D(view(), px, py, renderer.getStructureAnchors());
    if (camera.mode === 'fly' || e.shiftKey) {
      startGoToPoint3D(camera, target3D);
      syncModeUi();
    } else {
      camera.panGal = target3D;
      dolly(1.65, camera.width/2, camera.height/2, renderer.getStructureAnchors());
    }
    markDirty();
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const multiplier = e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? rect.height :
        e.deltaMode === WheelEvent.DOM_DELTA_LINE ? parseFloat(getComputedStyle(canvas).fontSize) : 1;
      // macOS turns Shift + mouse wheel into horizontal scroll.
      const delta = (e.deltaY || e.deltaX) * multiplier;
      const lens = optics(camera,session.obs);
      // Scroll: orbit moves the camera, fly sets the speed (Shift is held to
      // descend, so it still sets the speed). Option: lens focal length.
      // Hold F (frequency): observing wavelength. Ctrl is a trackpad pinch and
      // zooms like a touch pinch.
      if (keysDown.has('KeyF')) {
        fTap = false;
        session.applyContinuousWavelength(session.obs.bandWavelengthsUm[1] * Math.exp(-delta * 0.0008));
        syncModeUi();
      } else if (e.altKey) {
        if (lens.adjustable) setFocalLength(camera,session.obs,lens.resolve(lens.focal*Math.exp(-delta*0.00145)));
      } else if (camera.mode === 'fly' && !(e.ctrlKey && lens.adjustable)) {
        const nextSpeed = Math.min(Math.max((camera.flySpeed ?? 1.8) * Math.exp(-delta * 0.00138), 0.001), 50.0);
        camera.flySpeed = Number(nextSpeed.toFixed(4));
      } else {
        cursor = [((e.clientX - rect.left) / Math.max(rect.width, 1)) * camera.width,
          ((e.clientY - rect.top) / Math.max(rect.height, 1)) * camera.height];
        pendingLogDolly -= delta * 0.00145;
      }
      markDirty();
    },
    { passive: false },
  );

  const isTypingInInput = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target.isContentEditable;
  };

  window.addEventListener('keydown', (e) => {
    if (isTypingInInput(e.target)) return;
    const code = e.code;
    if (e.key === '?' && !e.repeat) {
      toggleHelp();
      return;
    }
    if (help.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && actions.presenting()) {
      toggleAllGui();
      return;
    }
    if (code === 'Space' && e.target instanceof HTMLButtonElement) return;
    if (code === 'KeyH' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.shiftKey) {
        if (viewportRoot.classList.contains('ui-cinema-hidden')) {
          setAllGuiVisible(true);
          setInspectorOpen(true, true);
        } else {
          setInspectorOpen(panel.hidden, true);
        }
      } else {
        toggleAllGui();
      }
      return;
    }
    if (code === 'KeyF') {
      // Tap F switches orbit/fly on release; hold F and scroll to sweep the
      // observing frequency without switching.
      if (!e.repeat) fTap = true;
      keysDown.add(code);
      return;
    }
    if (code === 'Backquote' && camera.mode === 'fly') {
      togglePointerLock();
      return;
    }
    if (code === 'KeyG' && !e.metaKey && !e.ctrlKey) {
      const target3D = screenPointToGalaxyTarget3D(
        camera,
        lastPointerPx,
        lastPointerPy,
        renderer.getStructureAnchors(),
      );
      startGoToPoint3D(camera, target3D);
      syncModeUi();
      markDirty();
      return;
    }
    if (code === 'KeyR' && !e.metaKey && !e.ctrlKey) {
      runSurprise();
      return;
    }
    if (
      camera.mode === 'fly' &&
      (code === 'Space' ||
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'KeyQ' ||
        code === 'KeyE')
    ) {
      e.preventDefault();
    }
    keysDown.add(code);
  });

  window.addEventListener('keyup', (e) => {
    keysDown.delete(e.code);
    if (e.code === 'KeyF' && fTap) {
      fTap = false;
      switchCameraMode((camera.mode ?? 'orbit') === 'orbit' ? 'fly' : 'orbit');
    }
  });

  window.addEventListener('blur', () => {
    keysDown.clear();
    fTap = false;
    dragging = false;
  });

  function readInput(dtSec: number): FlyInputState {
    const flying = camera.mode === 'fly';
    if (flying && !optics(camera,session.obs).adjustable) pendingLogDolly = 0;
    if (pendingLogDolly) {
      // Integrate wheel impulses in log distance. Reuse the flight
      // response time and finish once residual motion is subpixel.
      const residual = pendingLogDolly * Math.exp(-dtSec / CAMERA_RESPONSE_SEC);
      const next = Math.abs(residual)*Math.max(camera.width,camera.height) < 0.5 ? 0 : residual;
      dolly(Math.exp(pendingLogDolly-next),...cursor,renderer.getStructureAnchors());
      pendingLogDolly = next;
      markDirty();
    }
    const flyInput: FlyInputState = flying
      ? {
          forward: (keysDown.has('KeyW') ? 1 : 0) - (keysDown.has('KeyS') ? 1 : 0),
          right: (keysDown.has('KeyD') ? 1 : 0) - (keysDown.has('KeyA') ? 1 : 0),
          up:
            (keysDown.has('Space') ? 1 : 0) -
            (keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') ? 1 : 0),
          roll: (keysDown.has('KeyE') ? 1 : 0) - (keysDown.has('KeyQ') ? 1 : 0),
          yawDeltaRad: accumYawRad,
          pitchDeltaRad: accumPitchRad,
        }
      : NO_FLY_INPUT;
    if (flying) {
      accumYawRad = 0;
      accumPitchRad = 0;
    }

    return flyInput;
  }
  return {togglePointerLock, readInput};
}
