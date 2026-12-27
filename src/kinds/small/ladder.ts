/**
 * The way inward as levels of one thing (docs/ports/port-inner-zoom.md). A thing is a sheet: x to the right and y up as its old pictures show it, z towards the eye, in metres
 * from the address the way ends at. Each STAGE is one old maker with the widths of view it serves and where its own middle lies on the sheet; from stage to stage the eye
 * changes, over part of a decade, as clip.py let it. A PAGE is what a maker draws of one window. Pages stand a half step of two apart, as the keys of the old film did.
 */
import type { Eye } from './cell/eyes';
import type { Bed } from './sand';
import type { V3 } from '../../core/light/sunlight';

/** `unit`: metres in one of the maker's lengths. `at`: the sheet's origin in the maker's lengths; `turn`: its x axis on the sheet, anticlockwise. `down`: view, m, where the next stage takes over, over `wide` decades. */
export interface Stage { id: string; unit: number; at: readonly [number, number]; turn: number; down: number; wide: number; /** By width of view, m, from the widest: eye, and what is seen, in plain words. */ says: readonly (readonly [from: number, eye: Eye, what: string])[]; /** Worked out for the view, not a page. */ live?: true; /** Its own light, whatever the hour; without it the sun's. */ lamp?: false; /** Its key pages are so much smaller each way: they are dear, and soft by nature. */ coarse?: number }
/** Where the middle of the old picture lies at a width of view, m on the sheet; the turn follows the stage. `lean`: how far the eye stands below the upright, radians. */
interface Key { field: number; x: number; y: number; turn: number; lean?: number }
export interface Ladder { id: ThingId; name: string; /** Width of the widest page, m, and half the sheet that is anything, m. */ widest: number; half: readonly [number, number]; /** Its middle, m from the address. */ middle: readonly [number, number]; stages: readonly Stage[]; keys: readonly Key[]; /** Narrowest view with a picture, m. */ least: number; /** The eye that leans looks at a place so far under the sheet, in widths of view, at a lean of .27 and more. */ sunk?: number; /** Lies in the ground: at the first width of view, m, nothing of it is seen yet, at the second all. */ opens?: readonly [number, number]; /** Which sand it is made of (sand.ts). */ bed?: Bed }
export type ThingId = 'leaf' | 'pond' | 'sand' | 'sea' | 'kiln' | 'smoke';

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
/** Place, um, and turn of that rod in the drop; tests/unit/kinds/small/ladder.test.ts holds it to the maker. */
export const ROD = { i: 812, x: 212.86340692313388, y: -35.75804352294654, turn: 3.517482457314618 - Math.PI };
/** The middle of the bacterium in its own old picture, nm: on its axis, which lies 20 nm under that maker's own. */
const CELL = [-40 + 20 * Math.sin(0.5), -30 - 20 * Math.cos(0.5)] as const, R = ROD.turn - 0.5, ice = turned(-CELL[0] * 1e-9, -CELL[1] * 1e-9, R);
const POND: Ladder = {
  id: 'pond', name: 'Pond water', widest: 2.4e-3, half: [0.75e-3, 0.5e-3], middle: [-ROD.x * 1e-6, -ROD.y * 1e-6], least: 2e-8, sunk: 8 / 130,
  stages: [
    { id: 'pond', unit: 1e-6, at: [ROD.x, ROD.y], turn: 0, down: 4e-6, wide: 0.5, says: [[1, 'dark field', 'A drop of pond water: green threads, a rolling colony, desmids, diatoms, a hunter with cilia'], [4e-5, 'dark field', 'Bacteria: light cannot show more of them']] },
    { id: 'ice', unit: 1e-9, at: CELL, turn: R, down: 0.24e-6, wide: 0.2, says: [[1, 'cryo', 'A bacterium, and the viruses that hunt it']] },
    { id: 'cell', unit: 1e-9, at: [0, 0], turn: R, down: 0, wide: 1, live: true, says: [[1, 'drawn', 'Inside a bacterium: ribosomes tan, transfer RNA gold, DNA blue, small proteins white; colours are signs']] },
  ],
  keys: [{ field: 1.5e-3, x: -ROD.x * 1e-6, y: -ROD.y * 1e-6, turn: 0 }, { field: 6e-5, x: 0, y: 0, turn: 0 }, { field: 4e-6, x: 0, y: 0, turn: R }, { field: 1.25e-6, x: ice[0], y: ice[1], turn: R }, { field: 6e-7, x: 0, y: 0, turn: R }, { field: 130e-9, x: 0, y: 0, turn: R, lean: Math.atan2(71.5, 255) }],
};

