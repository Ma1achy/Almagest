/**
 * The way inward as levels of one thing (docs/ports/port-inner-zoom.md). A thing is a sheet: x to the right and y up as its old pictures show it, z towards the eye, in metres
 * from the address the way ends at. Each STAGE is one old maker with the widths of view it serves and where its own middle lies on the sheet; from stage to stage the eye
 * changes, over part of a decade, as clip.py let it. A PAGE is what a maker draws of one window. Pages stand a half step of two apart, as the keys of the old film did.
 */
import type { Eye } from './eyes';

/** `unit`: metres in one of the maker's lengths. `at`: the sheet's origin in the maker's lengths; `turn`: its x axis on the sheet, anticlockwise. `down`: view, m, where the next stage takes over, over `wide` decades. */
export interface Stage { id: string; unit: number; at: readonly [number, number]; turn: number; down: number; wide: number; /** By width of view, m, from the widest: eye, and what is seen, in plain words. */ says: readonly (readonly [from: number, eye: Eye, what: string])[]; /** Worked out for the view, not a page. */ live?: true; /** Its own light, whatever the hour; without it the sun's. */ lamp?: false }
/** Where the middle of the old picture lies at a width of view, m on the sheet; the turn follows the stage. `lean`: how far the eye stands below the upright, radians. */
interface Key { field: number; x: number; y: number; turn: number; lean?: number }
export interface Ladder { id: ThingId; name: string; /** Width of the widest page, m, and half the sheet that is anything, m. */ widest: number; half: readonly [number, number]; /** Its middle, m from the address. */ middle: readonly [number, number]; stages: readonly Stage[]; keys: readonly Key[]; /** Narrowest view with a picture, m. */ least: number; /** Widest view one goes back to from here, m; absent: that of all things. */ most?: number }
export type ThingId = 'leaf' | 'pond' | 'cells' | 'swarm';

const turned = (x: number, y: number, a: number): [number, number] => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

// ---- the leaf. The chloroplast of the first pore's guard cell (leaf.ts, PLASTID), and in it the end of the pile whose sacks the ice shows, 46 nm past that picture's middle.
const PLASTID = { x: -2.540955354602276, y: 4.651187578018975, turn: 0.12186099528335037 }, PILE = [0.169, 0.0203] as const, inSkin = turned(PILE[0], PILE[1], PLASTID.turn);
/** The sheet's origin, the magnesium atom, from the middle of the first pore, um. */
const ORIGIN = [PLASTID.x + inSkin[0], PLASTID.y + inSkin[1]] as const, slice = turned(-PILE[0] * 1e-6, -PILE[1] * 1e-6, PLASTID.turn), pore = { x: -ORIGIN[0] * 1e-6, y: -ORIGIN[1] * 1e-6, turn: 0 };
/** Of the whole molecule in its old picture (leaf.ts, MOLECULE), angstrom. */
const MOLECULE = { field: 59.98152313762127, x: -0.08018042658294755, y: -12.072758385539958 }, whole = turned(MOLECULE.x * 1e-10, MOLECULE.y * 1e-10, PLASTID.turn);
const T = PLASTID.turn;
const LEAF: Ladder = {
  id: 'leaf', name: 'Leaf', widest: 0.23, half: [0.115, 0.08625], middle: [0, 0], least: 1.7e-14,
  stages: [
    { id: 'against', unit: 1e-6, at: ORIGIN, turn: 0, down: 3.2e-3, wide: 0.6, lamp: false, says: [[1, 'camera', 'A leaf against a low sun'], [0.03, 'macro', 'The net of veins: no green cell far from water']] },
    { id: 'dic', unit: 1e-6, at: ORIGIN, turn: 0, down: 71e-6, wide: 0.4, says: [[1, 'light', 'The under side: skin cells like a jigsaw, breathing pores'], [3.7e-4, 'light', 'Pores, each held by two green guard cells']] },
    { id: 'glow', unit: 1e-6, at: ORIGIN, turn: 0, down: 14.8e-6, wide: 0.5, says: [[1, 'fluorescence', "Chlorophyll's own deep red; walls dyed blue"]] },
    { id: 'plastid', unit: 1e-6, at: PILE, turn: T, down: 0.39e-6, wide: 0.5, says: [[1, 'tem', 'One chloroplast: piles of membrane, starch (pale)'], [2.5e-6, 'tem', 'One pile: flat sacks, 15.7 nm apart']] },
    { id: 'frozen', unit: 1e-9, at: [0, 0], turn: T, down: 113e-9, wide: 0.2, says: [[1, 'cryo', 'Each sack: two skins and the gap between']] },
    { id: 'membrane', unit: 1e-9, at: [0, 0], turn: T, down: 19.5e-9, wide: 0.6, says: [[1, 'probe', 'The face of a sack: photosystem II in pairs']] },
    { id: 'metal', unit: 1e-10, at: [0, 0], turn: T, down: 0, wide: 1, says: [[1, 'drawn', 'One chlorophyll a: a flat ring round magnesium, and its oily tail'], [1.7e-9, 'drawn', 'Magnesium held by four nitrogens'], [1.6e-10, 'drawn', 'The electrons of one magnesium atom'], [2e-12, 'drawn', 'An even mist of electrons; the nucleus is a point'], [2e-13, 'drawn', 'The nucleus of magnesium-24, by its charge']] },
  ],
  keys: [{ field: 34e-6, ...pore }, { field: 6.4e-6, x: slice[0], y: slice[1], turn: T }, { field: 1e-6, x: slice[0], y: slice[1], turn: T }, { field: 150e-9, x: 0, y: 0, turn: T }, { field: 85e-9, x: 0, y: 0, turn: T }, { field: MOLECULE.field * 1e-10, x: whole[0], y: whole[1], turn: T }, { field: 6.6e-10, x: 0, y: 0, turn: T }],
};

