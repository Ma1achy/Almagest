import type { BodyPass } from './body/pass';
import type { DustVolume } from './volume/dust-volume';
import type { NearGroups } from '../makers/galaxy/subsystems/near-groups';
import type { BodyFrame } from './body/frame';
import type { PartLayer } from './body/parts';
import type { BodyScene } from './body/scene';
import type { ItemHost } from './surface/host';

interface Preparing { readonly holding: boolean }

export function unrefinedCounts(activeL0: number, maxBlocks: number, baseStarCount: number) {
  return {
    hierarchy: {
      activeL0, activeL1: 0, activeL2: 0, residentBlocks: 0, maxBlocks, cacheHits: 0,
      cacheMisses: 0, spawnsThisFrame: 0, visibleBricks: 0, culledBricks: 0,
    },
    starfield: { baseStarCount, dynamicPrimCount: 0, activeOctreeLevels: 0, cachedCells: 0, cellHits: 0, cellMisses: 0 },
  };
}

export function holdFrame(pass: BodyPass, start?: Preparing, items?: Preparing, near?: Preparing, dust?: DustVolume): boolean {
  const tree = dust?.enabled && dust.vt;
  return !!(start?.holding || pass.holding || pass.scene && pass.land.holding || items?.holding ||
    near?.holding || tree && tree.holding);
}

export interface Contents {
  parts: string[];
  counts: Record<string, number>;
  radiusPx: Record<string, number>;
  dropped: Record<string, number>;
}

export function bodyContents(f: BodyFrame, scene: BodyScene, layers: readonly PartLayer[], land: BodyPass['land'], air: boolean, mist: number): Contents {
  const parts = layers.map(l => l.part.id);
  const counts: Record<string, number> = { balls: f.order.length };
  const radiusPx: Record<string, number> = {};
  const dropped: Record<string, number> = { balls: scene.omittedBalls ?? 0, ground: scene.omittedGrounds ?? 0, air: scene.omittedAir ?? 0, mist };
  for (const [row, s] of f.order.entries()) {
    const perM = f.focal / (Math.hypot(...f.eyeKm[row]!) * 1e3);
    radiusPx[s.id] = s.radiusM * perM;
    if (s.ring) radiusPx['rings/' + s.id] = s.ring.outer * perM;
    counts['balls/' + s.id] = 1;
    radiusPx['balls/' + s.id] = radiusPx[s.id]!;
    if (s.air) dropped.air = (dropped.air ?? 0) + 1;
    if (s.land && land.row(s.id) !== undefined) counts['ground/' + s.id] = 1;
  }
  counts.pages = land.made.read - land.made.late;
  if (dropped.air) {
    counts.air = Number(air);
    dropped.air -= counts.air;
  }
  for (const l of layers) {
    if (l.count !== undefined) counts[l.part.id] = l.count;
    if ('threads' in l && typeof l.threads === 'number') counts.threads = l.threads;
    if ('seaDrawn' in l) counts.sea = Number(l.seaDrawn);
    if ('cloudsDrawn' in l) counts.clouds = Number(l.cloudsDrawn);
    if (l.omitted) dropped[l.part.id] = l.omitted;
    for (const id of l.drawnIds ?? []) {
      const key = l.part.id + '/' + id;
      counts[key] = 1;
      const radius = radiusPx[key.slice(0, key.lastIndexOf('/'))];
      if (radius !== undefined) radiusPx[key] = radius;
    }
  }
  return { parts, counts, radiusPx, dropped };
}

export function displayed(pass: BodyPass, items: ItemHost, dust: DustVolume, near: NearGroups, prior?: Contents): Contents {
  const body = pass.contents, state = items.state, tree = dust.enabled ? dust.vt : undefined;
  if (pass.scene && !body && prior) return prior;
  const counts = { ...body?.counts, ...items.on && items.visible.submitted && items.visible.counts, ...tree?.counts,
    skyTiles: Number(!!tree && dust.skyShown), skyPage: Number(!!tree && !dust.skyShown && dust.paged),
    nearStars: dust.nearReach ? near.submitted : 0 };
  if (body) Object.assign(counts, {
    mist: body.parts.includes('mist') ? pass.drops?.[0] ?? 0 : 0, lamps: pass.drops?.[2] ?? 0,
  });
  return {
    parts: body?.parts ?? [], radiusPx: body?.radiusPx ?? {}, counts,
    dropped: { ...body?.dropped, ...tree?.omitted, things: state.over, runs: state.cut, rows: state.noRoom, ...items.visible.omitted,
      mist: items.visible.mist.dropped + (body?.dropped.mist ?? 0), nearStars: dust.nearReach ? near.omitted : 0 },
  };
}

export function droppedLine(frame?: Contents): string {
  const entries = Object.entries(frame?.dropped ?? {}).filter(([, n]) => n);
  return entries.length ? 'Left out ' + entries.map(([what, n]) => what + ' ' + n).join(', ') : '';
}
