import { CELLS, STORE, direction, finestLevel, texelM } from '../../../core/cube';
import { projectView, segment, type LevelMark, type Stroke } from '../../../engine/level';
import { TEXEL_PX, type GroundView } from './ask';
import { chosenPages, type Read } from './choose';
import type { LandStore } from './store';
import type { PageTable } from './table';

export function patches(table: PageTable, reads: Read[]) {
  const leaves = new Map<number, boolean>();
  for (const r of reads) {
    if (r.when) continue;
    let slot = r.slot, up = r.name;
    while (slot < 0 && up.level) {
      up = { ...up, level: up.level - 1, i: up.i >> 1, j: up.j >> 1 };
      slot = table.find(up);
    }
    if (slot < 0) continue;
    const late = slot !== r.slot || table.shown(slot) < 1;
    if (!leaves.has(slot) || late) leaves.set(slot, late);
  }
  const children = new Map<number, number>();
  for (const slot of leaves.keys()) if (table.shown(slot) >= 1) {
    const parent = table.above(slot);
    children.set(parent, (children.get(parent) ?? 0) + 1);
  }
  for (const [parent, n] of children) if (n === 4) leaves.delete(parent);
  return leaves;
}

export function groundMarks(land: LandStore): LevelMark[] {
  const marks: LevelMark[] = [], { table } = land;
  for (const g of land.grounds) {
    const v = g.before;
    if (!v || g.faces !== 6) continue;
    const selected = chosenPages?.get(table)?.get(g.row);
    if (!selected) continue;
    const { reads, heights, texelPx, floorKm } = selected;
    const eyeKm = Math.hypot(...v.eye);
    const radiusM = g.sphere.radiusM, finest = finestLevel(radiusM);
    for (const [slot, late] of patches(table, reads)) {
      const { face, level, i, j } = table.nameOf(slot);
      const radiusKm = radiusM / 1000 + (heights.low[slot]! + heights.high[slot]!) / 2;
      const pos = (a: number, b: number) => direction(face, 2 * (i+a) / 2 ** level - 1, 2 * (j+b) / 2 ** level - 1);
      const centre = onView(v, pos(.5,.5), radiusKm), depthM = Math.hypot(...centre) * 1000;
      const screen = { width: v.widthPx, height: v.heightPx, focal: v.focalPx };
      const p = projectView(screen, centre), lines: Stroke[] = [];
      const n = Math.max(1, CELLS / 2 ** level);
      // source: reads in ask.ts, both sight lines tangent to the lowest ground
      const horizonKm = eyeKm * Math.cos(Math.acos(Math.min(1, floorKm / eyeKm)) + Math.acos(Math.min(1, floorKm / radiusKm)));
      const edge = (a: number, b: number) => {
        const normal = pos(a,b);
        const toward = normal.reduce((s, x, k) => s + x * v.eye[k]!, 0) - horizonKm;
        return { at: onView(v, normal, radiusKm), toward };
      };
      for (const side of [0, 1]) for (const vertical of [false, true]) {
        const point = (i: number) => vertical ? edge(side, i/n) : edge(i/n, side);
        let a = point(0);
        for (let k = 1; k <= n; k++) {
          const b = point(k);
          if (a.toward >= 0 && b.toward >= 0) lines.push(...segment(screen, a.at, b.at));
          else if (a.toward >= 0 || b.toward >= 0) {
            const t = a.toward / (a.toward - b.toward);
            const horizon = a.at.map((x, i) => x + t * (b.at[i]! - x));
            lines.push(...segment(screen, a.toward >= 0 ? a.at : b.at, horizon));
          }
          a = b;
        }
      }
      if (!lines.length) continue;
      const errorPx = texelM(radiusM, level) * Math.max(...pos(.5,.5).map(Math.abs)) ** 1.5 * v.focalPx / depthM;
      marks.push({ ...p ?? lines[0]![0], depthM, radiusPx: 0, lines, answer: {
        what: g.sphere.id, level, levels: finest + 1, why: late ? 'not ready' : texelPx > TEXEL_PX ? 'budget' : 'error',
        errorPx, allowedPx: texelPx, samples: CELLS ** 2, bytes: STORE ** 2 * Object.keys(land.tiles).length * 4 } });
    }
  }
  return marks;
}

function onView(v: GroundView, n: readonly number[], radiusKm: number) {
  return v.axes.map(a => a.reduce((s,x,i) => s + x * (n[i]! * radiusKm - v.eye[i]!), 0));
}
