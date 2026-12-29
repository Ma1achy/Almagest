/**
 * A page of a made world (made.ts). Beside height and shares of soils it holds what the old light needs of the place, in the page's free bytes:
 * state.y: how much of the sky over the slope other ground hides, 0 none to 255 all (planet-surfaces/render.ts, open); and on a world that glows by its own melt
 * state.z: root of the share that lies open, height.y: warmth of the crust, K, and cover.x: root of the slopes' spread, which stands in height.y elsewhere.
 */
import { C } from '../../../land-makers/planet-surfaces/height.ts';
import { crustT } from '../../../land-makers/planet-surfaces/heat.ts';
import { grownGlobe, lavaGlobe, lavaPlace, nearBy, type WorldKind } from '../../../land-makers/planet-lava/globe.ts';
import { siteMaker, type Painting as Painting1 } from '../../../land-makers/site.ts';
import { GEO, geoHeights, geoSheet } from '../../../land-makers/geology';
import { CELLS, STORE, direction, nodeAt, texelM } from './cube';
import { coastal, grains, groundSent } from '../../../land-makers/cloud-land.ts';
import { HomeGround, flat, EAST, NORTH, isHome, type Home } from '../../../land-makers/one-world/ground.ts';
import { Coasts, WIDEST, shore, shorePaints, type Coast, type Ground } from '../../../land-makers/one-world/shore.ts';
import { BRIGHT, geologyOf, isEarth, lawOf, madeList, madeSheet, onOld, painted, siteOf, type MadeWorld } from './made';
import { PAINTED, PAINT_UM } from './paint';
import { add, clamp, cross, len, sat, scale, unit } from './noise';
import { HALF, DIRECTIONS, bounds, packShares, type Page } from './pack';
import type { V3 } from '../light';
import type { Sheet } from './relief';

/** Rings about the page, by levels coarser: ground at 2.5, 10, 40, 160 and 640 texels is read a quarter as wide as it is far. */
const RINGS = [0, 1, 3, 5, 7], WAYS = 10;
/** The most a slope and its soil may be rough: the old maker's. */
const ROUGHEST = 0.5;

export function madePage(m: MadeWorld, face: number, level: number, i: number, j: number): Page {
  if (painted(m)) return paintedPage(m, face, level, i, j);
  const R = m.old.R, texel = texelM(R, level), W = STORE + 2, x0 = i * CELLS - 2, y0 = j * CELLS - 2, s = madeSheet(m, face, level, x0, y0, W, W), K = madeList(m).length, n = STORE * STORE, hot = lawOf({ made: m.kind }).hot > 0;
  const page: Page = { height: new Float32Array(n * 2), share: new Uint8Array(n * 4), state: new Uint8Array(n * 4), cover: new Uint8Array(n * 4), horizon: new Int8Array(HALF * HALF * DIRECTIONS),
    ...bounds(R, face, level, i, j, (x, y) => s.h[(y + 2) * W + x + 2]!), names: [0, 1, 2, 3, 4], rest: new Float32Array(K) };
  const hidden = closed(m, face, level, i, j, s), shares = new Float64Array(n * K), sum = new Float64Array(K), alb = new Float64Array(K - 1), at = (x: number, y: number) => direction(face, nodeAt(level, x0 + x), nodeAt(level, y0 + y));
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const o = (y + 1) * W + x + 1, k = y * STORE + x, d = onOld(at(x + 1, y + 1)), ch = s.c.subarray(o * m.channels, (o + 1) * m.channels), e = tangent(s, at, R, x + 1, y + 1);
    alb.fill(0);
    const g = m.colour!.ground(scale(d, R + s.h[o]!), d, s.h[o]!, len(e), ch, texel, alb), spread = Math.min(s.lost[o]! + g.rough, ROUGHEST);
    let dark = 1;
    for (let q = 0; q < K - 1; q++) { const v = Math.max(alb[q]!, 0) / BRIGHT; shares[k * K + q] = v; sum[q]! += v; dark -= v; }
    shares[k * K + K - 1] = Math.max(dark, 0); sum[K - 1]! += Math.max(dark, 0);
    page.height[2 * k] = s.h[o]! - page.midM; page.height[2 * k + 1] = spread;
    page.state[4 * k] = 255; page.state[4 * k + 1] = Math.round(255 * hidden[k]!);
    if (hot) {
      const own = ch[C.c]! < 5.9;
      page.height[2 * k + 1] = own ? crustT(10 ** ch[C.c]!, ch[C.a]!) : ch[C.a]!; page.state[4 * k + 2] = own ? Math.round(255 * Math.sqrt(sat(ch[C.b]!))) : 0;
      page.cover[4 * k] = Math.round(255 * Math.sqrt(spread));
    }
  }
  packShares(page, shares, sum);
  return page;
}

