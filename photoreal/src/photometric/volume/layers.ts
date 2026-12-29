/**
 * When and how a galaxy's stored picture is made again (closure.ts). For one eye it keeps light and dust in up to eight layers of depth, each a
 * rectangle of tiles. As the camera goes on, what lies before or behind a tile's own depth slides against it. Once a small share of the work is past
 * the limit, the picture passes to a new eye: tiles that are still good are moved over, the others marched. The work is spread over the frames before it
 * is needed. Nothing here draws or holds state.
 */
import { cameraFocalPx, cameraFrame, type CameraState } from '../../rosse-core/camera';
import { cameraRow, type Disc } from './closure';

export const TILE = 32;     // texels a side (tile-move.wgsl MV_TILE)
export const EDGE = 8;      // texels past a marched tile over which it fades into a moved one (MV_EDGE)
const TRACK = 8;            // tiles looked through for where a content stood
const RUN = 4;              // layers one march can part (dust-closure.wgsl CL_K)

type Vec = readonly number[];
const dot = (a: Vec, b: Vec) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const less = (a: Vec, b: Vec): number[] => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];

export interface LayerOptions {
  /** Slide in texels, times the share of the light that slides, at which a tile is spent. */
  wear: number;
  /** Share of the marching work that may be past that before a new eye is due. */
  over: number;
  /** Times a tile may be moved before it is marched again, and share of its light its filter may have lost by then, in levels of the picture. */
  moves: number; loss: number;
  /** Log change of image scale a tile bears. */
  zoom: number;
  /** Most layers, and the parallax one may span: texels for each radian the eye goes round. */
  most: number; span: number;
  /** Half-length of a galaxy's bright body and half-height of its thin disc, in its own units, and the angle off the way to its middle within which its nearest parts count. */
  body: number; thick: number; wide: number;
}
export const LAYER_DEFAULTS: LayerOptions = { wear: 0.12, over: 0.05, moves: 3, loss: 0.5, zoom: 0.15, most: 8, span: 185, body: 4.5, thick: 0.08, wide: 18 };

/**
 * Where the layers join: planes fixed in space across the way from the eye to the galaxy, at even steps of 1 / distance through what of it is seen, so
 * that each spans the same parallax. How many follows from that parallax alone: one for a small or far galaxy or a disc seen face on, eight for a near one edge on.
 * `cuts`: along `plane`, about the origin the camera is given in, front first.
 */
export function layerJoins(camera: CameraState, discs: readonly Disc[], o: LayerOptions = LAYER_DEFAULTS): { plane: number[]; cuts: number[] } {
  const d = discs[0]!, unit = Math.max(...discs.map(e => e.scale)), eye = less(cameraFrame(camera).eye, d.centre), D = Math.max(Math.hypot(...eye), 1e-9), plane = eye.map(x => x / D);
  const up = d.rotation.slice(6, 9), lift = Math.asin(Math.min(1, Math.abs(dot(plane, up)) / Math.hypot(...up))), h = D * Math.sin(lift), wide = o.wide * Math.PI / 180;
  // Half the depth of the bright body: a disc's own radius edge on, its thickness face on.
  const reach = Math.max(...discs.map(e => Math.hypot(...less(e.centre, d.centre)))) + (o.body * Math.cos(lift) + o.thick * Math.sin(lift)) * unit;
  // Distance at which a ray `e` below the disc's plane meets the height z.
  const meets = (e: number, z: number) => e > 0 ? Math.max(h + z * unit, 0.05 * unit) * Math.cos(wide) / Math.sin(e) : Infinity;
  const near = Math.max(D - reach, Math.min(D, meets(lift + wide, -o.thick)), 0.02 * unit), far = Math.max(Math.min(D + reach, meets(lift - wide, o.thick)), near + 1e-3 * unit);
  const texels = cameraFocalPx(camera) / 2 * D * (1 / near - 1 / far), n = Math.max(1, Math.min(o.most, Math.ceil(texels / o.span))), at = dot(plane, d.centre);
  return { plane, cuts: Array.from({ length: n - 1 }, (_, k) => at + D - 1 / (1 / near + (k + 1) / n * (1 / far - 1 / near))) };
}