// ---- the sand of a beach. The sheet faces the way the top of one quartz grain does, and the way ends at one silicon atom under that top (crystal.ts). Widths of view as in the old film (clip.py).
const SAND: Ladder = {
  id: 'sand', name: 'Sand', widest: 0.165, half: [0.0825, 0.061875], middle: [0, 0], least: 1.7e-14, opens: [0.16, 0.1],
  stages: [
    { id: 'bed', unit: 1e-6, at: [0, 0], turn: 0, down: 2.2e-6, wide: 0.8, live: true, lamp: false, says: [[1, 'camera', 'Sand, a hand across'], [2e-2, 'macro', 'Quartz, clear and stained by iron; feldspar, shell, garnet, iron ore'], [2.4e-3, 'light', 'One grain, frosted by a million knocks'], [5.5e-4, 'sem', 'The same grain: blows and chips'], [4e-5, 'sem', 'Ledges of the crystal show through'], [6e-6, 'sem', 'A ledge 90 nm high, and chips that stuck']] },
    { id: 'felt', unit: 1e-9, at: [0, 0], turn: 0, down: 2.2e-9, wide: 0.44, coarse: 2, says: [[1, 'probe', 'Height: each step a few sheets of the crystal'], [1.5e-7, 'probe', 'Single sheets of the crystal, 0.33 nm high'], [2e-8, 'probe', 'The end of a sheet: oxygen and hydroxyl']] },
    { id: 'charge', unit: 1e-10, at: [0, 0], turn: 0, down: 0, wide: 1, says: [[1, 'drawn', 'Silicon, and the four oxygens that hold it'], [2.5e-10, 'drawn', 'Inside the silicon: its two inmost electrons keep within 10 pm'], [2e-12, 'drawn', 'An even mist of electrons; the nucleus is a point'], [2e-13, 'drawn', 'The nucleus of silicon-28, by its charge']] },
  ],
  keys: [{ field: 0.12, x: 0, y: 0, turn: 0 }, { field: 1e-14, x: 0, y: 0, turn: 0 }],
};

