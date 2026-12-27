import { radiance } from '../../core/planck';
import type { BodyFrame } from '../../engine/body/body-frame';
import { AU_M } from '../../engine/body/scene';
import type { Shows } from '../../kinds/ring/shade';
import { kernelFwhm, telescopeKernels } from '../../engine/camera/observe/psf';
import { along, dot, len, mul, sub, unit, type V3 } from '../../engine/solid/vec';
import { channelBands, resolveBandWavelengthsUm } from '../../makers/galaxy/spectra';
import { leaves } from '../../kinds/star/star';
import type { LinearReadback } from '../../engine/camera/readback';
import type { Visit } from './proof-session';
import type { Image, Target } from './proof-picture';
import { Missing } from './missing';

export const check = (label: string, value: number, min: number, max: number) => ({ label, value, min, max });

function projection(f: BodyFrame, on: Image, id: string) {
  const row = f.order.findIndex(b => b.id === id);
  if (row < 0) throw Error(id + ' absent from ' + f.order.length + ' bodies');
  const ball = f.order[row]!, to = f.eyeKm[row]!, focal = f.focal * on.height / f.height;
  if (to[2] >= 0) throw Error('Target behind eye at ' + to[2] + ' km');
  const x = on.width / 2 - focal * to[0] / to[2], y = on.height / 2 - focal * to[1] / to[2];
  const distanceM = len(to) * 1e3, angle = Math.asin(ball.radiusM / distanceM);
  return { x, y, focal, ball, to, angle, radiusPx: focal * Math.tan(angle) };
}

export function starTarget(visit: Visit, f: BodyFrame, on: LinearReadback, off: Image, id: string): Target {
  const { ball, x, y, angle, radiusPx } = projection(f, on, id);
  const { obs, renderer } = visit.session, camera = renderer.inspection.camera;
  const observed = { ...obs, presentMode: 2 as const };
  const kernels = telescopeKernels({ camera, pixelScaleArcsec: on.pixelScaleArcsec * (camera.finder ?? 1),
    survey: { id: obs.surveyPreset, bandIds: obs.bandIds, wavelengthsUm: resolveBandWavelengthsUm(observed) } }, Math.max(on.width, on.height));
  const spreadPx = kernelFwhm(kernels[1]!);
  const expected = channelBands(observed).map(band => {
    const intensity = band.reduce((v, [um, w]) => v + w * (ball.star ? leaves : radiance)(ball.temperatureK, um), 0);
    // source: trace.wgsl, mean disc radiance times apparent solid angle.
    return intensity * 2 * Math.PI * (1 - Math.cos(angle));
  });
  const core = Math.max(1, radiusPx + spreadPx), n = on.width * on.height;
  let sum = 0, dx = 0, dy = 0, xx = 0, yy = 0;
  for (let i = 0; i < n; i++) {
    const u = i % on.width + .5 - x, v = Math.floor(i / on.width) + .5 - y;
    if (Math.hypot(u, v) > 3 * core) continue;
    const w = Math.max(0, on.planar[n + i]! - off.planar[n + i]!);
    sum += w; dx += w * u; dy += w * v; xx += w * u * u; yy += w * v * v;
  }
  return { expected, signal: 'bright', inward: true, count: f.sourceRow.length,
    mask: (u, v) => Math.hypot(u - x, v - y) <= core,
    tests: [check('centre error px', Math.hypot(dx, dy) / sum, 0, 1),
      check('glow axis ratio', Math.sqrt(xx / yy), .65, 1.5),
      check('width/core', Math.sqrt((xx + yy) / sum) / core, .2, 2)] };
}

