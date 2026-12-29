/** The whole interface with a real session, real controls and real history, and no graphics, page or canvas. */
import { deflateSync } from 'node:zlib';
import { RendererSession, defaultSessionState } from '../../../src/session/renderer-session';
import { StarSystemHost } from '../../../src/session/star-system';
import { FramePerformanceMonitor } from '../../../src/photometric/perf-monitor';
import { makeDefaultDebugConfig } from '../../../src/session/defaults';
import { UniverseClock } from '../../../src/universe/clock';
import { MergerTimeline } from '../../../src/photometric/sim/merger-time';
import { findScenario } from '../../../src/photometric/presets';
import { bindCamera } from '../../../src/core/camera-state';
import { createSchema } from '../../../src/ui/schema';
import { createHistory } from '../../../src/ui/history';
import { Engine } from '../../../src/ui/engine';
import { Digicam, type Outside } from '../../../src/ui/digicam';
import { Dots } from '../../../src/ui/screen';
import { paint } from '../../../src/ui/paint';
import { stepFlyCamera, type FlyInputState } from '../../../src/core/camera';

export function fakeSession(id = 'spiral', w = 1440, h = 900): RendererSession {
  const renderer = { bodies: null, ready: true, getStructureAnchors: () => [], getHierarchy: () => ({ maxLevel: 4, setRuntimeConfig() {} }), complete: async () => {}, filmFetched: async () => {}, isGpuQueueSaturated: () => true, telemetry: {}, filmReading: '', splatBuffers: null, gpu: {} };
  const s = Object.assign(Object.create(RendererSession.prototype), defaultSessionState(w, h, id), {
    renderer, debug: makeDefaultDebugConfig(), perfMonitor: new FramePerformanceMonitor(60), clock: new UniverseClock(), merger: new MergerTimeline(), activeScenario: findScenario(id), scenarioSky: {}, qualityTier: 'desktop_96k',
    paramsEpoch: 1, dirty: true, timelinePlaying: false, interactiveScrub: false, scrubSettleTimer: null, lastTelemetry: null }) as RendererSession;
  Object.assign(s, { starSystem: new StarSystemHost(s) });
  s.customBands = [...s.obs.bandIds];
  if (!s.camera.deviceId) bindCamera(s.camera, s.params, s.obs);
  return s;
}
export const NONE: FlyInputState = { forward: 0, right: 0, up: 0, roll: 0, yawDeltaRad: 0, pitchDeltaRad: 0 };
export function rig(w = 720, h = 450, id = 'spiral') {
  const kept = new Map<string, string>(), session = fakeSession(id), engine = new Engine(session), changed = () => engine.changed();
  const controls = createSchema(session, { syncModeUi: changed, applyPreset: x => session.applyPreset(x), runSurprise: () => engine.surprise(), togglePointerLock() {}, switchCameraMode: m => engine.setMode(m), setExperiment() {} } as Parameters<typeof createSchema>[1]);
  const history = createHistory(session, controls, changed, null, { save: () => engine.extra(), load: x => engine.putExtra(x as ReturnType<Engine['extra']>) });
  engine.connect(controls, history);
  const clock = { now: 0 }, sounds: string[] = []; let next = 1;
  const out: Outside = { store: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); } }, sound: s => { sounds.push(s); }, copy: async () => true, download() {}, openFile() {}, keepPicture: async () => next++, dropPicture() {}, exportScene: () => true, lockPointer() {} };
  const m = new Digicam(out, () => clock.now), dots = new Dots(w, h);
  const draw = () => paint(dots, m);
  /** Time goes on with these held. */
  const run = (seconds: number, keys: Partial<FlyInputState> = {}, dt = 1 / 30) => {
    for (let t = 0; t < seconds; t += dt) { const i = engine.tick(dt, { ...NONE, ...keys }); if (session.camera.mode === 'fly') stepFlyCamera(session.camera, i, dt, [], session.flightFrames()); clock.now += dt * 1000; m.tick(); if (engine.wantsPicture) engine.captured(async () => new Blob(['x'])); }
  };
  const press = (id: string) => { const z = draw().zones.find(x => x.id === id); if (!z) throw Error(`No ${id} among ${draw().zones.map(x => x.id).join(' ')}`); z.act(); };
  /** A key or button goes down and up, and what it asks for is done. */
  let step = 0;
  const hold = (key: string) => { const l = key.split('&'), go = () => { const s = m.hands.one(step += 9); for (const id of s.struck) if (id !== 'pick' && id !== 'centre') m.act(id); }; for (const k of l) { m.hands.say({ at: step, kind: 'down', input: k }); go(); } for (const k of l.reverse()) { m.hands.say({ at: step, kind: 'up', input: k }); go(); } };
  return { hold, session, engine, m, dots, draw, run, press, clock, kept, sounds, history };
}
/** The field over a grey ground, as a PNG: what the canvas would show. */
export function png(d: Dots, ground = [46, 50, 58], k = 2): Buffer {
  const W = d.w * k, H = d.h * k, raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = d.data[Math.floor(y / k) * d.w + Math.floor(x / k)]!, a = (c >>> 24) / 255;
    for (let i = 0; i < 3; i++) raw[y * (W * 3 + 1) + 1 + x * 3 + i] = Math.round(((c >> (8 * i)) & 255) * a + ground[i]! * (1 - a));
  }
  const crc = (b: Buffer) => { let c = ~0; for (const v of b) { c ^= v; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const part = (t: string, b: Buffer) => { const x = Buffer.concat([Buffer.from(t), b]), o = Buffer.alloc(8 + x.length); o.writeUInt32BE(b.length); x.copy(o, 4); o.writeUInt32BE(crc(x), 4 + x.length); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}
