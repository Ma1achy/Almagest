import { expect, it } from 'vitest';
import { cameraEye, cameraFocalPx, cameraRotationMatrix } from '../../../src/core/camera';
import type { SavedView } from '../../../src/ui/engine';
import { rig } from './rig';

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
const AWAY: Record<string, (r: Rig) => void> = {
  'turned away': r => { r.engine.look(-210, 70); r.engine.approach(-.6); r.engine.zoom(.3); },
  'in another scene': r => { r.engine.surprise(); r.engine.setMode('fly'); r.engine.look(40, 0); },
  'in the system': r => { r.engine.loadScene('two-suns'); r.engine.look(15, 0); },
  'on a flight': r => { r.engine.loadScene('two-suns'); r.engine.go(r.engine.targets().at(-1)!.id); r.run(.3); },
  'with the map out': r => { r.engine.openMap(); r.run(.4); },
};
const PRESETS = process.env.RESTORE_PRESETS?.split(',') ?? ['spiral', 'antennae_merger'];
it('keeps the place of the frame that was drawn, not of the press', async () => {
  const r = rig(); r.m.attach(r.engine); r.engine.setMode('fly'); r.m.act('shutter'); await Promise.resolve();
  r.run(1, { forward: 1 }); await new Promise(done => setTimeout(done, 5)); r.run(.1, { forward: 1 }); await new Promise(done => setTimeout(done, 5));
  const p = r.m.pictures[0]!, later = rig(); later.m.attach(later.engine); later.m.openPicture(p); expect(later.engine.trip).not.toBeNull(); for (let n = 0; n < 60 && later.engine.trip; n++) later.run(.5);
  expect(cameraEye(later.session.camera).map(x => x.toFixed(6))).toEqual(p.at!.map(x => x.toFixed(6)));
});
for (const id of PRESETS) for (const [name, go] of Object.entries(CASES)) for (const [away, leave] of Object.entries(AWAY)) it(`${id}: ${name}, opened ${away}`, () => {
  const r = rig(720, 450, id); r.m.attach(r.engine); go(r); if (name !== 'still moving') r.run(3);
  const was = seen(r), kept = JSON.parse(JSON.stringify(r.engine.saved())) as SavedView, out: string[] = [];
  leave(r);
  for (const time of ['first', 'second']) { r.m.openPicture(kept); for (let n = 0; n < 40 && (r.engine.trip || !n); n++) r.run(.5); out.push(...differences(was, seen(r)).map(x => time + ' ' + x)); r.engine.look(33, 9); }
  // A new visit.
  const later = rig(720, 450, 'spiral'); later.m.attach(later.engine); later.m.openPicture(kept); for (let n = 0; n < 40 && (later.engine.trip || !n); n++) later.run(.5); out.push(...differences(was, seen(later)).map(x => 'reload ' + x));
  if (process.env.RESTORE_LIST) console.log('CASE', id, name, '|', away, '\n' + out.map(x => '   D ' + x).join('\n'));
  expect(out).toEqual([]);
});

it.each(['spiral', 'merger_parallel_tails'])('begins to fly at the view that is shown after a kept orbit of %s is opened', scene => {
  const at = (e: ReturnType<typeof rig>['engine']) => { const c = e.view(); return [...cameraEye(c), ...Array.from(cameraRotationMatrix(c) as ArrayLike<number>), 2 * Math.atan(c.height / 2 / (cameraFocalPx(c) * (c.digitalZoom ?? 1)))]; };
  const same = (a: number[], b: number[]) => { expect(a).toHaveLength(13); a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(1e-9 * Math.max(1, Math.hypot(...a.slice(0, 3))))); };
  const a = rig(720, 450, scene); a.m.attach(a.engine); a.m.wake(); a.engine.look(140, -60); a.engine.approach(.7); a.run(3); expect(a.session.camera.mode ?? 'orbit').toBe('orbit');
  // The fields of flight are left over from anywhere: an orbit does not use them.
  Object.assign(a.session.camera, { flyPos: [3, 4, 5], flyQuat: [0, 0, 0, 1], fovYDeg: 7 }); const shown = at(a.engine), kept = a.engine.saved();
  const b = rig(720, 450, 'spiral'); b.m.attach(b.engine); b.m.wake(); b.m.openPicture(kept); for (let i = 0; i < 40 && (b.engine.trip || !i); i++) b.run(.5);
  expect(b.session.camera.mode ?? 'orbit').toBe('orbit'); same(shown, at(b.engine));
  b.m.wake(); b.m.act('fly'); expect(b.session.camera.mode).toBe('fly'); same(shown, at(b.engine)); b.run(.2); same(shown, at(b.engine));
  // The comparison does see a turn.
  b.engine.look(40, 0); b.run(.2); expect(() => same(shown, at(b.engine))).toThrow();
});
