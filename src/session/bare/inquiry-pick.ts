import type { BareRequest, Inquiry } from '../../engine/bare-choice';
import { SCREEN, type FlatScene } from '../../engine/flat-scene';
import { FlatView, NEAR_M } from '../../engine/flat-view';
import type { FlatRows } from '../../engine/flat-rows';
import type { Choice, FrameReading } from '../../engine/world-level';
import { cameraFocalPx } from '../../core/camera';
import { lawsOf } from './inquiry-laws';
import type { BareSelection } from './selection';

// source: a mark's width and half as much again, as for the field pointer
const REACH_PX = 12;
const EMERGING = 8 | 16;
const GROUPS = ['triangle', 'line', 'mark'] as const;
const VERTICES = { triangle: 3, line: 2, mark: 1 };
const ORDER = { mark: 0, 'catalogue mark': 1, line: 2, triangle: 3 };

interface Point { x: number; y: number; depthM: number }
interface Hit { drawnAs: keyof typeof ORDER; offPx: number; depthM: number; pixel: readonly [number, number]; level: string; address: string; thing: string }

function projector(rows: Float32Array, width: number, height: number, focalPx: number) {
  return (floats: Float32Array, words: Uint32Array, at: number, emerging: boolean): Point | undefined => {
    const space = words[at + 7]!;
    if (space === SCREEN) return;
    const s = space * 24;
    const d = [0, 1, 2].map(k => floats[at + k]! - rows[s + k]! + (emerging ? 0 : floats[at + 4 + k]! - rows[s + 4 + k]!));
    const along = (row: number) => d[0]! * rows[s + row]! + d[1]! * rows[s + row + 1]! + d[2]! * rows[s + row + 2]!;
    const depth = rows[s + 19]! - along(16), depthM = depth * rows[s + 15]!;
    if (!(depthM > NEAR_M)) return;
    return { x: width / 2 + along(8) * focalPx / depth, y: height / 2 + along(12) * focalPx / depth, depthM };
  };
}

function toSegment([x, y]: readonly [number, number], a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y, long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / long)) : 0;
  return Math.hypot(a.x + t * dx - x, a.y + t * dy - y);
}
function toTriangle(at: readonly [number, number], [a, b, c]: Point[]) {
  const side = (p: Point, q: Point) => (q.x - p.x) * (at[1] - p.y) - (q.y - p.y) * (at[0] - p.x);
  const sides = [side(a!, b!), side(b!, c!), side(c!, a!)];
  if (sides.every(v => v >= 0) || sides.every(v => v <= 0)) return 0;
  return Math.min(toSegment(at, a!, b!), toSegment(at, b!, c!), toSegment(at, c!, a!));
}

const pixelOf = ({ x, y }: Point) => [Math.round(x), Math.round(y)] as const;

function hitsIn(out: FlatScene, reading: FrameReading, request: BareRequest, at: readonly [number, number]) {
  const { camera } = request, focalPx = cameraFocalPx(camera), view = new FlatView();
  view.update(camera, request.frames, out.spaces);
  const project = projector(view.rows.floats, camera.width, camera.height, focalPx);
  const made = reading.made ?? [], hits: Hit[] = [];
  const itemOf = (group: number, row: number) => {
    let low = 0, high = made.length;
    while (low < high) { const mid = low + high >> 1; if (made[mid]!.ends[group]! > row) high = mid; else low = mid + 1; }
    return made[low];
  };
  const marked = (floats: Float32Array, words: Uint32Array, i: number) => {
    const point = project(floats, words, i, !!(words[i + 10]! & EMERGING));
    if (!point) return;
    const widePx = Math.max(floats[i + 9]!, floats[i + 8]!, floats[i + 11]! * focalPx / point.depthM);
    return { offPx: Math.max(0, Math.hypot(point.x - at[0], point.y - at[1]) - widePx / 2), depthM: point.depthM, pixel: pixelOf(point) };
  };
  GROUPS.forEach((drawnAs, group) => {
    const rows: FlatRows = out.groups[group]!, size = VERTICES[drawnAs], owners = out.owners?.get(rows);
    for (let row = 0; row + size <= rows.count; row += size) {
      const i = row * rows.stride;
      let found: Pick<Hit, 'offPx' | 'depthM' | 'pixel'> | undefined;
      if (drawnAs === 'mark') found = marked(rows.floats, rows.words, i);
      else {
        const points = Array.from({ length: size }, (_, k) => project(rows.floats, rows.words, i + k * rows.stride, false));
        if (points.every(p => p !== undefined)) found = { offPx: size === 2 ? toSegment(at, points[0]!, points[1]!) : toTriangle(at, points), depthM: points[0]!.depthM, pixel: pixelOf(points[0]!) };
      }
      if (!found) continue;
      const item = itemOf(group, row);
      hits.push({ drawnAs, ...found, level: item?.level ?? 'overlay', address: item?.address ?? '', thing: owners?.[row] ?? '' });
    }
  });
  for (const { address, words } of out.beside ?? []) {
    const floats = new Float32Array(words.buffer, words.byteOffset, words.length);
    for (let i = 0; i < words.length; i += out.marks.stride) {
      const found = marked(floats, words, i);
      if (found) hits.push({ drawnAs: 'catalogue mark', ...found, level: reading.choices.find(c => c.address === address)?.level ?? 'web', address, thing: '' });
    }
  }
  return hits.sort((a, b) => a.offPx - b.offPx || ORDER[a.drawnAs] - ORDER[b.drawnAs] || a.depthM - b.depthM);
}

