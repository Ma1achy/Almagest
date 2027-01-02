import { HillPage, crustFields, type Waves } from '../../terrain/hills';
import { field, sampleFields } from '../../terrain/hills/layout';
import { blocksRemain, showsStamp, stampPatchCraters } from '../../terrain/craters-stamp';
import { fbm, len, lost, mix, scale, smooth, sub, type Vector3 } from '../core';
import { FIELDS, WORLD_FIELDS, type World } from '../worlds';
import { exposure, stamp, type Crater, type Ground } from './craters';
import { findLava, lava, soilShare, dustShare, lavaShort, sunkUnder, wrinkle, LEAST_WAY } from './mare';
import { BlockCover } from './regolith';
import { ventRelief, type Vents } from './vents';

interface Terrain {
  w: World;
  texel: number;
  craters: Crater[];
  ponds: { k: Crater; level: number }[];
  vents: Vents | null;
  bumps: readonly unknown[];
}

const width = sampleFields.length;
const highland = (seed: number): Waves => [4.5e4, 160, 1.1, seed + 100, 1];
const grains = (seed: number): Waves => [1, 0.012, 0.75, seed + 130, 0.004];
const shortestM = 1e4;

export function broadHighland(p: Vector3, texelM: number, seed: number): number {
  const [waveM, heightM, exponent, key] = highland(seed);
  return fbm(p, waveM, heightM, exponent, texelM, key, shortestM);
}

function point() {
  const g: Ground = { h: 0, n1: 0, fresh: 0, bared: 0, rubble: 0, cover: [] };
  return {
    p: [0, 0, 0] as Vector3, fields: new Float64Array(FIELDS), known: null as number | null,
    g, flow: { ...lava }, age: 0, blocks: new BlockCover(), mare: 0, dark: 0, h: 0, slope: 0,
  };
}
export type HighlandPoint = ReturnType<typeof point>;

function start(t: Terrain, a: HighlandPoint, heightAlone: boolean) {
  const { w, craters } = t, { p, g, fields: m, blocks } = a;
  findLava(craters, p, m[WORLD_FIELDS.flood]!, m[WORLD_FIELDS.aux]!, w.seed);
  a.age = lava.way > LEAST_WAY ? lava.n1 : 0;
  if (a.age > 0) Object.assign(a.flow, lava);
  g.h = g.rubble = g.bared = g.fresh = a.dark = a.mare = 0;
  g.n1 = m[WORLD_FIELDS.n1]!;
  g.heightAlone = heightAlone;
  g.creeps = true;
  g.blocks = heightAlone ? undefined : blocks.start(Math.min(g.n1, exposure(w.age)));
}

// source: OURS, the widest crater has the last word on the level in it and gives way to those on its rim, so no level ends at a line across a smaller crater
export function pondLevel(ponds: Terrain['ponds'], p: Vector3, level: number): number {
  for (let i = ponds.length - 1; i >= 0; i--) {
    const { k, level: own } = ponds[i]!;
    if (Math.abs(p[0] - k.c[0]) >= k.R || Math.abs(p[1] - k.c[1]) >= k.R || Math.abs(p[2] - k.c[2]) >= k.R) continue;
    level = mix(own, level, smooth(0.85, 1, len(sub(p, k.c)) / k.R));
  }
  return level;
}

function flood(t: Terrain, a: HighlandPoint, roughM: number, broadM: number) {
  const { w, texel } = t, { p, fields: m, g, age } = a;
  a.h = m[WORLD_FIELDS.h]! + (g.h + roughM);
  if (age <= 0) return;
  // source: ESTIMATE, lava loses its head on the way up through thicker crust, so its shore thins out
  const over = m[WORLD_FIELDS.sand]! - (m[WORLD_FIELDS.h]! + broadM);
  let lv = m[WORLD_FIELDS.sand]! + lavaShort(over, a.flow);
  a.h -= sunkUnder(over, a.flow);
  lv = pondLevel(t.ponds, p, lv);
  const soft = Math.max(12, texel * 0.05), depthM = lv - a.h;
  const mare = a.mare = smooth(-soft, soft, depthM);
  if (!g.heightAlone) a.dark = soilShare(depthM, p, w.seed) * (1 - dustShare(depthM, p, w.seed));
  const sunk = 45 * (1 - Math.exp(-Math.max(0, depthM) / 900)) * mare;
  const deep = mare * smooth(0, 250, depthM);
  a.h = mix(a.h, lv - sunk, mare);
  if (mare > 0 && t.vents) {
    const v = ventRelief(t.vents, w.R, p, texel);
    a.h += v * (v > 0 ? deep : mare);
  }
  if (deep > 0) a.h += deep * wrinkle(p, texel, w.seed);
  g.h = 0;
  g.fresh *= 1 - mare;
  if (g.blocks) {
    g.rubble! *= 1 - mare;
    g.bared! *= 1 - mare;
    a.blocks.flood(age, mare);
  }
  g.cover.length = 0;
  g.n1 = mix(g.n1, age, mare);
}