export function ringTarget(f: BodyFrame, on: Image, off: Image, count: number, shows?: Shows): Target {
  const { ball, to, focal } = projection(f, on, 'world'), ring = ball.ring;
  if (!ring || !ball.spin) throw new Missing('Ring dimensions or pole missing');
  const radiusKm = ball.radiusM / 1e3, normal = f.view(ball.spin.pole);
  const source = sub(f.eyeKm[f.sourceRow[0]!]!, to), sun = unit(source);
  // source: ring.wgsl rings_meet and trace.wgsl shot. Flux is tabulated at 1 AU.
  const incident = f.sources[1]! * (AU_M / (len(source) * 1e3)) ** 2 / Math.PI;
  let predictedGreen = 0, measuredGreen = 0;
  const plane = dot(to, normal), n = on.width * on.height;
  const mask = new Uint8Array(n), inRing = (p: V3) => len(p) >= ring.inner / 1e3 && len(p) <= ring.outer / 1e3;
  let lit = 0, dark = 0, litN = 0, darkN = 0, cover = 0, dim = 0, predicted = 0;
  for (let i = 0; i < n; i++) {
    const ray = unit([i % on.width + .5 - on.width / 2, Math.floor(i / on.width) + .5 - on.height / 2, -focal]);
    // source: ray/plane intersection and distance of closest approach to the sphere, in km on view axes.
    const alongKm = dot(to, ray), near2 = radiusKm ** 2 - dot(to, to) + alongKm ** 2;
    const surface = near2 >= 0 ? alongKm - Math.sqrt(near2) : Infinity;
    const into = dot(ray, normal), meet = into ? plane / into : Infinity;
    const green = on.planar[n + i]!, bare = off.planar[n + i]!;
    if (meet > 0 && meet < surface && inRing(sub(mul(ray, meet), to))) {
      mask[i] = 1; predicted++;
      const p = sub(mul(ray, meet), to), toward = -dot(p, sun);
      if (toward > 0 && len(along(p, sun, toward)) < radiusKm) { dark += green; darkN++; }
      else {
        lit += green; litN++;
        if (shows && !Number.isFinite(surface)) {
          const face = -into * dot(sun, normal) > 0 ? 0 : 1;
          const returned = shows(len(p) / radiusKm, Math.abs(into), face, -dot(ray, sun));
          predictedGreen += returned[1] * incident * Math.abs(ray[2]) ** 3 / focal ** 2;
          measuredGreen += Math.max(0, green - bare);
        }
      }
    } else if (Number.isFinite(surface)) {
      const p = sub(mul(ray, surface), to);
      const distance = -dot(p, normal) / dot(sun, normal);
      if (distance > 0 && dot(p, sun) > 0 && inRing(along(p, sun, distance)) && bare > 0) {
        cover++;
        if (green < bare) dim++;
      }
    }
  }
  const tests = [check('predicted ring pixels', predicted, 1, n)];
  if (cover) tests.push(check('shadow on planet', dim / cover, .1, 1));
  if (darkN && litN) tests.push(check('shadow/lit ring', (dark / darkN) / (lit / litN), 0, .95));
  if (predictedGreen > 0) tests.push(check('ring light/table', measuredGreen / predictedGreen, .5, 2));
  return { mask: (_, __, i) => !!mask[i], tests, count, predictedLight: predictedGreen > 0 ? predictedGreen : undefined,
    reason: predictedGreen > 0 ? undefined : 'No illuminated sheet sample for the light comparison' };
}

export function lanes(on: Image, off: Image, tau: Float32Array, rays: number, cuts: number): Target {
  const n = on.width * on.height;
  if (tau.length !== n) throw Error('Depth map length ' + tau.length);
  let invalid = 0, deep = 0, shallow = 0, high = 0, low = 0;
  for (let i = 0; i < n; i++) {
    const column = tau[i]!, reference = off.planar[i + n]!;
    if (!(Number.isFinite(column) && column >= 0)) invalid++;
    if (reference <= 0) continue;
    const loss = Math.max(0, 1 - on.planar[i + n]! / reference);
    if (column >= 1) { deep += loss; high++; }
    else if (column > .01 && column < .1) { shallow += loss; low++; }
  }
  const tests = [check('march cuts', cuts, 0, 0), check('invalid optical depths', invalid, 0, 0)];
  if (high && low) tests.push(check('extra loss through thick dust', deep / high - shallow / low, 0, 1));
  return { signal: 'dark', mask: (_, __, i) => tau[i]! > .1 && off.planar[i + n]! > 0, count: rays, tests,
    ...(!high || !low ? { reason: 'Need both thin and thick sight lines' } : {}) };
}