// ---- the drop. One of its bacteria (pond.ts, the rod of number ROD.i) is the one of sea.py's ice; the way ends in the middle of it, where crowd.cpp's room lies.
/** Place, um, and turn of that rod in the drop; tests/unit/small/ladder.test.ts holds it to the maker. */
export const ROD = { i: 812, x: 212.86340692313388, y: -35.75804352294654, turn: 3.517482457314618 - Math.PI };
/** The middle of the bacterium in its own old picture, nm: on its axis, which lies 20 nm under that maker's own. */
const CELL = [-40 + 20 * Math.sin(0.5), -30 - 20 * Math.cos(0.5)] as const, R = ROD.turn - 0.5, ice = turned(-CELL[0] * 1e-9, -CELL[1] * 1e-9, R);
const POND: Ladder = {
  id: 'pond', name: 'Pond water', widest: 2.4e-3, half: [0.75e-3, 0.5e-3], middle: [-ROD.x * 1e-6, -ROD.y * 1e-6], least: 2e-8,
  stages: [
    { id: 'pond', unit: 1e-6, at: [ROD.x, ROD.y], turn: 0, down: 4e-6, wide: 0.5, says: [[1, 'dark field', 'A drop of pond water: green threads, a rolling colony, desmids, diatoms, a hunter with cilia'], [4e-5, 'dark field', 'Bacteria: light cannot show more of them']] },
    { id: 'ice', unit: 1e-9, at: CELL, turn: R, down: 0.24e-6, wide: 0.2, says: [[1, 'cryo', 'A bacterium, and the viruses that hunt it']] },
    { id: 'cell', unit: 1e-9, at: [0, 0], turn: R, down: 0, wide: 1, live: true, says: [[1, 'drawn', 'Inside a bacterium: ribosomes tan, transfer RNA gold, DNA blue, small proteins white; colours are signs']] },
  ],
  keys: [{ field: 1.5e-3, x: -ROD.x * 1e-6, y: -ROD.y * 1e-6, turn: 0 }, { field: 6e-5, x: 0, y: 0, turn: 0 }, { field: 4e-6, x: 0, y: 0, turn: R }, { field: 1.25e-6, x: ice[0], y: ice[1], turn: R }, { field: 6e-7, x: 0, y: 0, turn: R }, { field: 130e-9, x: 0, y: 0, turn: R, lean: Math.atan2(71.5, 255) }],
};
// ---- cells of Astrophage over their star (star-life/cell): a room that is walked, not a sheet; its middle is the first cell's. x to the right, y away from the star.
const CELLS: Ladder = { id: 'cells', name: 'Astrophage', widest: 6e-4, half: [3e-4, 3e-4], middle: [0, 0], least: 4e-6, most: 6e-4,
  stages: [{ id: 'cells', unit: 5e-6, at: [0, 0], turn: 0, down: 0, wide: 1, live: true, says: [[1, 'light', 'Cells of Astrophage, 10 µm across: black carbon shells, each with the dish of its drive']] }], keys: [{ field: 6e-4, x: 0, y: 0, turn: 0 }] };
/** Swarms of them in a cloud, some 90 km wide. */
const SWARM: Ladder = { ...CELLS, id: 'swarm', widest: 9e4, half: [4.5e4, 4.5e4], least: 200, most: 6e4, stages: [{ ...CELLS.stages[0]!, id: 'swarm', unit: 1000, says: [[1e6, 'camera', 'Swarms of Astrophage in the upper cloud of the world they quarry']] }], keys: [{ field: 9e4, x: 0, y: 0, turn: 0 }] };
export const LADDERS: Readonly<Record<ThingId, Ladder>> = { leaf: LEAF, pond: POND, cells: CELLS, swarm: SWARM };