// ---- the sea. The old pictures were ten by themselves; they share a copepod, a diatom, a bacterium and a virus, and are laid over one another there (sea.ts). The way ends at one proton, in the salt water beside that virus.
/** In each maker's own lengths, where the way goes: beside the virus, nm; from there outward by the thing two pictures share. */
const STAIN = [48, 20] as const, HEAD = [8 * Math.sin(0.25), 8 * Math.cos(0.25)] as const, LEAN = 1.25 - Math.PI / 2, beside = turned(STAIN[0] - HEAD[0], STAIN[1] - HEAD[1], LEAN), ICE = [395 + beside[0], 60 + beside[1]] as const;
const GLASS = [0.15 + (ICE[0] - CELL[0]) / 1e3, 0.1 + (ICE[1] - CELL[1]) / 1e3] as const, BOX = [GLASS[0] + 27, GLASS[1] + 15] as const, GRAZER = [1150 + BOX[0], 650 + BOX[1]] as const, SUNLIT = turned(GRAZER[0] - 60, GRAZER[1] + 30, -0.07);
/** From that proton, angstrom: the sodium, and the middle of the old picture of its water; tests/unit/kinds/small/ladder.test.ts holds them to the maker (brine.ts). */
export const SODIUM = [-2.739350766401298, -0.8443307471112294] as const, WATER = [-0.8164904309201173, 0.32735896651551455] as const;
/** Where a place of a stage lies on the sheet, m. */
const lies = (at: readonly [number, number], unit: number, turn: number, x = 0, y = 0) => { const p = turned((x - at[0]) * unit, (y - at[1]) * unit, turn); return { x: p[0], y: p[1], turn }; };
const SEA_MIDDLE = lies(SUNLIT, 1e-6, 0.07);
const SEA: Ladder = {
  id: 'sea', name: 'Sea water', widest: 0.176, half: [0.055, 0.04125], middle: [SEA_MIDDLE.x, SEA_MIDDLE.y], least: 3.4e-15,
  stages: [
    { id: 'sunlit', unit: 1e-6, at: SUNLIT, turn: 0.07, down: 1.8e-2, wide: 0.5, lamp: false, says: [[1, 'camera', 'Sunlit sea: a comb jelly among drifting crumbs']] },
    { id: 'grazer', unit: 1e-6, at: GRAZER, turn: 0, down: 1.2e-3, wide: 0.3, says: [[1, 'dark field', 'A copepod, the commonest animal there is, among what it eats']] },
    { id: 'pasture', unit: 1e-6, at: BOX, turn: 0, down: 3.1e-4, wide: 0.4, says: [[1, 'dark field', 'The pasture of the sea: diatoms and armoured swimmers']] },
    { id: 'box', unit: 1e-6, at: BOX, turn: 0, down: 6.2e-5, wide: 0.4, says: [[1, 'dark field', 'The diatom in the middle: a glass box with a green-gold life in it']] },
    { id: 'glass', unit: 1e-6, at: GLASS, turn: 0, down: 2.1e-6, wide: 0.2, says: [[1, 'sem', 'Its glass, emptied: chamber by chamber'], [8e-6, 'sem', 'A sieve in each chamber; a bacterium at home on it']] },
    { id: 'ice', unit: 1e-9, at: ICE, turn: 0, down: 4.3e-7, wide: 0.4, says: [[1, 'cryo', 'A bacterium of the open sea, and the viruses that hunt it']] },
    { id: 'stain', unit: 1e-9, at: STAIN, turn: LEAN, down: 1.2e-8, wide: 0.6, says: [[1, 'tem', 'One of those viruses: a head, a stub of a tail']] },
    { id: 'salt', unit: 1e-10, at: [0, 0], turn: LEAN, down: 7.7e-10, wide: 0.3, says: [[1, 'drawn', 'Sea water, a cut 0.3 nm thick, one instant: sodium among water']] },
    { id: 'water', unit: 1e-10, at: [0, 0], turn: LEAN, down: 0, wide: 1, says: [[1, 'drawn', 'One of those waters: two hydrogens sunk in the oxygen'], [1.6e-10, 'drawn', 'One of its hydrogens: a small peak on the slope of the oxygen'], [2e-12, 'drawn', 'An even mist of electrons; the nucleus is a point'], [2e-13, 'drawn', 'One proton, by its charge. No edge; what is inside is not a picture']] },
  ],
  keys: [{ field: 0.11, ...SEA_MIDDLE }, { field: 3.1e-3, ...lies(GRAZER, 1e-6, 0) }, { field: 6.4e-4, ...lies(BOX, 1e-6, 0) }, { field: 1.5e-4, ...lies(BOX, 1e-6, 0) }, { field: 2.6e-5, ...lies(GLASS, 1e-6, 0) }, { field: 3.6e-6, ...lies(GLASS, 1e-6, 0) }, { field: 1.25e-6, ...lies(ICE, 1e-9, 0) }, { field: 1.5e-7, ...lies(STAIN, 1e-9, LEAN) }, { field: 1.4e-9, ...lies([-SODIUM[0], -SODIUM[1]], 1e-10, LEAN) }, { field: 4.2e-10, ...lies([-WATER[0], -WATER[1]], 1e-10, LEAN) }, { field: 6.2e-11, x: 0, y: 0, turn: LEAN }],
};