/** Where a picture is seen from, and its focal length in texels. */
export interface Eye { at: Vec; focal: number }
export const eyeOf = (c: CameraState, scale = 1): Eye => ({ at: cameraFrame(c).eye, focal: cameraFocalPx(c) * scale / 2 });

/** The map between a picture's texels and space. */
export interface View { eye: Eye; point: (x: number, y: number, s: number) => number[]; texel: (p: Vec) => [number, number]; along: (p: Vec) => number }
/** `at`: the texel of the camera's image where the picture begins; distances along its rays are from the camera's own origin, as in the shaders. */
export function viewOf(c: CameraState, at: readonly [number, number] = [0, 0], scale = 1): View {
  const m = cameraRow(c, [0, 0, 0], at, scale), o = m.slice(12, 15), shift = m[15]!;
  const row = (i: number) => m.slice(4 * i, 4 * i + 3), right = row(0), up = row(1), back = row(2);
  return {
    eye: eyeOf(c, scale),
    point: (x, y, s) => { const a = (2 * x + 1 - m[3]!) / m[11]!, b = (2 * y + 1 - m[7]!) / m[11]!; return o.map((v, i) => v + (right[i]! * a + up[i]! * b) * (shift + s) - back[i]! * s); },
    texel: p => { const q = less(p, o), z = Math.max(shift - dot(q, back), 1e-9); return [(m[3]! + m[11]! * dot(q, right) / z) / 2 - 0.5, (m[7]! + m[11]! * dot(q, up) / z) / 2 - 0.5]; },
    along: p => -dot(less(p, o), back),
  };
}

/** What one tile of a layer shows. */
export interface Cell {
  /** The middle of its content, and that content's spread along the ray times the share of the light it carries. */
  p: Vec; spread: number;
  /** The eye it was marched for, how often it was moved since, and what the filter took of its fine light, in levels. */
  from: Eye; moves: number; loss: number;
  /** Work of marching it. */
  cost: number;
}
/** How far a tile's content slides against itself, seen from `eye`, weighted: 1 is the limit. A change of scale counts too: it is as sharp as the picture it was marched in. */
export function wear(c: Cell, eye: Eye, o: LayerOptions): number {
  const a = less(c.from.at, c.p), b = less(eye.at, c.p), m = Math.max(Math.hypot(...a), 1e-9), n = Math.max(Math.hypot(...b), 1e-9);
  const sin = Math.hypot(a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!) / m / n;
  return Math.max((dot(a, b) > 0 ? sin : 1) * c.spread * eye.focal / n / o.wear, Math.abs(Math.log(eye.focal / n * m / c.from.focal)) / o.zoom);
}
/** Share of the marching work that lies in tiles past the limit. */
export function overdue(cells: Iterable<Cell>, eye: Eye, o: LayerOptions): number {
  let all = 0, late = 0;
  for (const c of cells) { all += c.cost; if (wear(c, eye, o) > 1) late += c.cost; }
  return all ? late / all : 0;
}
/** Frames of a motion, up to `most`, before more than the share allowed is overdue. */
export function lasts(cells: readonly Cell[], ahead: (n: number) => Eye, most: number, o: LayerOptions): number {
  let lo = 0, hi = most + 1;
  while (hi - lo > 1) { const n = lo + hi >> 1; if (overdue(cells, ahead(n), o) <= o.over) lo = n; else hi = n; }
  return lo;
}
/** The frame a picture made anew is for, if it is first shown at frame `due`: as far on as freshly marched tiles stay good either way. */
export function aim(cells: readonly Cell[], ahead: (n: number) => Eye, due: number, most: number, o: LayerOptions): number {
  let lo = 0, hi = most + 1;
  while (hi - lo > 1) { const n = lo + hi >> 1, from = ahead(due + n); if (overdue(cells.map(c => ({ ...c, from })), ahead(due), o) <= o.over) lo = n; else hi = n; }
  return due + lo;
}

