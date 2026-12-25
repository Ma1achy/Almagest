import { expect, it } from 'vitest';
import { cameraEye, cameraFocalPx, cameraRotationMatrix } from '../../../src/core/camera';
import { rig } from './rig';
import { fromSaved, placeHash, readHash, readPlace, toSaved, writePlace } from '../../../src/names/place';
import { snapshotViewportState } from '../../../src/photometric/export';

type Rig = ReturnType<typeof rig>;
/** Everything that decides what is seen. */
function seen({ engine: known, session }: Rig) {
  // The place in its own frame is the engine's own affair; a test may look.
  const engine = known as typeof known & Record<'here' | 'frames', never> as unknown as Omit<typeof known, never> & { here(): { offset: number[] }; frames: { known: unknown[] } };
  const c = session.camera, v = engine.view();
  return {
    eye: [...cameraEye(c)], here: engine.system ? [...engine.here().offset] : [], rows: [...cameraRotationMatrix(c)], focal: cameraFocalPx(v) * (v.digitalZoom ?? 1), lens: c.focalLength_mm, crop: c.framingCrop, zoom: c.mode === 'fly' ? 0 : c.zoom, digital: c.digitalZoom ?? 1,
    pivot: c.mode === 'fly' ? [] : [...c.panGal], far: c.mode === 'fly' ? 0 : c.orbitDistance, mode: engine.mode, camera: c.mode ?? 'orbit', about: engine.about?.id ?? null, scene: session.activeScenario.id, seed: session.params.seed, name: engine.name(),
    clock: String(session.clock.now), system: !!engine.system, bands: [...session.obs.bandIds], frames: engine.frames.known.length,
  };
}
function differences(a: unknown, b: unknown, at = ''): string[] {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) ? [] : [`${at}: ${a} -> ${b}`];
  if (a && b && typeof a === 'object' && typeof b === 'object') return Object.keys(a).flatMap(k => differences(a[k as never], b[k as never], at + '.' + k));
  return a === b ? [] : [`${at}: ${String(a)} -> ${String(b)}`];
}
const CASES: Record<string, (r: Rig) => void> = {
  'orbit outside': r => { r.engine.look(130, 40); r.engine.approach(.4); },
  'orbit, slid aside': r => { r.engine.look(80, 60, true); r.engine.look(-90, 20); },
  'orbit, longer lens': r => { r.engine.zoom(.7); r.engine.look(50, 10); },
  'flying outside': r => { r.engine.setMode('fly'); r.engine.look(90, -30); r.run(2, { forward: 1, right: .3 }); r.engine.halt(); },
  'flying inside': r => { r.engine.setMode('fly'); r.session.camera.flyPos = [.31, -.22, .01]; r.engine.look(200, 15); },
  'flying, rolled': r => { r.engine.setMode('fly'); r.session.camera.freeZeroGFly = true; r.engine.look(90, -30); r.run(1, { roll: 1 }); r.engine.halt(); },
  'still moving': r => { r.engine.setMode('fly'); r.run(2, { forward: 1 }); },
  'a new galaxy': r => { r.engine.surprise(); r.engine.look(75, 5); },
  'the system, round a world': r => { r.engine.loadScene('two-suns'); r.engine.look(60, 20); },
  'the system, flying': r => { r.engine.loadScene('two-suns'); r.engine.setMode('fly'); r.engine.look(60, 20); },
  'the system, on foot': r => { r.engine.loadScene('two-suns'); r.engine.land(); r.engine.look(60, 0); },
};
const angle = (a: number[], b: number[]) => { let most = 0; for (const k of [0, 3, 6]) { const d = a[k]! * b[k]! + a[k + 1]! * b[k + 1]! + a[k + 2]! * b[k + 2]!, x = Math.hypot(a[k]! - b[k]!, a[k + 1]! - b[k + 1]!, a[k + 2]! - b[k + 2]!); most = Math.max(most, d > 0 ? x : 2); } return most; };
for (const id of ['spiral', 'antennae_merger', 'barred']) for (const [name, go] of Object.entries(CASES)) for (const size of ['whole', 'core', 'link'] as const) it(`${id}: ${name}, ${size}`, () => {
  const r = rig(720, 450, id); r.m.attach(r.engine); go(r); if (name !== 'still moving') r.run(3);
  const was = seen(r), v = r.engine.view(), focal = was.focal as number, saved = r.engine.saved();
  const rec = fromSaved(saved, r.session.activeScenario.id, { fov: 360 / Math.PI * Math.atan(v.height / 2 / focal), about: r.engine.about?.id })!;
  const got = size === 'link' ? readHash('look: https://x.y/' + placeHash(rec))! : readPlace(writePlace(rec, size))!;
  const later = rig(720, 450, 'spiral'); later.m.attach(later.engine);
  const now = { ...snapshotViewportState({ version: 'galaxy-jepa-s0-v4', params: later.session.params, camera: later.session.camera, obs: later.session.obs }, null).scene, camera: structuredClone(later.session.camera) } as never;
  const back = toSaved(got.record, now);
  later.m.openPicture({ ...back, name: saved.name, when: 0 }); for (let n = 0; n < 40 && (later.engine.trip || !n); n++) later.run(.5);
  const is = seen(later), out: string[] = [];
  if (size === 'whole') out.push(...differences(was, is));
  else {
    const a = (was.here.length ? was.here : was.eye) as number[], b = (is.here.length ? is.here : is.eye) as number[], far = Math.hypot(...a.map((x, i) => x - (b[i] ?? 0)));
    if (!(far < 1e-8 * Math.max(1, Math.hypot(...a)))) out.push(`eye off by ${far} of ${Math.hypot(...a)}`);
    const turn = angle(was.rows as number[], is.rows as number[]) * focal; if (!(turn < .1)) out.push(`turned by ${turn} pixels`);
    if (Math.abs((is.focal as number) / focal - 1) > 1e-6) out.push(`lens ${focal} -> ${is.focal}`);
    for (const k of ['mode', 'camera', 'about', 'seed', 'clock', 'system'] as const) if (was[k] !== is[k]) out.push(`${k}: ${String(was[k])} -> ${String(is[k])}`);
    if (was.pivot.length) { const p = Math.hypot(...(was.pivot as number[]).map((x, i) => x - ((is.pivot as number[])[i] ?? 9))); if (p > 1e-5) out.push(`pivot off by ${p}`); }
  }
  expect(out).toEqual([]);
});

it.each(['the system, round a world', 'the system, flying'])('a ball that the system does not have changes nothing: %s', name => {
  const r = rig(720, 450, 'spiral'); r.m.attach(r.engine); CASES[name]!(r); r.run(3);
  const now = { ...snapshotViewportState({ version: 'galaxy-jepa-s0-v4', params: r.session.params, camera: r.session.camera, obs: r.session.obs }, null).scene, camera: structuredClone(r.session.camera) } as never, { about: _, ...plain } = r.engine.saved();
  const open = (size: 'whole' | 'core', about?: string) => {
    const back = toSaved(readPlace(writePlace(fromSaved(plain, r.session.activeScenario.id, about === undefined ? {} : { about })!, size))!.record, now); expect(back.about).toBe(about);
    const later = rig(720, 450, 'spiral'); later.m.attach(later.engine); expect(later.engine.restore({ ...back, name: 'x', when: 0 })).toBe(true); later.run(1); return seen(later);
  };
  for (const size of ['whole', 'core'] as const) { const without = open(size); expect(without.system).toBe(true); for (const about of ['no-such-ball', '', '__proto__']) expect(open(size, about)).toEqual(without); }
});
