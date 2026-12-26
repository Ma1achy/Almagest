// Page-side helpers (octree harness).
const v = window.__galaxyViewer, r = window.__galaxyRenderer;
const d = r.dustVolume ?? r.resources?.dustVolume;
const dev = r.device, Q = dev.queue;
const log = (...a) => console.log('LOG', ...a.map(x => typeof x === 'string' ? x : JSON.stringify(x)));
dev.addEventListener('uncapturederror', e => console.error('GPUERR', e.error.message));
v.setGuiVisible?.(false);
if (!window.__draw) { window.__draw = r.render.bind(r); r.render = () => v.getState().lastTelemetry; }
const draw = window.__draw;
const idle = () => Q.onSubmittedWorkDone();
const mp = await import(args.motionUrl ?? '/tests/motion-paths.ts');
const scen = await import(args.scenUrl ?? '/src/app/bench/scenarios.ts');
const canvas = document.querySelector('#galaxy-canvas');
const W = args.W ?? (args.inPage ? canvas.width : 1512), H = args.H ?? (args.inPage ? canvas.height : 945);
const copy = document.createElement('canvas');
const ctx2 = copy.getContext('2d', { willReadFrequently: true });
function grab() {
  copy.width = canvas.width; copy.height = canvas.height;
  ctx2.drawImage(canvas, 0, 0);
  return ctx2.getImageData(0, 0, copy.width, copy.height).data;
}
async function scene(id, survey) {
  const s = scen.SCENES.find(s => s.id === id) ?? { id, preset: id.startsWith('antennae') ? 'antennae_merger' : /^merger_|-[AB]$/.test(id) ? id.replace(/-[AB]$/, '') : 'milky_way', path: id };
  v.setPreset(s.preset);
  if (s.placements) v.setParams({ placements: mp.placements });
  if (survey) v.setSurveyPreset(survey);
  v.setObs({ freezeDetectorNoise: true, autoExposure: false, motionBlurStrength: 0 });
  const st = v.getState();
  v.setCamera(mp.origin(s.path, st.params));
  const camera = structuredClone(v.getState().camera);
  Object.assign(camera, { width: W, height: H });
  const flight = mp.trajectory(s.path, camera).map(f => Object.assign(structuredClone(f.pose), { width: W, height: H }));
  return { params: structuredClone(v.getState().params), obs: structuredClone(v.getState().obs), camera, flight, s };
}
const frame = (st, pose, obs) => draw(st.params, pose, obs ?? st.obs, false, false, false, undefined, undefined, false, null, true);
async function settle(st, pose, n = 6) {
  for (let i = 0; i < n; i++) { const f = frame(st, pose); await idle(); if (i >= 1 && !f?.hierarchy?.spawnsThisFrame) break; }
}
// The session's own refining test (renderer-session.ts frame()): LOD spawns, the dust mean, star budget / fade-in.
const refining = t => !t || t.hierarchy?.spawnsThisFrame > 0 || Boolean(t.dustAccumulating) || Boolean(t.starfield?.budgetExhausted) || Boolean(t.starfield?.fadingIn);
// Hold a pose until the vt tree is built, nothing refines for 3 frames in a row and the march mean has 16 frames;
// then draw once more and grab in the same task (the canvas's current texture, before it is presented).
let lastHold = null;
async function hold(st, pose) {
  frame(st, pose); await idle();
  await d?.whenBuilt?.();
  let calm = 0, i = 0;
  for (; i < 400; i++) {
    const t = frame(st, pose); await idle();
    calm = refining(t) || window.__vtReady === false ? 0 : calm + 1;
    if (i > 24 && calm >= 3 && (d?.accFrames === undefined || d.accFrames >= 16)) break;
  }
  lastHold = { frames: i, calm, acc: d?.accFrames ?? null };
  await idle();
}
function frameAndGrab(st, pose) { frame(st, pose); return grab(); }
async function send(name, arr) {
  if (!sinkUrl) {
    const u8 = arr instanceof Uint8Array ? arr : new Uint8Array(arr.buffer ?? arr);
    let b = ''; for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    if (await window.__hbSink(name, btoa(b)) !== 'ok') throw Error('sink ' + name);
    return;
  }
  const res = await fetch(sinkUrl + name, { method: 'POST', body: arr });
  if (await res.text() !== 'ok') throw Error('sink ' + name);
}