// ---- the hide of a Kiln, an imagined silicone creature (imaginedLife). The sheet touches the tube of one pore where the middle of its old picture falls, and faces that picture's eye (hide.ts, stand). From
// there two ways go on, as the old pictures did: into the living foam under the pore, and over the smoke on the glass.
/** hide.ts, stand and kiln.ts, sliceAt, leafTurn, oil; tests/unit/kinds/small/ladder.test.ts holds them to the makers. Millimetres; the slice's place, um; the oil's middle, angstrom. */
export const KILN_AT = { near: 14.625724491620273, far: { field: 110.5326364658006, y: 2.736261745451716, lean: 0.19092526497554635 }, slice: [-5.397541628391235, -2.391492549899373], leaves: -0.9491785294152038, oil: [3.1370597138758893, -1.3142024461722384] } as { near: number; far: { field: number; y: number; lean: number }; slice: readonly [number, number]; leaves: number; oil: readonly [number, number] };
const BACK: Stage = { id: 'hide', unit: 1e-3, at: [0, 0], turn: 0, down: 1.8e-3, wide: 0.5, live: true, says: [[1, 'camera', 'The back of a Kiln at dusk: it draws its waste out as glass'], [4e-2, 'macro', 'One pore, lined with its own glass against the heat']] };
const OUTSIDE: Stage = { id: 'smoke', unit: 1e-6, at: [-14, 8], turn: 0, down: 1.4e-4, wide: 0.3, says: [[1, 'sem', 'The skin of the glass: lines of the pull, a crack that stopped'], [6e-5, 'sem', 'Smoke of burnt silicon, frozen as beads of silica']] };
const DUSK: Pick<Ladder, 'widest' | 'half' | 'middle'> & { first: Key[] } = { widest: 0.2, half: [0.0703125, 0.052734375], middle: [0, KILN_AT.far.y * 1e-3], first: [{ field: KILN_AT.far.field * 1e-3, x: 0, y: KILN_AT.far.y * 1e-3, turn: 0, lean: KILN_AT.far.lean }, { field: KILN_AT.near * 1e-3, x: 0, y: 0, turn: 0 }] };
const LEAVES = KILN_AT.leaves;
const KILN: Ladder = {
  id: 'kiln', name: 'Kiln', widest: DUSK.widest, half: DUSK.half, middle: DUSK.middle, least: 1.7e-14,
  stages: [
    BACK, OUTSIDE,
    { id: 'slice', unit: 1e-6, at: KILN_AT.slice, turn: 0, down: 3.3e-5, wide: 0.4, says: [[1, 'polarised', 'Under the pore: living foam. Strained rubber glows; needles of glass stay dark']] },
    { id: 'section', unit: 1e-6, at: [0, 0], turn: 0, down: 3.1e-7, wide: 0.6, says: [[1, 'tem', 'One cell: a scroll where ours has a nucleus'], [4.5e-6, 'tem', 'The scroll: each band is a book of sixty leaves']] },
    { id: 'leaves', unit: 1e-9, at: [0, 0], turn: LEAVES, down: 1.1e-8, wide: 0.6, says: [[1, 'cryo', 'Each leaf a sheet of silicon ladders, 2.2 nm apart']] },
    { id: 'chains', unit: 1e-10, at: [0, 0], turn: LEAVES, down: 1.1e-9, wide: 0.3, says: [[1, 'drawn', 'The oil round the leaves: silicon, oxygen, silicon, with methyls']] },
    { id: 'silicon', unit: 1e-10, at: [0, 0], turn: LEAVES, down: 0, wide: 1, says: [[1, 'drawn', 'One silicon: two oxygens, two carbons, one behind the other'], [2.3e-10, 'drawn', 'Inside the silicon: the same atom as in sand'], [2e-12, 'drawn', 'An even mist of electrons; the nucleus is a point'], [2e-13, 'drawn', 'And the same nucleus']] },
  ],
  keys: [...DUSK.first, { field: 2.3e-4, x: 0, y: 0, turn: 0 }, { field: 8.5e-5, ...lies(KILN_AT.slice, 1e-6, 0) }, { field: 1.3e-5, x: 0, y: 0, turn: 0 }, { field: 1.6e-6, x: 0, y: 0, turn: 0 }, { field: 6e-8, x: 0, y: 0, turn: LEAVES }, { field: 2.1e-9, ...lies([-KILN_AT.oil[0], -KILN_AT.oil[1]], 1e-10, LEAVES) }, { field: 6e-10, x: 0, y: 0, turn: LEAVES }],
};
const KILN_GLASS: Ladder = { id: 'smoke', name: 'Kiln glass', widest: DUSK.widest, half: DUSK.half, middle: DUSK.middle, least: 1.5e-6, stages: [BACK, { ...OUTSIDE, down: 0, wide: 1 }], keys: [...DUSK.first, { field: 2.3e-4, x: 0, y: 0, turn: 0 }] };
export const LADDERS: Readonly<Record<ThingId, Ladder>> = { leaf: LEAF, pond: POND, sand: SAND, sea: SEA, kiln: KILN, smoke: KILN_GLASS };
const beds = new Map<string, Ladder>();
/** The ladder of one thing: a sand's with its own bed. */
export function ladderOf(t: { id: ThingId; bed?: Bed }): Ladder { if (!t.bed) return LADDERS[t.id]; const key = JSON.stringify([t.id, t.bed]); let l = beds.get(key); if (!l) beds.set(key, l = { ...LADDERS[t.id], bed: t.bed }); return l; }
/** How much of the bed's picture electrons make at this width, m; the rest is light (clip.py, blendw). */
export function beamsAt(field: number): number { const b = Math.min(1, Math.max(0, (log(field) - log(5.5e-4) + 0.22) / 0.44)); return 1 - smooth(b); }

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
export interface Page { thing: ThingId; stage: string; x: number; y: number; turn: number; field: number; w: number; h: number; bed?: Bed }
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
  return { thing: l.id, stage: s.id, x: put(a.x, v.x), y: put(a.y, v.y), turn: s.turn, field, w: KEY_W / (s.coarse ?? 1), h: KEY_H / (s.coarse ?? 1), ...(l.bed ? { bed: l.bed } : {}) };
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
  return { thing: l.id, stage: s.id, x: on ? a.x : round(x), y: on ? a.y : round(y), turn: s.turn, field, w: W, h: Math.max(2, 2 * Math.round(W * tall / field / 2)), ...(l.bed ? { bed: l.bed } : {}) };
}