/** A layer's tiles: a rectangle of the picture's grid of tiles, row by row; null: nothing there. */
export interface Layer { x: number; y: number; w: number; h: number; cells: (Cell | null)[] }
export const cellAt = (l: Layer, x: number, y: number): Cell | null => x < l.x || y < l.y || x >= l.x + l.w || y >= l.y + l.h ? null : l.cells[(y - l.y) * l.w + x - l.x]!;

export interface Move { layer: number; x: number; y: number; flags: number }
/**
 * Layers of a tile, marched in one go with the strips past those of its sides (bits as in Move.flags) where the tile beside it is moved. The i-th takes
 * all from join `joins[i]` to `joins[i + 1]`, counting the near end as 0: light in a layer the tile does not store goes to the nearest one it does, so none is lost.
 */
export interface March { x: number; y: number; layers: number[]; joins: number[]; sides: number; cost: number }
/** One row of tiles: marched, and then the row before it put together, whose neighbours are all there. */
export interface Row { marches: March[]; moves: Move[]; cost: number }
export interface Renewal { layers: Layer[]; rows: Row[]; cost: number; marched: number }

export interface Prices { move: number }
/** What there is before anything was marched: the content expected in a layer of a tile, or null. */
export type Guess = (layer: number, x: number, y: number) => Cell | null;

/**
 * Pass a picture over to a new eye. `old`: its layers and view, with the same joins; none for a first picture. `use`: the eyes it will be shown to, the
 * first and the last. `grid`: its size in tiles. `spans`: from where to where along the new view each layer can hold anything. `held`: the old picture holds that texel of its own image.
 */