function brief(value: unknown, depth = 0): unknown {
  if (typeof value !== 'object' || value === null) return typeof value === 'bigint' ? String(value) : value;
  if (ArrayBuffer.isView(value)) return `[${value.byteLength} bytes]`;
  if (Array.isArray(value) && value.length > 6) return `[${value.length} entries]`;
  if (depth > 2) return '{…}';
  if (Array.isArray(value)) return value.map(v => brief(v, depth + 1));
  return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v !== 'function').slice(0, 16).map(([k, v]) => [k, brief(v, depth + 1)]));
}

function chosenOf(choice: Choice) {
  const { distanceM, radiusPx, errorPx } = choice;
  return { distanceM, radiusPx, errorPx, finerWanted: errorPx > 1 };
}

export async function picked(selection: BareSelection, request: BareRequest, reading: FrameReading, ask: Extract<Inquiry, { of: 'what' }>) {
  const { camera } = request;
  const at = ask.at ?? [camera.width / 2, camera.height / 2] as const;
  const wanted = ask.name?.toLowerCase();
  const all = hitsIn(selection.out, reading, request, at);
  const nameOf = (h: Hit) => `${h.level} ${h.address} ${h.thing} ${h.thing ? (selection.about(h.thing) as { kind?: string } | undefined)?.kind : ''}`.toLowerCase();
  const sized = reading.choices.filter(c => c.radiusPx > 0);
  const chosen = wanted === undefined ? undefined :
    sized.find(c => c.address.toLowerCase() === wanted) ?? sized.find(c => `${c.level} ${c.address}`.toLowerCase().includes(wanted));
  const hit: Hit | undefined = wanted === undefined ? all.find(h => h.offPx <= REACH_PX) : all.find(h => nameOf(h).includes(wanted)) ??
    (chosen && { drawnAs: 'mark', offPx: 0, depthM: chosen.distanceM, pixel: [-1, -1], level: chosen.level, address: chosen.address, thing: '' });
  if (!hit) return {
    at, hit: null,
    nearest: all[0] && { level: all[0].level, address: all[0].address, pixel: all[0].pixel, awayPx: Math.round(all[0].offPx) },
    levels: reading.chosen, names: reading.choices.slice(0, 20).map(c => `${c.level} ${c.address}`),
  };
  const choice = reading.choices.find(c => c.address === hit.address);
  const body = selection.scene?.spheres.find(s => hit.address.split('/').includes(s.id));
  const record = hit.thing ? selection.about(hit.thing) : body;
  const near = all.filter(h => h.offPx <= REACH_PX).map(h => `${h.level} ${h.thing || h.address}`);
  return {
    at,
    hit: { level: hit.level, address: hit.address, thing: hit.thing || undefined, drawnAs: hit.drawnAs,
      pixel: hit.pixel[0] < 0 ? undefined : hit.pixel, offPx: Math.round(hit.offPx * 10) / 10, depthM: hit.depthM },
    shown: choice && chosenOf(choice),
    record: brief(record),
    law: await lawsOf(hit.level, hit.thing ? (record as { kind?: string } | undefined)?.kind : undefined),
    waitsFor: reading.late.filter(name => hit.address && name.includes(hit.address)).slice(0, 8),
    alsoThere: [...new Set(near)].filter(n => n !== `${hit.level} ${hit.thing || hit.address}`).slice(0, 5),
  };
}
export type Picked = Awaited<ReturnType<typeof picked>>;