/** What a maker that gives colours has for the nodes of a sheet: heights, m; three colours; how much slopes too small to draw spread; and of the place: warmth, K, a number of
 *  its own (melt, or the depth of rock cloud, or fresh water as living/relief.ts codes it), and how open a crack it lies in. */
interface Painting extends Sheet { sent: Float32Array; warm?: Float32Array; second?: Float32Array; crack?: Float32Array; /** Light of other melt: how much and how hot (lava-places/heat.ts), and share of a mirror's. */ lamp?: Float32Array }
type Painter = (m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number) => Painting;
const each = (face: number, level: number, x0: number, y0: number, nx: number, o: number) => onOld(direction(face, nodeAt(level, x0 + o % nx), nodeAt(level, y0 + Math.floor(o / nx))));
const plain = (x0: number, y0: number, nx: number, ny: number): Sheet => { const none = new Float32Array(0); return { x0, y0, nx, ny, h: new Float64Array(nx * ny), lost: new Float32Array(nx * ny), age: none, fresh: none, held: none, wake: none, rubble: none, m: new Float64Array(0) }; };

/** The land under the old clouds: heights of its maker with the grain that the cloud program gave the coast, and colours without any light in them, by the law of that program's own ground. */
const clouded: Painter = (m, face, level, x0, y0, nx, ny) => {
  const s = madeSheet(m, face, level, x0, y0, nx, ny), n = nx * ny, CH = m.channels, foot = texelM(m.old.R, level) / 1e3, sent = new Float32Array(3 * n), second = new Float32Array(n);
  for (let o = 0; o < n; o++) {
    const g = grains(each(face, level, x0, y0, nx, o), m.old.R / 1e3, foot), h = s.h[o]! += coastal(s.map[o]!, g[0]);
    sent.set(groundSent(h, s.c[o * CH + C.a]!, s.c[o * CH + C.b]!, g[0], g[1], PAINT_UM), 3 * o); second[o] = 0.5 * sat(s.c[o * CH + C.c]!);
  }
  return { ...s, sent, second };
};
/** The Earth of planet-land: colours of its substances at the page's wavelengths; its rivers and lakes are the engine's water, the bed under them keeps the ground's colour. */
const settled: Painter = (m, face, level, x0, y0, nx, ny) => {
  const s = madeSheet(m, face, level, x0, y0, nx, ny), n = nx * ny, CH = m.channels, R = m.old.R, fp = texelM(R, level), sent = new Float32Array(3 * n), second = new Float32Array(n), alb = new Float64Array(3), at = (x: number, y: number) => direction(face, nodeAt(level, x0 + x), nodeAt(level, y0 + y));
  for (let o = 0; o < n; o++) {
    const x = o % nx, y = Math.floor(o / nx), d = each(face, level, x0, y0, nx, o), ch = s.c.subarray(o * CH, (o + 1) * CH); second[o] = 0.5 * sat(ch[C.c]!); ch[C.c] = 0;
    const g = m.colour!.ground(scale(d, R + s.h[o]!), d, s.h[o]!, len(tangent(s, at, R, Math.min(Math.max(x, 1), nx - 2), Math.min(Math.max(y, 1), ny - 2))), ch, fp, alb); sent.set(alb, 3 * o); s.lost[o]! += g.rough;
  }
  return { ...s, sent, second };
};
/** The home world of one-world: planet-land's ground with its woods, stones, walls and shore. The colour and the woods ask for the slope of the land alone; what stands on it is laid over that. */
const homes = new Map<string, { ground: HomeGround; coasts: Coasts; paints: ReturnType<typeof shorePaints> }>();
const homeOf = (m: MadeWorld) => {
  const key = `${m.kind} ${m.old.R} ${m.seed}`; let had = homes.get(key);
  if (!had) { const ground = new HomeGround(m.kind as Home, PAINT_UM), R = m.old.R; homes.set(key, had = { ground, paints: shorePaints(ground.law.shore, PAINT_UM), coasts: new Coasts((face, level, x0, y0, nx, ny) => madeSheet(m, face, level, x0, y0, nx, ny).h, l => texelM(R, l)) }); }
  return had;
};
const homely: Painter = (m, face, level, x0, y0, nx, ny) => {
  const s = madeSheet(m, face, level, x0, y0, nx, ny), n = nx * ny, CH = m.channels, R = m.old.R, T = texelM(R, level), { ground, coasts, paints } = homeOf(m), sent = new Float32Array(3 * n), second = new Float32Array(n), alb = new Float64Array(3), land = Float64Array.from(s.h), at = (x: number, y: number) => direction(face, nodeAt(level, x0 + x), nodeAt(level, y0 + y));
  const bare: Sheet = { ...s, h: land }, coast: Coast = { sd: 0, mean: 0, land: 0 }, g: Ground = { h: 0, rough: 0, wood: 0 };
  for (let o = 0; o < n; o++) {
    const x = o % nx, y = Math.floor(o / nx), d = each(face, level, x0, y0, nx, o), ch = s.c.subarray(o * CH, (o + 1) * CH), river = sat(ch[C.c]!), h0 = land[o]!; second[o] = 0.5 * river; ch[C.c] = 0;
    const e = onOld(tangent(bare, at, R, Math.min(Math.max(x, 1), nx - 2), Math.min(Math.max(y, 1), ny - 2))), gx = e[0] * EAST[0] + e[1] * EAST[1] + e[2] * EAST[2], gy = e[0] * NORTH[0] + e[1] * NORTH[1] + e[2] * NORTH[2], [X, Y] = flat(d, R), p = scale(d, R);
    ground.strip(ch);
    const c = m.colour!.ground(p, d, h0, Math.hypot(gx, gy), ch, T, alb);
    ground.at(p, d, R, X, Y, h0, gx, gy, ch, river, T, Math.min(ch[C.slope]! + c.rough, 0.5), alb, g);
    if (T <= WIDEST) shore(ground.law.shore, paints, coasts.at(face, level, x0 + x, y0 + y, coast), X, Y, T, river, g, alb);
    s.h[o] = g.h; s.lost[o] = g.rough; sent.set(alb, 3 * o);
  }
  return { ...s, sent, second };
};
const ways = (face: number, level: number, x0: number, y0: number, nx: number, ny: number) => { const out = new Float64Array(3 * nx * ny); for (let o = 0; o < nx * ny; o++) out.set(each(face, level, x0, y0, nx, o), 3 * o); return out; };
/** A world of planet-geology: its core says all of it. */
const geology: Painter = (m, face, level, x0, y0, nx, ny) => {
  const s = plain(x0, y0, nx, ny), n = nx * ny, a = geoSheet(geologyOf(m)!, ways(face, level, x0, y0, nx, ny), nx, ny, texelM(m.old.R, level)), hot = lawOf({ made: m.kind }).hot !== 0, sent = new Float32Array(3 * n), warm = new Float32Array(n), second = new Float32Array(n), crack = new Float32Array(n);
  for (let o = 0; o < n; o++) {
    const q = o * GEO.all, water = a[q + GEO.water]!, deep = a[q + GEO.deep]!, h = s.h[o] = a[q]!;
    sent.set(a.subarray(q + GEO.sent, q + GEO.sent + 3), 3 * o); warm[o] = a[q + GEO.warm]!; crack[o] = a[q + GEO.crack]!;
    second[o] = hot ? Math.sqrt(sat(a[q + GEO.melt]!)) : water <= 0 || h <= 0.05 ? 0 : deep > 0 ? 0.5 + 0.5 * Math.sqrt(sat(deep / 60)) : 0.5 * sat(water);
  }
  return { ...s, sent, warm, second, crack };
};
/** Io, the magma world and the young planet (land-makers/planet-lava/globe.ts). */
const globeOf = (m: MadeWorld) => typeof m.kind === 'object' && 'grown' in m.kind ? grownGlobe(m.kind.grown as 'io' | 'magma', m.seed!, m.kind.star, m.kind.axis) : lavaGlobe(m.kind as WorldKind);
const lava: Painter = (m, face, level, x0, y0, nx, ny) => {
  const s = plain(x0, y0, nx, ny), n = nx * ny, px = texelM(m.old.R, level) / m.old.R, sent = new Float32Array(3 * n), warm = new Float32Array(n), second = new Float32Array(n);
  const mid = each(face, level, x0, y0, nx, Math.floor(ny / 2) * nx + Math.floor(nx / 2)), reach = Math.max(...[0, nx - 1, (ny - 1) * nx, ny * nx - 1].map(o => { const d = each(face, level, x0, y0, nx, o); return Math.hypot(d[0] - mid[0], d[1] - mid[1], d[2] - mid[2]); })), law = nearBy(globeOf(m), mid, 1.2 * reach * m.old.R + 1);
  for (let o = 0; o < n; o++) { const q = lavaPlace(law, each(face, level, x0, y0, nx, o), px); s.h[o] = q.h; sent.set([q.r, q.g, q.b], 3 * o); warm[o] = q.T; second[o] = Math.sqrt(sat(q.cl / CLOUD_DEEP)); }
  return { ...s, sent, warm, second };
};
/** Deepest rock cloud a page can say. */
const CLOUD_DEEP = 2.5;
/** An old landform (land-makers/site.ts): its heights as seen from above, and its colours by how steep it stands there. Beyond the horizon of its middle the world is level. */
const site: Painter = (m, face, level, x0, y0, nx, ny) => {
  const s = siteHeights(m, face, level, x0, y0, nx, ny), n = nx * ny, R = m.old.R, fp = texelM(R, level), q = siteMaker(siteOf(m)!.site, PAINT_UM), sent = new Float32Array(3 * n), second = new Float32Array(n), crack = new Float32Array(n), warm = new Float32Array(n), lamp = new Float32Array(3 * n), at = (x: number, y: number) => direction(face, nodeAt(level, x0 + x), nodeAt(level, y0 + y)), one: Painting1 = { sent: new Float64Array(3), rough: 0, soil: false };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const o = y * nx + x, [X, Y, here] = q.flat(onOld(at(x, y)));
    if (!here) { sent.fill(0.2, 3 * o, 3 * o + 3); continue; }
    q.paint(X, Y, s.h[o]!, len(tangent(s, at, R, Math.min(Math.max(x, 1), nx - 2), Math.min(Math.max(y, 1), ny - 2))), fp, one); sent.set(one.sent, 3 * o); s.lost[o] = one.rough; warm[o] = one.warm ?? 0; second[o] = siteOf(m)!.hot ? one.open === undefined ? Number(warm[o]! > 500) : Math.sqrt(one.open) : 0.5 * sat(one.water ?? 0); crack[o] = sat(one.closed ?? 0); if (one.lamp) lamp.set([one.lamp.much, one.lamp.heat, one.gloss ?? 0], 3 * o);
  }
  return { ...s, sent, second, crack, warm, lamp };
};
function siteHeights(m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Sheet {
  const s = plain(x0, y0, nx, ny), q = siteMaker(siteOf(m)!.site, PAINT_UM), fp = texelM(m.old.R, level);
  for (let o = 0; o < nx * ny; o++) { const [x, y, here] = q.flat(each(face, level, x0, y0, nx, o)); s.h[o] = here ? q.height(x, y, fp) : 0; }
  return s;
}
const painterOf = (m: MadeWorld): Painter => siteOf(m) ? site : geologyOf(m) ? geology : m.kind === 'first-earth' ? clouded : isHome(m.kind) ? homely : isEarth(m.kind) ? settled : lava;
/** Heights alone, of any made world. */
export function madeHeights(m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Sheet {
  if (!painted(m)) return madeSheet(m, face, level, x0, y0, nx, ny);
  if (geologyOf(m)) return { ...plain(x0, y0, nx, ny), h: Float64Array.from(geoHeights(geologyOf(m)!, ways(face, level, x0, y0, nx, ny), texelM(m.old.R, level))) };
  if (siteOf(m)) return siteHeights(m, face, level, x0, y0, nx, ny);
  return painterOf(m)(m, face, level, x0, y0, nx, ny);
}
function paintedPage(m: MadeWorld, face: number, level: number, i: number, j: number): Page {
  const R = m.old.R, W = STORE + 2, s = painterOf(m)(m, face, level, i * CELLS - 2, j * CELLS - 2, W, W), n = STORE * STORE, hidden = closed(m, face, level, i, j, s), hot = lawOf({ made: m.kind }).hot !== 0;
  const page: Page = { height: new Float32Array(n * 2), share: new Uint8Array(n * 4), state: new Uint8Array(n * 4), cover: new Uint8Array(n * 4), horizon: new Int8Array(HALF * HALF * DIRECTIONS),
    ...bounds(R, face, level, i, j, (x, y) => s.h[(y + 2) * W + x + 2]!), names: [PAINTED, 0, 0, 0, 0], rest: new Float32Array(8) };
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const o = (y + 1) * W + x + 1, k = y * STORE + x, spread = Math.min(s.lost[o]!, ROUGHEST), mean = (s.sent[3 * o]! + s.sent[3 * o + 1]! + s.sent[3 * o + 2]!) / 3;
    for (let c = 0; c < 3; c++) page.share[4 * k + c] = Math.round(255 * Math.sqrt(sat(s.sent[3 * o + c]!)));
    page.height[2 * k] = s.h[o]! - page.midM; page.height[2 * k + 1] = hot ? s.warm![o]! : spread;
    if (hot) page.cover[4 * k] = Math.round(255 * Math.sqrt(spread));
    // Its logarithm in two bytes, which are read and mixed apart: the second is what the first leaves.
    if (hot && s.lamp && s.lamp[3 * o]! > 0) { const v = 255 * s.lamp[3 * o]!, w = Math.round(v); page.state[4 * k + 1] = w; page.share[4 * k + 3] = Math.round(255 * (v - w + 0.5)); page.cover[4 * k + 3] = Math.round(255 * s.lamp[3 * o + 1]!); }
    if (hot && s.lamp) { page.cover[4 * k + 2] = Math.round(255 * Math.abs(s.lamp[3 * o + 2]!)); page.cover[4 * k + 1] = s.lamp[3 * o + 2]! < 0 ? 255 : 0; }
    page.state[4 * k] = 255; page.state[4 * k + 2] = Math.round(255 * (s.second?.[o] ?? 0));
    // Cracks keep out the light of the sky, less so in pale rock (planet-geology/src/view.rs, lit).
    page.state[4 * k + 3] = Math.round(255 * sat(1 - (1 - hidden[k]!) * (1 - (s.crack?.[o] ?? 0) * 0.75 * (1 - mean))));
  }
  return page;
}

/** The way the ground rises, as long as the tangent of the slope: between the nodes on each side. */
function tangent(s: Sheet, at: (x: number, y: number) => V3, R: number, x: number, y: number): V3 {
  const p = (a: number, b: number) => scale(at(a, b), R), h = (a: number, b: number) => s.h[b * s.nx + a]!;
  const along = add(p(x + 1, y), scale(p(x - 1, y), -1)), across = add(p(x, y + 1), scale(p(x, y - 1), -1)), a = len(along), b = len(across), c = (along[0] * across[0] + along[1] * across[1] + along[2] * across[2]) / (a * b);
  const u = (h(x + 1, y) - h(x - 1, y)) / a, v = (h(x, y + 1) - h(x, y - 1)) / b;
  return add(scale(along, (u - c * v) / (a * (1 - c * c))), scale(across, (v - c * u) / (b * (1 - c * c))));
}
/** Share of the sky over each slope that ground hides, weighed by the cosine: `Scene.open` in ten ways, the mean of the turns the old picture took by chance. */
function closed(m: MadeWorld, face: number, level: number, i: number, j: number, own: Sheet): Float32Array {
  const R = m.old.R, texel = texelM(R, level), out = new Float32Array(STORE * STORE), at = (x: number, y: number) => direction(face, nodeAt(level, own.x0 + x), nodeAt(level, own.y0 + y)), half = CELLS / 2 * 2 ** level, seen = 640 * 1.8;
  const rings = RINGS.map(k => {
    const q = Math.min(k, level), a = 2 ** q;
    if (!q && !k) return { s: own, a: 1 };
    // As far as a ring is asked for, and no farther than half a face past the page.
    const far = Math.min(Math.min(seen, 2.5 * 4 ** (RINGS.indexOf(k)) * 1.8), CELLS / 2 * 2 ** level) / a, X0 = Math.floor(i * CELLS / a - far) - 1, Y0 = Math.floor(j * CELLS / a - far) - 1;
    return { s: madeHeights(m, face, level - q, X0, Y0, Math.ceil((i + 1) * CELLS / a + far) + 2 - X0, Math.ceil((j + 1) * CELLS / a + far) + 2 - Y0), a };
  });
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const o = (y + 1) * own.nx + x + 1, u = at(x + 1, y + 1), n = unit(add(u, scale(tangent(own, at, R, x + 1, y + 1), -1))), p = scale(u, R + own.h[o]!), e = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n)), f = cross(n, e);
    let sky = 0;
    for (let k = 0; k < WAYS; k++) {
      const c = Math.cos(k * 2 * Math.PI / WAYS), z = Math.sin(k * 2 * Math.PI / WAYS); let hi = 0;
      for (let q = 0, t = 2.5 * texel; q < 5; q++, t *= 4) {
        const v: V3 = [p[0] + t * (c * e[0] + z * f[0]), p[1] + t * (c * e[1] + z * f[1]), p[2] + t * (c * e[2] + z * f[2])], a = face >> 1, front = v[a]! * (face & 1 ? -1 : 1);
        if (front <= 0.2 * R) break;
        const { s, a: step } = rings[q]!, X = clamp((v[(a + 1) % 3]! / front + 1) * half / step - s.x0, 0, s.nx - 1.0001), Y = clamp((v[(a + 2) % 3]! / front + 1) * half / step - s.y0, 0, s.ny - 1.0001), I = Math.floor(X), J = Math.floor(Y), g = X - I, h = Y - J, b = J * s.nx + I;
        const up = (s.h[b]! * (1 - g) + s.h[b + 1]! * g) * (1 - h) + (s.h[b + s.nx]! * (1 - g) + s.h[b + s.nx + 1]! * g) * h - (len(v) - R);
        if (up > 0) hi = Math.max(hi, up / Math.hypot(up, t));
      }
      sky += 1 - hi * hi;
    }
    out[(y) * STORE + x] = sat(1 - sky / WAYS);
  }
  return out;
}