export interface SheetView {
  look: Look; plane: V3; move: readonly [number, number, number, number];
  from: readonly [number, number]; heightM: number; eye: V3; axes: readonly [V3, V3, V3];
}
export function sheetView(eye: V3, axes: readonly [V3, V3, V3], a: number, b: number, { half, middle }: Pick<Ladder, 'half' | 'middle'>): SheetView | null {
  const [R, D, B] = axes, h = eye[2], ray = (x: number, y: number): V3 => [R[0] * x + D[0] * y - B[0], R[1] * x + D[1] * y - B[1], R[2] * x + D[2] * y - B[2]], hits = (r: V3) => h * r[2] < 0;
  if (!h) return null;
  let from: [number, number] = [0, 0], m = ray(0, 0); const at = (r: V3) => [eye[0] - h * r[0] / r[2], eye[1] - h * r[1] / r[2]] as const, inside = (p: readonly [number, number]) => Math.abs(p[0] - middle[0]) < 1.5 * half[0] && Math.abs(p[1] - middle[1]) < 1.5 * half[1];
  if (!hits(m) || !inside(at(m))) {

    const v = [0, 1, 2].map(i => -(axes[i]![0] * (eye[0] - middle[0]) + axes[i]![1] * (eye[1] - middle[1]) + axes[i]![2] * eye[2]));
    if (!(v[2]! < 0)) return null;
    from = [-v[0]! / v[2]!, -v[1]! / v[2]!]; m = ray(...from);
    if (!hits(m)) return null;
  }
  const [x, y] = at(m), step = (q: V3) => [-h * (q[0] * m[2] - m[0] * q[2]) / m[2], -h * (q[1] * m[2] - m[1] * q[2]) / m[2]] as const, u = step(R), v = step(D), place = (px: number, py: number): [number, number] | null => { const p = px - from[0], q = py - from[1], z = m[2] + R[2] * p + D[2] * q; return z * m[2] > 1e-6 * m[2] * m[2] ? [(u[0] * p + v[0] * q) / z, (u[1] * p + v[1] * q) / z] : null; };

  const reach = 1.05 * Math.hypot(half[0], half[1]) + Math.hypot(x - middle[0], y - middle[1]), corners = [[-a, -b], [a, -b], [a, b], [-a, b]].map(([p, q]) => { const c = place(p!, q!), l = c ? Math.hypot(...c) : Infinity; if (c && l <= reach) return c; const r = ray(p!, q!), flat = Math.hypot(r[0], r[1]) || 1; return c ? [c[0] * reach / l, c[1] * reach / l] as [number, number] : [r[0] / flat * reach, r[1] / flat * reach] as [number, number]; });
  const field = 2 * a * Math.hypot(...step(R)) / Math.abs(m[2]), S = field;
  return { look: { x, y, corners, field }, plane: [m[2], R[2], D[2]], move: [u[0] / S, u[1] / S, v[0] / S, v[1] / S], from, heightM: Math.abs(h), eye, axes };
}
