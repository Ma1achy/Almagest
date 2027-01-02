import { stoneCover, COVER } from '../../terrain/relief/detail/rocks';
import { stoneBands } from '../../terrain/relief/detail/cover';
import { HEIGHT_CHANNELS, PEBBLES } from '../../surfaces/relief/height.ts';
import { crustT } from '../../surfaces/heat.ts';
import { STORE, direction, nodeAt, texelM } from '../../../../core/math/geometry/cube';
import { BRIGHT, lawOf, type MadeSheet, type MadeWorld } from './index';
import { PAINTED } from '../land/paint';
import { sat, scale } from '../../terrain/noise';
import { packCover, packShares, type Page } from '../land/pack';
import { weatheredPage } from './weathered';
import type { Sheet, World } from '../land/ground/relief';
import { closed } from './sky';
import type { Painting } from './heights';

// source: cloud/planet-land-2
const ROUGHEST = 0.5;

export function* dressMade(page: Page, source: Sheet, m: MadeWorld, face: number, level: number, i: number, j: number, world: World): Generator<void, Page> {
  const floor = typeof m.kind === 'string' && PEBBLES[m.kind];
  if (floor) {
    const s = source as MadeSheet;
    page.stones = { seed: world.seed, roughM: floor.rough, wearShare: floor.wash, totalStoneCover: COVER[m.old.kind]! };
    for (let k = 0; k < STORE * STORE; k++) {
      const o = (1 + Math.floor(k / STORE)) * s.nx + k % STORE + 1;
      const density = s.c[o * m.channels + HEIGHT_CHANNELS.stone]!;
      packCover(page, k, stoneBands(stoneCover(m.old.kind, density)));
    }
  }
  const { hidden, slopes } = yield* closed(m, face, level, i, j, source, world);
  if ('sent' in source) return yield* paintedPage(page, source as Painting, m, hidden);
  const s = source as MadeSheet, { x0, y0, nx: W } = s;
  const R = m.old.R, texel = texelM(R, level), n = STORE * STORE, K = page.rest.length;
  const hot = lawOf({ made: m.kind }).hot > 0;
  const shares = new Float64Array(n * K), sum = new Float64Array(K), alb = new Float64Array(K - 1), at = (x: number, y: number) => direction(face, nodeAt(level, x0 + x), nodeAt(level, y0 + y));
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    if (!x) yield;
    const o = (y + 1) * W + x + 1, k = y * STORE + x, d = at(x + 1, y + 1), ch = s.c.subarray(o * m.channels, (o + 1) * m.channels);
    alb.fill(0);
    const g = m.colour!.ground(scale(d, R + s.h[o]!), d, (s.reliefM ?? s.h)[o]!, slopes[k]!, ch, texel, alb), spread = Math.min(s.lost[o]! + g.rough, ROUGHEST);
    let dark = 1;
    for (let q = 0; q < K - 1; q++) { const v = Math.max(alb[q]!, 0) / BRIGHT; shares[k * K + q] = v; sum[q]! += v; dark -= v; }
    shares[k * K + K - 1] = Math.max(dark, 0); sum[K - 1]! += Math.max(dark, 0);
    page.height[2 * k + 1] = spread;
    page.state[4 * k] = 255; page.state[4 * k + 1] = Math.round(255 * hidden[k]!);
    if (hot) {
      const own = ch[HEIGHT_CHANNELS.c]! < 5.9;
      page.height[2 * k + 1] = own ? crustT(10 ** ch[HEIGHT_CHANNELS.c]!, ch[HEIGHT_CHANNELS.a]!) : ch[HEIGHT_CHANNELS.a]!; page.state[4 * k + 2] = own ? Math.round(255 * Math.sqrt(sat(ch[HEIGHT_CHANNELS.b]!))) : 0;
      page.cover[4 * k] = Math.round(255 * Math.sqrt(spread));
    }
  }
  if (s.skin && !hot) weatheredPage(page, s.skin, m, shares);
  else packShares(page, shares, sum);
  return page;
}

function* paintedPage(page: Page, s: Painting, m: MadeWorld, hidden: Float32Array): Generator<void, Page> {
  const W = s.nx, hot = lawOf({ made: m.kind }).hot !== 0;
  page.names = [PAINTED, 0, 0, 0, 0];
  page.soils = s.soils;
  page.soilNames = s.soilNames;
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    if (!x) yield;
    const o = (y + 1) * W + x + 1, k = y * STORE + x, spread = Math.min(s.lost[o]!, ROUGHEST), mean = (s.sent[3 * o]! + s.sent[3 * o + 1]! + s.sent[3 * o + 2]!) / 3;
    for (let c = 0; c < 3; c++) page.share[4 * k + c] = Math.round(255 * Math.sqrt(sat(s.sent[3 * o + c]!)));
    page.height[2 * k + 1] = hot ? s.warm![o]! : spread;
    if (hot) page.cover[4 * k] = Math.round(255 * Math.sqrt(spread));
    if (hot && s.lamp && s.lamp[3 * o]! > 0) { const v = 255 * s.lamp[3 * o]!, w = Math.round(v); page.state[4 * k + 1] = w; page.share[4 * k + 3] = Math.round(255 * (v - w + 0.5)); page.cover[4 * k + 3] = Math.round(255 * s.lamp[3 * o + 1]!); }
    if (hot && s.lamp) { page.cover[4 * k + 2] = Math.round(255 * Math.abs(s.lamp[3 * o + 2]!)); page.cover[4 * k + 1] = s.lamp[3 * o + 2]! < 0 ? 255 : 0; }
    page.state[4 * k] = 255; page.state[4 * k + 2] = Math.round(255 * (s.second?.[o] ?? 0));
    page.state[4 * k + 3] = Math.round(255 * sat(1 - (1 - hidden[k]!) * (1 - (s.crack?.[o] ?? 0) * 0.75 * (1 - mean))));
  }
  if (s.skin && !hot) weatheredPage(page, s.skin, m);
  return page;
}