export function renew(old: { layers: readonly Layer[]; view: View; held: (x: number, y: number) => boolean } | null, view: View, grid: readonly [number, number], spans: readonly (readonly [number, number])[], use: readonly Eye[], guess: Guess, price: Prices, o: LayerOptions = LAYER_DEFAULTS): Renewal {
  const [nx, ny] = grid, S = spans.length, now: (Cell | null)[][] = [], fresh: Uint8Array[] = [];
  for (let k = 0; k < S; k++) {
    const cells: (Cell | null)[] = Array(nx * ny).fill(null), march = new Uint8Array(nx * ny); now.push(cells); fresh.push(march);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const i = y * nx + x, mid = TILE / 2 - 0.5;
      let found = null as Cell | null, all = !!old;
      if (old) for (const [u, v] of [[mid, mid], [0, 0], [TILE - 1, 0], [0, TILE - 1], [TILE - 1, TILE - 1]] as const) {
        // Where this ray's content stood: along its track through the old layer, a tile that lies where it was looked for.
        const [near, far] = spans[k]!, a = old.view.texel(view.point(x * TILE + u, y * TILE + v, near)), b = old.view.texel(view.point(x * TILE + u, y * TILE + v, far));
        if (!old.held(...a) || !old.held(...b)) all = false;
        const n = Math.min(TRACK, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / TILE)); let c: Cell | null = null, s = 0;
        for (let j = 0; j <= n && !c; j++) {
          const at = j && n ? old.view.texel(view.point(x * TILE + u, y * TILE + v, near + (far - near) * j / n)) : a, q = cellAt(old.layers[k]!, Math.floor(at[0] / TILE), Math.floor(at[1] / TILE));
          if (!q) continue;
          s = view.along(q.p); const to = old.view.texel(view.point(x * TILE + u, y * TILE + v, s));
          if (Math.max(Math.abs(to[0] - at[0]), Math.abs(to[1] - at[1])) <= TILE) c = q;
        }
        // Of several, the one that wears worst speaks for the tile.
        if (c && (!found || worst(c, use, o) > worst(found, use, o))) found = { ...c, p: view.point(x * TILE + mid, y * TILE + mid, s), moves: Math.max(c.moves, found?.moves ?? 0), loss: Math.max(c.loss, found?.loss ?? 0) };
      }
      const c = found ?? (all ? null : guess(k, x, y));
      if (!c) continue;
      if (!all || !found || c.moves >= o.moves || c.loss + c.loss / Math.max(1, c.moves) > o.loss || worst(c, use, o) > 1) { march[i] = 1; cells[i] = { ...c, from: view.eye, moves: 0, loss: 0 }; }
      else cells[i] = { ...c, moves: c.moves + 1 };
    }
  }
  const layers = now.map((cells): Layer => {
    let x0 = nx, y0 = ny, x1 = 0, y1 = 0;
    cells.forEach((c, i) => { if (c) { const x = i % nx, y = (i - x) / nx; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); } });
    if (x1 <= x0) return { x: 0, y: 0, w: 0, h: 0, cells: [] };
    const out: Layer = { x: x0, y: y0, w: x1 - x0, h: y1 - y0, cells: [] };
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) out.cells.push(cells[y * nx + x]!);
    return out;
  });
  const isFresh = (k: number, x: number, y: number) => x >= 0 && y >= 0 && x < nx && y < ny && fresh[k]![y * nx + x] === 1;
  const isMoved = (k: number, x: number, y: number) => x >= layers[k]!.x && y >= layers[k]!.y && x < layers[k]!.x + layers[k]!.w && y < layers[k]!.y + layers[k]!.h && fresh[k]![y * nx + x] === 0;
  /** Bits of the eight tiles beside one for which `is` holds, as tile-move.wgsl numbers them. */
  const around = (is: typeof isFresh, k: number, x: number, y: number) => { let f = 0; for (let i = 0; i < 9; i++) if (i !== 4 && is(k, x + i % 3 - 1, y + Math.floor(i / 3) - 1)) f |= 1 << (i > 4 ? i : i + 1); return f; };
  const rows: Row[] = []; let marched = 0;
  for (let y = 0; y <= ny; y++) {
    const row: Row = { marches: [], moves: [], cost: 0 };
    if (y < ny) for (let x = 0; x < nx; x++) {
      const kept = now.flatMap((cells, k) => cells[y * nx + x] ? [k] : []), ends = parts(kept, S); let run: March | null = null;
      kept.forEach((k, i) => {
        if (!isFresh(k, x, y)) { run = null; return; }
        if (!run || run.layers.length === RUN) row.marches.push(run = { x, y, layers: [], joins: [ends[i]!], sides: 0, cost: 0 });
        run.layers.push(k); run.joins.push(ends[i + 1]!); run.sides |= around(isMoved, k, x, y); run.cost += now[k]![y * nx + x]!.cost;
      });
    }
    for (const m of row.marches) { m.cost *= texels(m.sides) / TILE ** 2; row.cost += m.cost; marched += m.cost; }
    if (y > 0) for (let k = 0; k < S; k++) { const l = layers[k]!; if (y - 1 >= l.y && y - 1 < l.y + l.h) for (let x = l.x; x < l.x + l.w; x++) { row.moves.push({ layer: k, x, y: y - 1, flags: +isFresh(k, x, y - 1) | around(isFresh, k, x, y - 1) }); row.cost += price.move; } }
    rows.push(row);
  }
  return { layers, rows, marched, cost: rows.reduce((a, r) => a + r.cost, 0) };
}
/** Between which of `S` layers' joins each stored one takes the light. */
export function parts(kept: readonly number[], S: number): number[] { return kept.length ? [0, ...kept.slice(1).map((k, i) => k - Math.floor((k - kept[i]! - 1) / 2)), S] : []; }
const worst = (c: Cell, use: readonly Eye[], o: LayerOptions) => Math.max(...use.map(e => wear(c, e, o)));
/** Texels marched for a tile with strips past these sides. */
export function texels(sides: number): number {
  let n = TILE ** 2;
  for (let i = 0; i < 9; i++) if (i !== 4 && sides & 1 << (i > 4 ? i : i + 1)) n += i % 2 ? EDGE * TILE : EDGE ** 2;
  return n;
}
