import { scale } from '../../core/math/vec';
import { altitudeOver, type Figured } from '../../makers/land/planet-sites/land/ground/datum-radius';
import type { StarNote } from '../../search/distance/notes';
import type { Land } from '../../makers/land/planet-sites/land/ground/relief';
import type { PlaceAsked } from '../../universe/address/faces';
import { faceOf, finestLevel, onFace, texelM } from '../../core/math/geometry/cube';
import { two } from '../../core/math/det';
import { TEXEL_PX } from '../../engine/run/level/texels';
import { RAMP_SHARE } from '../../kinds/land/planet/land/ground/agreed';
import { tileForDirection } from '../../universe/address/tile-spot';
import type { GroundView } from '../../kinds/land/planet/land/ground/ask';
import { FACES, root } from '../../kinds/land/planet/land/page/first';
import type { PageName, PageTable } from '../../kinds/land/planet/land/page/table';

export interface LandingWish {
  frame: string;
  radiusM: number;
  // source: session/star-systems/lands.ts, the land of a world comes after the world itself
  land?: Land;
  asked: PlaceAsked;
  star?: StarNote;
  // source: OURS, what the eye will see once its ground is there
  view?: GroundView;
}

export function landingTiles(radiusM: number, eyeKm: GroundView['eye']): PageName[] {
  const path: PageName[] = [];
  for (let level = 1; level <= finestLevel(radiusM); level++) {
    path.push({ ball: 0, ...tileForDirection(eyeKm, radiusM, texelM(radiusM, level)) });
  }
  return path;
}

// source: OURS, the ground of a page passes over in its outer quarter to what it shares with those beside it, so where the eye stands in one the pages beside it tell its ground too; only the finest page that is drawn there does so, and the wider ones count as what those stand on
export function feetTiles(radiusM: number, eyeKm: GroundView['eye'], from = 1, to = finestLevel(radiusM)): PageName[] {
  const { face, u, v } = faceOf(eyeKm), pages = new Map<string, PageName>();
  const add = (name: PageName) => {
    for (let { face, level, i, j } = name; level > 0; level--, i >>= 1, j >>= 1) {
      const key = [face, level, i, j].join();
      if (pages.has(key)) return;
      pages.set(key, { ball: 0, face, level, i, j });
    }
  };
  for (const name of landingTiles(radiusM, eyeKm)) add(name);
  for (let level = Math.max(1, from); level <= Math.min(to, finestLevel(radiusM)); level++) {
    const off = 2 * RAMP_SHARE / two(level), cellM = texelM(radiusM, level);
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) add({ ball: 0, ...tileForDirection(onFace(face, u + x * off, v + y * off), radiusM, cellM) });
  }
  return [...pages.values()].sort((a, b) => a.level - b.level);
}

// source: choose.ts, a page is parted while its texels are wider than half of those asked for
export function finestUnder({ focalPx }: Pick<GroundView, 'focalPx'>, radiusM: number, clearanceM: number): number {
  let level = 0;
  while (level < finestLevel(radiusM) && texelM(radiusM, level + 1) > .5 * TEXEL_PX / focalPx * clearanceM) level++;
  return level;
}

// source: start preparing the descent within three body radii, measured from the centre.
const approaching = (distanceM: number, radiusM: number) => distanceM <= 3 * radiusM;

export function* forecastPages(table: PageTable, radiusM: number, view: GroundView, pages: Iterable<{ name: PageName; slot: number }>) {
  if (approaching(Math.hypot(...view.eye) * 1000, radiusM) && table.byLevel[0] === FACES.length) {
    for (const name of landingTiles(radiusM, view.eye)) yield { name, slot: table.find(name) };
  }
  yield* pages;
}

export class Landing {
  private near = false;
  private arrived = false;
  private startS = 0;
  private frame = 0;
  private readonly levels = new Map<number, { frame: number; ms: number }>();
  private settled?: { frame: number; ms: number };
  readyOnArrival?: number;
  needed = 0;
  lacking = 0;

  restart() { this.near = false; }

  follow(table: PageTable, { radiusM, land }: Figured, view: GroundView, nowS: number, ask?: (name: PageName, ahead: boolean) => void, needsTerms?: (slot: number) => boolean, picture?: number, final?: (slot: number) => boolean) {
    const distanceM = Math.hypot(...view.eye) * 1000;
    if (!approaching(distanceM, radiusM)) { this.near = false; this.lacking = 0; return; }
    const arrival = altitudeOver({ radiusM, land }, scale(view.eye, 1000)) <= WAIT_HIGH_M;
    if (!this.near || this.arrived && !arrival) {
      this.near = true;
      this.arrived = false;
      this.startS = nowS;
      this.frame = 0;
      this.levels.clear();
      this.settled = undefined;
      this.readyOnArrival = undefined;
    }
    this.frame++;
    const path = landingTiles(radiusM, view.eye);
    const record = (level: number) => {
      if (!this.levels.has(level)) this.levels.set(level, { frame: this.frame, ms: (nowS - this.startS) * 1000 });
    };
    let ready = 0;
    if (table.byLevel[0] === FACES.length) { record(0); ready = FACES.length; }
    let complete = final && ready > 0 && FACES.every(face => final(table.find(root(face))));
    for (const name of path) {
      const slot = table.find(name);
      if (slot >= 0) {
        record(name.level);
        ready++;
        if (picture !== undefined) table.want(slot, picture);
      }
      if (complete && (slot < 0 || !final!(slot))) complete = false;
      if (slot < 0 || needsTerms?.(slot)) ask?.(name, !arrival);
    }
    this.needed = FACES.length + path.length;
    this.lacking = this.needed - ready;
    if (complete && arrival) this.settled ??= { frame: this.frame, ms: (nowS - this.startS) * 1000 };
    if (arrival && !this.arrived) {
      this.arrived = true;
      this.readyOnArrival = ready;
    }
  }

  report() {
    return { needed: this.needed, readyOnArrival: this.readyOnArrival,
      share: this.readyOnArrival === undefined ? undefined : this.readyOnArrival / this.needed,
      first: Object.fromEntries(this.levels), settled: this.settled };
  }
}

// source: upper bound on planetary relief plus the approach clearance, in metres.
export const WAIT_HIGH_M = 30_000;