const smooth = (t: number) => t * t * (3 - 2 * t), log = Math.log10;
/** The middle of the way at a width of view: that of the old pictures at their widths, and between two of them what lies between. */
export function aimAt(l: Ladder, field: number): { x: number; y: number; turn: number; lean: number } {
  const k = l.keys, n = k.length, full = (q: Key) => ({ x: q.x, y: q.y, turn: q.turn, lean: q.lean ?? 0 });
  if (field >= k[0]!.field) return full(k[0]!);
  if (field <= k[n - 1]!.field) return full(k[n - 1]!);
  const i = k.findIndex(q => q.field < field), a = k[i - 1]!, b = k[i]!, t = smooth((log(a.field) - log(field)) / (log(a.field) - log(b.field))), mix = (p: number, q: number) => p + (q - p) * t;
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), turn: mix(a.turn, b.turn), lean: mix(a.lean ?? 0, b.lean ?? 0) };
}
/** How much of each stage a view this wide shows; they sum to 1 (clip.py, weights). */
export function weights(l: Ladder, field: number): number[] {
  let left = 1;
  return l.stages.map(s => { const b = s.down ? Math.min(1, Math.max(0, (log(field) - log(s.down) + s.wide / 2) / s.wide)) : 1, w = left * smooth(b); left -= w; return w; });
}
/** The eyes and the words for a view: those of the strongest stage, and the other eye's name while they change. */
export function words(l: Ladder, field: number): { eyes: Eye[]; what: string } {
  const w = weights(l, field), said = l.stages.map(s => s.says.reduce((a, b) => field <= b[0] ? b : a)), main = w.indexOf(Math.max(...w));
  return { eyes: [...new Set(w.flatMap((x, i) => x > 0.06 ? [said[i]![1]] : []))], what: said[main]![2] };
}

export const STEP = Math.SQRT2, ASPECT = 3 / 4, KEY_W = 640, KEY_H = 480;
/** A window on the sheet: its middle, m, how its x axis is turned, its width, and pixels. */
export interface Page { thing: ThingId; stage: string; x: number; y: number; turn: number; field: number; w: number; h: number }
/** The key pages of a step: the widest page is step 0. */
export const fieldOf = (l: Ladder, k: number) => l.widest / STEP ** k;
/** What a view covers of the sheet: its middle, its corners from there, m, and its width there. */
export interface Look { x: number; y: number; corners: readonly (readonly [number, number])[]; field: number }
/** Half the room a page with this turn and middle needs to hold the look, as a width. */
function needs(v: Look, x: number, y: number, turn: number, ratio = ASPECT): number {
  const c = Math.cos(turn), s = Math.sin(turn); let most = 0;
  for (const [a, b] of v.corners) { const p = v.x - x + a, q = v.y - y + b; most = Math.max(most, Math.abs(p * c + q * s), Math.abs(q * c - p * s) / ratio); }
  return 2 * most;
}
/** The key page of a step for a look: on the way's middle where that is near enough, else on a net about it. */
export function keyPage(l: Ladder, s: Stage, k: number, v: Look): Page {
  const field = fieldOf(l, k), a = aimAt(l, field), cell = field / 4, put = (at: number, to: number) => at + Math.round((to - at) / cell) * cell;
  return { thing: l.id, stage: s.id, x: put(a.x, v.x), y: put(a.y, v.y), turn: s.turn, field, w: KEY_W, h: KEY_H };
}
/** The step whose page is the narrowest that still holds the look, and how far on to the next one it is, 0 to 1. */
export function stepOf(l: Ladder, s: Stage, v: Look): { k: number; on: number } {
  let k = Math.max(0, Math.floor(Math.log(l.widest / v.field) / Math.log(STEP) + 1e-9));
  const need = (q: number) => { const p = keyPage(l, s, q, v); return needs(v, p.x, p.y, p.turn); };
  while (k > 0 && need(k) > fieldOf(l, k) * (1 + 1e-9)) k--;
  return { k, on: Math.min(1, Math.max(0, Math.log(fieldOf(l, k) / Math.max(need(k), 1e-300)) / Math.log(STEP))) };
}
/** The page of a view at rest: exactly what it covers, with as many pixels as it has, up to `most`. */
export function restPage(l: Ladder, s: Stage, v: Look, w: number, most: number): Page {
  const c = Math.cos(s.turn), n = Math.sin(s.turn), p = v.corners.map(([a, b]) => [a * c + b * n, b * c - a * n] as const), lim = (i: 0 | 1) => [Math.min(...p.map(q => q[i])), Math.max(...p.map(q => q[i]))] as const, [x0, x1] = lim(0), [y0, y1] = lim(1);
  // A view on the way's own middle gets the old picture's very window: a hair beside it the grain of the picture would fall otherwise.
  const field = Number((x1 - x0).toPrecision(6)), tall = y1 - y0, scale = Math.min(w / v.field, Math.sqrt(most / (field * tall))), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, W = Math.max(2, 2 * Math.round(field * scale / 2)), round = (x: number) => Math.round(x / field * 1e5) / 1e5 * field;
  const a = aimAt(l, field), x = v.x + mx * c - my * n, y = v.y + mx * n + my * c, on = Math.hypot(x - a.x, y - a.y) < 1e-4 * field;
  return { thing: l.id, stage: s.id, x: on ? a.x : round(x), y: on ? a.y : round(y), turn: s.turn, field, w: W, h: Math.max(2, 2 * Math.round(W * tall / field / 2)) };
}