function finish(a: HighlandPoint, roughM: number, fineM: number) {
  if (a.age > 0) a.h += a.g.h;
  a.h += a.mare * roughM * 0.06 + fineM;
}

export function highlandAt(t: Terrain, p: Vector3, m: Float64Array, heightAlone: boolean) {
  const a = point(), broad = { shortestM, heightM: 0 };
  a.p = p;
  a.fields.set(m);
  start(t, a, heightAlone);
  const hit = (from: number, to: number) => stampPatchCraters(t.craters, p, t.texel, a.g, m[WORLD_FIELDS.n1]!, stamp, from, to);
  hit(a.age, 1e30);
  const height = ([l, h, exponent, seed, leastM]: Waves) => fbm(p, l, h, exponent, t.texel, seed, leastM, broad);
  const roughM = height(highland(t.w.seed));
  flood(t, a, roughM, broad.heightM);
  if (a.age > 0) hit(-1, a.age);
  finish(a, roughM, height(grains(t.w.seed)));
  a.slope = lost.v;
  return a;
}

function read(samples: Float64Array, at: number, g: Ground) {
  g.h = samples[at + field.h]!;
  g.n1 = samples[at + field.n1]!;
  g.fresh = samples[at + field.fresh]!;
  g.bared = samples[at + field.bared]!;
  g.rubble = samples[at + field.rubble]!;
}

function write(samples: Float64Array, at: number, g: Ground, young: boolean) {
  samples[at + field.n1] = g.n1;
  samples[at + field.fresh] = g.fresh;
  samples[at + field.bared] = g.bared!;
  samples[at + field.rubble] = g.rubble!;
  if (young && g.blocks) samples[at + field.soilM] = g.blocks.soilM;
}

export class Highland {
  private readonly page: HillPage;
  private readonly terrain: Terrain;
  private readonly points: HighlandPoint[] = [];
  private data = new Float64Array(0);

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.page = new HillPage(terrain.craters);
  }

  block(directions: Vector3[], horizon: boolean, interpolate?: (i: number, m: Float64Array) => number | null) {
    const t = this.terrain, count = directions.length, heightAlone = horizon && !t.bumps.length;
    const { w, texel, craters } = t, { points } = this;
    while (points.length < count) points.push(point());
    if (this.data.length < count * width) this.data = new Float64Array(count * width);
    const data = this.data.subarray(0, count * width);
    const lastN1 = points[0]!.blocks.lastN1;
    const stamps = craters.filter(k => showsStamp(k, texel, heightAlone));
    const young = !heightAlone && stamps.some(k => blocksRemain(k.n1, lastN1));
    if (!interpolate) crustFields(directions, w, points.map(a => a.fields));
    for (let i = 0; i < count; i++) {
      const a = points[i]!, d = directions[i]!, at = i * width;
      a.p = scale(d, w.R);
      a.known = interpolate ? interpolate(i, a.fields) : null;
      start(t, a, heightAlone);
      data.set(a.p, at + field.x);
      data[at + field.base] = a.g.n1;
      data[at + field.plainAge] = a.age;
      write(data, at, a.g, young);
    }
    this.page.block(data, stamps, texel, shortestM, highland(w.seed), grains(w.seed), lastN1, heightAlone, samples => {
      let later = false;
      for (let i = 0; i < count; i++) {
        const a = points[i]!, at = i * width;
        read(samples, at, a.g);
        flood(t, a, samples[at + field.roughM]!, samples[at + field.broadM]!);
        if (a.age > 0) {
          later = true;
          write(samples, at, a.g, young);
        }
      }
      return later;
    });
    for (let i = 0; i < count; i++) {
      const a = points[i]!, at = i * width;
      if (a.age > 0) read(data, at, a.g);
      finish(a, data[at + field.roughM]!, data[at + field.fineM]!);
      a.slope = data[at + field.slope]!;
    }
    return points;
  }
}
