import { ERROR_PX, inPixels, wanted } from '../choose';
import type { Seen } from '../items';
import { projectView, type LevelAnswer, type LevelMark, type Screen } from '../level';
import { NEAR_M, cornersOf, parts } from './draws';
import type { Draw } from './draw';
import { POINT, type Far } from './points';

export function thingLevel(s: Seen, level: number, focalPx: number, allowedPx: number, corners: number): LevelAnswer {
  const { kind, item: { data } } = s.entry, levels = kind.levels, point = Number(!!kind.point);
  const distanceM = Math.max(NEAR_M, s.distM);
  const want = wanted(levels, data, inPixels(distanceM, focalPx, allowedPx));
  const budget = allowedPx > ERROR_PX && wanted(levels, data, inPixels(distanceM, focalPx, ERROR_PX)) > level;
  return { what: kind.id, levels: levels.length + point, level: level + point, allowedPx,
    why: level < want ? 'not ready' : budget ? 'budget' : 'error',
    errorPx: levels[level]!.error(data).lengthM * focalPx / distanceM, corners, bytes: levels[level]!.bytes(data) };
}

export function thingMarks(screen: Screen, view: string, draws: readonly Draw[], points: readonly Far[], allowedPx: number) {
  const marks: LevelMark[] = [];
  for (const { seen: s } of points) {
    const { kind } = s.entry, p = projectView(screen, s.at);
    if (kind.id !== view || !p) continue;
    const radiusPx = s.entry.reachM * screen.focal / s.originM;
    marks.push({ ...p, depthM: s.originM, radiusPx, answer: { what: kind.id, level: 0, levels: kind.levels.length + 1,
      why: 'size', errorPx: radiusPx, samples: 1, form: 'point', bytes: POINT.words * Uint32Array.BYTES_PER_ELEMENT } });
  }
  const runs = new Map<Seen, Map<number, Seen>>();
  for (const d of draws) {
    const s = d.seen;
    if (s.entry.kind.id !== view || !d.box) continue;
    const { x0, x1, y0, y1 } = d.box;
    const whole = d.level === 0 || !!s.entry.kind.levels[d.level]!.whole;
    if (!whole && !runs.has(s)) runs.set(s, new Map(parts(s, false).map(p => [p.first, p])));
    const part = whole ? s : runs.get(s)!.get(d.first)!;
    const answer = thingLevel(part, d.level, screen.focal, allowedPx, cornersOf(d));
    const corners = [{ x:x0, y:y0 }, { x:x1, y:y0 }, { x:x1, y:y1 }, { x:x0, y:y1 }];
    marks.push({ answer, x: (x0+x1)/2, y: (y0+y1)/2, depthM: part.originM, frontM: part.distM, radiusPx: Math.min(x1-x0, y1-y0)/2,
      lines: corners.map((p,i) => [p, corners[(i+1)%4]!]), label: view.replaceAll('-', ' ') });
  }
  return marks;
}
