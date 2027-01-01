import { expect, it } from 'vitest';
import { scale } from '../../../../../../src/core/math/vec';
import { findCracks } from '../../../../../../src/engine/render/views/ground/cracks.dev';
import { DrawnGround } from '../../../../../../src/engine/render/views/ground/drawn.dev';
import { findSeams } from '../../../../../../src/engine/render/views/ground/seams.dev';
import { findLightFaults } from '../../../../../../src/engine/render/views/ground/light.dev';
import { shadeSources } from '../../../../../../src/engine/render/views/ground/shade.dev';
import { groundTruth } from '../../../../../../src/engine/render/views/ground/truth.dev';
import pageWgsl from '../../../../../../src/engine/render/ground/page.wgsl?raw';
import { able } from '../../../../helpers/native';
import { cast, groundOf, standAt, type Cast } from './cast';

// source: how far off the ground the shader's ray to the sun begins, in texels; 2ccdb0fc4 raised it from .02 to .1
const LIFT = Number(/const PAGE_LIFT = ([\d.]+);/.exec(pageWgsl)![1]);
const W = Number(process.env.WIDE ?? 320), H = W * 5 / 8, ONLY = process.env.PLACE;
const findDots = (seen: Cast) => findLightFaults({ ...seen, light: seen.lit.map(x => Math.max(0, x)), sunHidden: Uint8Array.from(seen.lit, x => Number(!(x > 0))), facesSun: seen.faces }).dots.map(({ pixel }) => pixel);
const PLACES = { 'ridges on Europa': 'kind-w-europa-ridges', 'a coast': 'kind-chalk-coast', 'a mountain': 'fire-strato-air', 'a plain': 'kind-salt-flat', 'the rim of a crater': 'fault-shield-rim', 'from orbit': 'fault-ladder-0' };

// source: found on 31 Dec 2026, rims that stand open by more than a tenth of a pixel; this list may only shrink
const FOUND_PX: Readonly<Record<string, number>> = { 'fault-shield-rim': .183, 'kind-salt-flat': .177 };

it.runIf(able).each(Object.entries(PLACES).filter(([, id]) => !ONLY || id === ONLY))('draws %s without a gap, and its shadows where the ground stands before the sun', (_, id) => {
  const stand = standAt(id, W, H), { scene, late } = groundOf(stand), seen = cast(scene, stand.view, stand.sun);
  const truth = groundTruth(seen, new DrawnGround(scene.soil, scene.relief), { eyeM: scale(stand.view.eye, 1000), axes: stand.view.axes });
  const { found: cracks, crests } = findCracks(seen, truth.says), gaps = truth.gaps(), seams = findSeams(seen).found, shade = shadeSources(seen);
  let through = 0, off = 0, ground = 0, asked = 0, wrong = 0;
  for (let n = 0; n < W * H; n++) {
    if (truth.through(n)) through++;
    if (seen.page[n]! < 0) continue;
    ground++;
    if (truth.offM(n)) off++;
    if (n % 11 || seen.lit[n]! < 0) continue;
    asked++;
    if (!!truth.sunHidden(n, stand.sun, LIFT) !== (seen.lit[n] === 0)) wrong++;
  }
  const dots = findDots(seen).map(n => truth.sunHidden(n, stand.sun, LIFT)), near = dots.filter(hit => hit && hit.awayM < 2 * hit.place.texelM).length;
  console.log(JSON.stringify({ id, late, ground, through, off, cracks: cracks.length, crests, rims: gaps.length, hidden: { ...new DrawnGround(scene.soil, scene.relief).hiddenRims(), widest: undefined }, widestPx: gaps[0]?.gapPx ?? 0, asked, wrong, dots: { all: dots.length, byTheHeights: dots.filter(Boolean).length, withinTwoTexels: near }, shaded: shade.shaded, tooWide: shade.tooWide, withoutRelief: shade.withoutRelief,
    seams: seams.length, worst: seams.slice(0, 3).map(({ of, border, step, longPx }) => [of, border, step.toFixed(2), longPx].join(' ')) }));
  expect(late).toBe(0);
  expect(ground).toBeGreaterThan(W * H / 5);
  expect({ through, off, cracks: cracks.length }).toEqual({ through: 0, off: 0, cracks: 0 });
  expect(gaps[0]?.gapPx ?? 0).toBeLessThan(FOUND_PX[id] ?? .1);
  // source: ESTIMATE, the shadow's own steps along a ball leave out a crest that a finer ray meets in some of a hundred
  expect(wrong / Math.max(1, asked)).toBeLessThan(.01);
  expect((shade.tooWide + shade.withoutRelief) / Math.max(1, shade.shaded)).toBeLessThan(.01);
}, 3600000);
