import { len } from '../../engine/solid/vec';
import { inSlices } from '../../makers/galaxy/slices';
import { bookOf } from '../../kinds/ring/book';
import type { BodyScene } from '../../engine/body/scene';
import type { LinearReadback } from '../../session/renderer-session';
import type { LoadedPlace } from '../bench/load-place';
import type { Picture } from './picture';
import { Missing, type Result } from './proof';
import { counters, transitions, type Counts } from './proof-counters';
import { groundSample } from './proof-live';
import { facingSun, holeRadius, paths, type RenderId, type Path } from './proof-paths';
import { pictureResult, QUESTIONS, scan, type Pair, type Reading } from './proof-picture';
import type { Visit } from './proof-session';
import { check, lanes, ringTarget, starTarget } from './proof-targets';

export type Save = (id: string, question: string, picture: Picture) => Promise<void>;
type Sample = Pick<Pair, 'on' | 'off' | 'target'>;

async function control(visit: Visit, scene: BodyScene | null, stage: 'scene' | 'optics' = 'scene') {
  const r = visit.session.renderer, original = r.bodies;
  try {
    r.bodies = scene;
    return await visit.pixels(stage);
  } finally { r.bodies = original; }
}

async function sample(visit: Visit, id: RenderId, motion: Counts, last: boolean): Promise<Sample> {
  const s = visit.session, r = s.renderer, scene = r.bodies;
  if (id === 'dust') {
    let on!: LinearReadback;
    const march = await r.marchReport(async () => { on = await visit.pixels('raster'); });
    if (!march) throw new Missing('No volume march counters');
    if (march.trouble) throw Error('Volume march failed after ' + march.rays + ' rays. ' + march.trouble);
    const tau = await visit.pixels('tauV'), off = await visit.pixels('emissionNoDust');
    const cuts = march.walkCut + march.stepCut + march.singleCut;
    const target = lanes(on, off, tau.planar, march.rays, cuts);
    target.tests!.push(check('bricks in motion', motion.bricks, 1, Number.MAX_SAFE_INTEGER),
      check('missed or dropped', march.contentMiss + march.overlapDrop, 0, 0));
    return { on, off, target };
  }

  const on = await visit.pixels(id === 'stars' ? 'optics' : 'scene');
  if (id === 'flight') return { on, target: { count: motion.balls + motion.stars + motion.splats + motion.bricks,
    reason: 'Only resolved spheres have individual size histories. Stars, bricks and ground objects are counted in groups.' } };
  if (id === 'nebulae' || id === 'far') return { on, target: {
    count: motion.splats + motion.stars + motion.bricks,
    reason: id === 'far' ? 'No isolated galaxy light across both changes' : 'No isolated point and volume light for this nebula' } };
  if (id === 'objects') {
    const original = r.things.override;
    try {
      r.things.chosen = {};
      s.markDirty();
      await visit.draw();
      const off = await visit.pixels();
      return { on, off, target: { count: motion.surfaces + motion.points,
        tests: [check('objects over budget', motion.over, 0, 0)], reason: 'No per-object height, colour or shadow mask' } };
    } finally { r.things.chosen = original; s.markDirty(); }
  }
  const f = r.inspection.frame;
  if (!scene || !f) throw Error('0 bodies in the picture');
  if (id === 'rings') {
    const book = bookOf('world'), shows = book && await inSlices(book.shows());
    const off = await control(visit, { ...scene, spheres: scene.spheres.map(b => b.ring ? { ...b, ring: undefined } : b) });
    return { on, off, target: ringTarget(f, on, off, motion.rings, shows) };
  }
  if (id === 'stars') {
    const off = await control(visit, null, 'optics');
    const target = starTarget(visit, f, on, off, 'A');
    target.count = Math.min(motion.balls, target.count!);
    return { on, off, target };
  }
  if (id === 'hole') {
    const row = f.order.findIndex(b => b.hole);
    if (row < 0) throw Error('0 discs');
    const radiusPx = holeRadius(f.focal, len(f.eyeKm[row]!) * 1e3, f.order[row]!.hole!.disc.massSun);
    const off = await control(visit, null);
    const n = on.width * on.height;
    let peak = 0, edge = Infinity;
    const distance = (i: number) => Math.hypot(i % on.width + .5 - on.width / 2, Math.floor(i / on.width) + .5 - on.height / 2);
    for (let i = 0; i < n; i++) if (distance(i) < 2 * radiusPx) peak = Math.max(peak, on.planar[n + i]! - off.planar[n + i]!);
    for (let i = 0; i < n; i++) if (on.planar[n + i]! - off.planar[n + i]! > peak / 10) edge = Math.min(edge, distance(i));
    return { on, off, target: { count: motion.holes, signal: 'bright', mask: (_, __, i) => distance(i) < 2 * radiusPx,
      tests: [check('10% disc edge/shadow radius', edge / radiusPx, .6, 1.4)] } };
  }
  if (id === 'air') {
    const height = facingSun(visit);
    const off = await control(visit, { ...scene, spheres: scene.spheres.map(b => b.id === 'A4' ? { ...b, air: undefined } : b) });
    return { on, off, target: { count: motion.balls, tests: [check('sine of sun height', height, -1, 1)],
      reason: 'No cloud and shadow positions or sky brightness by sun height' } };
  }
  if (id === 'sea') return { on, target: { count: motion.patches, reason: 'No separate water, foam and shore masks' } };
  const ground = groundSample(visit), at = r.inspection.land.under!;
  const tests = [check('texel/target', ground.texelPx / ground.targetPx, 0, 2), check('late pages', r.inspection.land.made.late, 0, 0)];
  if (last) {
    const solid = s.flightFrames().solid?.find(b => b.frame.id.endsWith('/' + at.sphere.id));
    if (!solid?.height) throw new Missing('No height underfoot');
    if (ground.known) tests.push(check('height difference m', Math.abs(solid.height(at.n) - ground.heightM), 0, ground.slackM));
  }
  const off = await control(visit, { ...scene, spheres: scene.spheres.map(b => b.id === at.sphere.id ? { ...b, land: undefined } : b) });
  const mask = (x: number, y: number) => Math.hypot(x - on.width / 2, y - on.height / 2) < on.height / 4;
  let empty = 0;
  for (let i = 0; i < on.width * on.height; i++)
    if (mask(i % on.width + .5, Math.floor(i / on.width) + .5) && !on.planar[i] && !on.planar[i + on.width * on.height] && !on.planar[i + 2 * on.width * on.height]) empty++;
  tests.push(check('black ground pixels', empty, 0, 0));
  return { on, off, target: { mask, tests, count: motion.patches,
    reason: last && !ground.known ? 'The feet and picture share one height sample' : 'No depth image to identify slabs or cracks filled by the march' } };
}

