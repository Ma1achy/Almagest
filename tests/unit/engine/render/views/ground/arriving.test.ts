import { expect, it } from 'vitest';
import { scale } from '../../../../../../src/core/math/vec';
import { universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import type { FlatRows } from '../../../../../../src/engine/render/debug-picture/rows';
import type { FlatView } from '../../../../../../src/engine/render/debug-picture/view';
import { gatherSoil } from '../../../../../../src/engine/render/frame/soil';
import { pageBoxes } from '../../../../../../src/engine/render/ground/strip-pages';
import { DrawnGround } from '../../../../../../src/engine/render/views/ground/drawn.dev';
import { groundTruth } from '../../../../../../src/engine/render/views/ground/truth.dev';
import { SIDE } from '../../../../../../src/kinds/land/planet/land/ground/under';
import { pageOf, type PageJob } from '../../../../../../src/kinds/land/planet/land/page/work';
import { siteGridOnly } from '../../../../../../src/makers/land/planet-sites/site-place';
import { writePng } from '../../../../../../tools/cli/png.mjs';
import { FlatGround } from '../../../../../../src/session/things/ground';
import { placeKey, placeParts } from '../../../../../../src/universe/address/place-key';
import { able } from '../../../../helpers/native';
import { cast, standAt } from './cast';
import { skyWords } from './sky';

const PLACE = process.env.PLACE ?? 'moon-globe', W = Number(process.env.WIDE ?? 240), H = W * 5 / 8, EACH = Number(process.env.EACH ?? 40);

// source: ESTIMATE, the shadow's own steps leave out a crest that a finer ray meets at a few pixels of a whole ball
const FALSE_MOST = 10;

it.runIf(able)('leaves no hole in the ground and no false shade at any step while finer pages come', async () => {
  const stand = standAt(PLACE, W, H), { view, land, radiusM, sun } = stand, asked: [PageJob, (page: never, ms: number) => void][] = [];
  const ground = new FlatGround(land, radiusM, () => {}, { stop() {}, ask: (job: PageJob, done: never) => { asked.push([job, done]); } } as never);
  ground.terms.solving = 'solved';
  const scene = new FlatScene(), parts = placeParts('10/35/-9/-16/0>9/0/1/1/69>A1');
  if (!parts.ok) throw Error('Give a body');
  const chip = new Map<FlatRows, Uint32Array>(), told: string[] = [];
  let faults = 0, late = 0, unbounded = 0;
  for (let step = 0, still = 0; step < 90 && still < 4; step++) {
    await new Promise(setImmediate);
    const patches = ground.select(view, false, step / 10);
    if (!ground.whole) ground.askRoots(1);
    ground.end();
    scene.clear();
    scene.space(universeFrame());
    const shown = patches.filter(({ slot }) => slot >= 0);
    const made = shown.map(patch => { ground.flat(scene, 0, patch, view); return { level: 'ground', address: placeKey({ ...parts.value, ground: patch.name }), ends: [scene.patches.count], page: ground.page(patch) }; });
    const reading = { made, faults: [] as string[], bytes: 0 };
    gatherSoil(reading as never, scene);
    let stale = 0;
    for (const rows of [scene.patches, scene.soil, scene.relief]) {
      let copy = chip.get(rows);
      const fresh = !copy || copy.length < rows.count * rows.stride;
      if (fresh) chip.set(rows, copy = new Uint32Array(rows.words.length));
      rows.flush(fresh, (from, to) => { copy!.set(rows.words.subarray(from, to), from); });
      for (let n = 0; n < rows.count * rows.stride; n++) if (copy![n] !== rows.words[n]) stale++;
    }
    const bare = shown.filter(patch => !ground.page(patch)?.relief).length;
    let holes = -1, off = 0, outside = 0, shade = 0, falseShade = 0;
    if (shown.length >= 6) {
      const seen = cast(scene, view, sun), truth = groundTruth(seen, new DrawnGround(scene.soil, scene.relief), { eyeM: scale(view.eye, 1000), axes: view.axes });
      holes = 0;
      const light = skyWords(scene, view, sun, radiusM, seen);
      const [right, down, back] = view.axes, eye = scale(view.eye, 1000), floats = new Float32Array(24);
      floats.set(right, 8); floats[11] = view.focalPx; floats.set(down, 12); floats[15] = 1; floats.set(back, 16);
      const boxes = pageBoxes(scene.soil, { rows: { stride: 24, floats }, eye: () => eye } as unknown as FlatView, [W, H]), wide = boxes.length / scene.soil.count, beyond = new Map<string, number>();
      const holeAt: string[] = [];
      for (let slot = 0; slot < scene.soil.count; slot++) if (boxes[wide * slot] === -Infinity) unbounded++;
      for (let n = 0; n < W * H; n++) {
        const x = n % W, y = Math.floor(n / W);
        const slot = seen.page[n]!;
        if (slot < 0) { if (truth.through(n)) { holes++; if (holeAt.length < 4) holeAt.push(x + ' ' + y); } continue; }
        if (truth.offM(n)) off++;
        if (light[4 * n]! & 1 && seen.faces[n]! > .15) {
          shade++;
          if (!truth.sunHidden(n, sun, .02)) falseShade++;
        }
        if (y < boxes[wide * slot]! - 1 || y > boxes[wide * slot + 1]! || x < boxes[wide * slot + 2]! - 1 || x > boxes[wide * slot + 3]!) {
          outside++;
          const name = seen.pages[slot]!.address + ' box ' + [...boxes.subarray(wide * slot, wide * slot + 4)].map(Math.round).join(' ');
          beyond.set(name, (beyond.get(name) ?? 0) + 1);
        }
      }
      if (process.env.DRAWN) writePng(`${process.env.DRAWN}/step-${step}.png`, W, H, Uint8Array.from({ length: 3 * W * H }, (_, k) => seen.page[Math.floor(k / 3)]! < 0 ? 0 : light[4 * Math.floor(k / 3)]! & 1 ? 20 : 20 + 230 * Math.max(0, seen.faces[Math.floor(k / 3)]!)));
      if (holes || outside || stale || falseShade > FALSE_MOST) { faults++; told.push([...holeAt, ...[...beyond].slice(0, 4).map(([name, px]) => name + ': ' + px + ' px')].join(', ')); }
    }
    console.log(JSON.stringify({ step, pages: shown.length, bare, late: patches.length - shown.length, asked: asked.length, stale, holes, off, outside, shade, falseShade, at: told.at(-1) }));
    still = asked.length ? 0 : still + 1;
    late = patches.length - shown.length;
    for (const [job, done] of asked.splice(0, EACH)) done(pageOf(land.made && job.level > 0 && !siteGridOnly(land) ? job : { ...job, side: SIDE }).page as never, 0);
  }
  expect(faults).toBe(0);
  expect(unbounded, 'pages that are drawn in every strip for want of a bound').toBe(0);
  expect(late, 'pages that are wanted and that nobody asks for any more').toBe(0);
}, 3600000);