async function sequence(visit: Visit, id: RenderId, path: Path, rows: Reading[], save?: Save) {
  const motion: Counts[] = [], moving: Picture[] = [], frames = path.frames;
  path.pose(0);
  await visit.draw();
  for (let i = 0; i < frames; i++) {
    visit.note(path.label + ' · moving ' + (i + 1) + '/' + frames);
    path.pose(i / (frames - 1));
    await visit.draw(false, p => moving.push(p));
    motion.push(counters(visit.session));
  }
  const tally = transitions(motion);
  let previous: Pick<Pair, 'moving' | 'still'> | undefined;
  for (let i = 0; i < frames; i++) {
    visit.note(path.label + ' · still ' + (i + 1) + '/' + frames);
    path.pose(i / (frames - 1));
    let still!: Picture;
    await visit.draw(true, p => { still = p; });
    const views = { moving: moving[i]!, still };
    const evidence = await sample(visit, id, motion[i]!, i === frames - 1);
    const reading = scan({ ...views, ...evidence }, i, previous);
    if (id === 'ground' && previous && motion[i - 1]!.groundLevel !== motion[i]!.groundLevel)
      reading.tests.push(check('jump on level change', reading.jump, 0, .1));
    if (id === 'flight') reading.tests.push(check('one-frame disappearances', tally.blinks, 0, 0));
    rows.push(reading);
    previous = views;
    if (save) {
      const keep = [0, Math.floor(frames / 2), Math.floor(frames * .75), frames - 1];
      for (const [j, at] of keep.entries()) if (i === at) await save(id, path.label + '-' + QUESTIONS[j], j === 1 ? views.moving : still);
    }
  }
  if (id === 'rings') for (const label of ['shadow on planet', 'shadow/lit ring'])
    if (!rows.some(row => row.tests.some(test => test.label === label))) rows[0]!.reason = 'No samples for ' + label;
  visit.session.markDirty();
  await visit.draw();
  return id === 'flight' ? tally.changes.join(', ') : '';
}

export async function rendering(visit: Visit, item: { id: RenderId; name: string }, place: LoadedPlace, save?: Save): Promise<Result> {
  const { id, name } = item, results: Result[] = [];
  try {
    for await (const path of paths(visit, id, place)) {
      const rows: Reading[] = [];
      let tally = '';
      try { tally = await sequence(visit, id, path, rows, save); }
      finally {
        const result = pictureResult(id, name, rows);
        results.push({ ...result, measured: [path.label, result.measured, tally].filter(Boolean).join(' · ') });
      }
    }
    if (!results.length) throw new Missing('No view');
  } catch (e) {
    visit.signal.throwIfAborted();
    results.push({ id, name, status: e instanceof Missing ? 'cannot judge' : 'fail', measured: String(e) });
  }
  return { id, name, measured: results.map(r => r.measured).join(' / '),
    status: results.some(r => r.status === 'fail') ? 'fail' : results.some(r => r.status !== 'pass') ? 'cannot judge' : 'pass' };
}
