import { CELLS, STORE, axisOf, faceOf, onFace, texelM } from '../../../../../core/math/geometry/cube';
import { two } from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/math/vec';
import { blendSheets, isPainted, sameHeights, sheetsApartM, type Sheet } from '../../../../../engine/render/ground/relief';
import { passesUnseen } from '../../../../../engine/run/level/passing';
import type { GroundView } from './ask';
import { FADE, type PageName, type PageTable } from '../page/table';
import { SIDE } from './under';

// source: a page's middle lies two half widths from that of the one beside it, and no more than the root of two times as far across a corner
const BESIDE_FEET = 2 * Math.SQRT2;
// source: OURS, FADE at 60 frames a second
const MOST_STEPS = Math.round(60 * FADE);
// source: OURS, while the ground is still on its way in each finer one passes over in four steps of two frames, for each step lays its pages anew and a jump is seen as one
export const QUICK_S = 8 / 60;
const QUICK_STEPS = 4;
// source: OURS, how new ground comes: in many steps, in a few while much is still wrong, or at once while more waits than a frame can take
export type Pace = 'soft' | 'quick' | 'whole';
// source: OURS, the outer quarter of a page passes from its own ground to what it shares with the page beside it
const RAMP = CELLS / 4;
export const RAMP_SHARE = RAMP / CELLS;
// source: gridFaces, the corners of a page that has no texels yet stand as far apart as the texels of a page four levels up
const CORNER_LEVELS = Math.log2(CELLS / SIDE);
// source: OURS, grounds that pass into each other at one place; on an arrival a page's whole line is new at once
const MOST_FADING = 3;
// source: OURS, with more changes than this at once every page is agreed anew, which costs less than to ask which
const MOST_APART = 300;
// source: a line changes the ground on both its sides as far as the ramp of a page reaches, a quarter of its width; a wider page beside it does not change
const LINE_REACHES = 1 + 2 * RAMP / CELLS;
type Seen = (slot: number, reaches: number) => boolean;
const boxOf = ({ face, level, i, j }: PageName, out: Float64Array, at = 0) => {
  const wide = two(level);
  out.set(onFace(face, (2 * i + 1) / wide - 1, (2 * j + 1) / wide - 1), at);
  out[at + 3] = 1 / wide;
};
const NOBODY: ReadonlySet<number> = new Set();
const EDGE = 1e-9, NODES = CELLS + 1, FINEST = two(26);

export interface Stored { readonly stage: number; readonly corners: () => Sheet; readonly texels?: Sheet; readonly letGo?: () => void }
interface Held { readonly content: number; readonly sheet: () => Sheet; readonly between?: () => Sheet | undefined; readonly letGo?: () => void; ripe: number; joint: number; wholeS: number; passes: boolean; joins: boolean }
interface Kept { readonly held: Held; sinceS: number; steps: number; overS: number; joinS: number; joinSteps: number; joinOverS: number; movedS: number; apartM: number }
type Weights = ReadonlyMap<number, number>;
interface Standing { readonly slot: number; readonly name: PageName; readonly covered: number }
interface Along { readonly contents: readonly number[]; readonly shares: Float64Array }
interface Field { readonly from: readonly number[]; readonly only?: Weights; readonly contents: readonly number[]; readonly inside: Float64Array; readonly edges: readonly Float64Array[]; readonly corners: readonly Float64Array[] }

const contentOf = (stage: number, level: number, texels: boolean) => 256 * (2 * (texels ? level : level - CORNER_LEVELS) + Number(texels) + 64) + stage;
const depthOf = (content: number) => Math.floor(content / 512) - 32 + (Math.floor(content / 256) % 2 ? 0 : CORNER_LEVELS);
const isOwn = ({ content }: Held) => Math.floor(content / 256) % 2 === 1;
const isPaint = (held: Held) => isOwn(held) && isPainted(held.sheet().relief);
const quarterAt = (s: number, t: number) => Number(s >= .5) + 2 * Number(t >= .5);
// source: a cubic that lies level at both ends; the first texel beside the line is shared whole too, so that both pages tell one slope on it. Between nodes it is straight, as the ground a wider page draws there
const RAMP_AT = Float64Array.from({ length: NODES }, (_, n) => { const x = Math.min(1, Math.max(0, 1 - (Math.min(n, CELLS - n) - 1) / (RAMP - 1))); return x * x * (3 - 2 * x); });
const ramp = (n: number) => { const low = Math.min(CELLS - 1, Math.max(0, Math.floor(n))); return RAMP_AT[low]! + (n - low) * (RAMP_AT[low + 1]! - RAMP_AT[low]!); };
const NODE_AT = Int32Array.from({ length: STORE }, (_, n) => Math.min(CELLS, Math.max(0, n - 1))), RAMPS = Float64Array.from(NODE_AT, ramp);
const NONE = new Float64Array(STORE * STORE);
const WHOLE = Array.from({ length: 4 }, () => new Float64Array(NODES).fill(1));
const SIDES = [[true, 0], [true, 1], [false, 0], [false, 1]] as const;

export class AgreedGround {
  private readonly stored: (Kept[] | undefined)[] = [];
  private readonly fields: (Field | undefined)[] = [];
  private readonly laid: ({ readonly field: Field; readonly sheets: readonly Sheet[] } | undefined)[] = [];
  private readonly standing: (Standing | undefined)[] = [];
  private pages: readonly Standing[] = [];
  private chains = new Map<number, readonly Held[]>();
  private points = new Map<string, { readonly out: Weights; readonly from: number }>();
  private readonly changed = new Set<number>();
  private reads = new Set<number>();
  private readonly boxes: Float64Array;
  private lastS = 0;
  moving = false;
  moved: ReadonlySet<number> = new Set();
  constructor(private readonly table: PageTable, private readonly radiusM: number) { this.boxes = new Float64Array(4 * table.capacity); }

  // source: OURS, a ground that is replaced before any of it was shown has nothing to pass from; one that comes with the heights that stand there, as all do that only bring a climate, has stood as long as they
  put(slot: number, level: number, fresh: boolean, { stage, corners, texels, letGo }: Stored, nowS: number) {
    const before = fresh ? [] : this.stored[slot] ?? [], next = before.filter(({ held }) => held.content % 256 !== stage && (held.ripe > 0 || held.joint > 0 || held.passes || held.joins));
    let between: Sheet | undefined;
    for (const [sheet, own] of [[() => between ??= corners(), false], [texels && (() => texels), true]] as const) {
      if (!sheet) continue;
      const content = contentOf(stage, level, own), had = before.find(({ held }) => held.content === content) ?? before.find(({ held }) => isOwn(held) === own && sameHeights(held.sheet(), sheet()));
      next.push({ held: { content, sheet, ...!own && texels && { between: () => between, letGo: () => { between = undefined; letGo?.(); } }, ripe: had?.held.ripe ?? 0, joint: had?.held.joint ?? 0, wholeS: had?.held.wholeS ?? Infinity, passes: had?.held.passes ?? false, joins: had?.held.joins ?? false }, sinceS: had?.sinceS ?? nowS, steps: had?.steps ?? 0, overS: had?.overS ?? FADE, joinS: had?.joinS ?? nowS, joinSteps: had?.joinSteps ?? 0, joinOverS: had?.joinOverS ?? FADE, movedS: had?.movedS ?? nowS, apartM: had?.apartM ?? 0 });
    }
    this.stored[slot] = next;
    this.laid[slot] = undefined;
    this.changed.add(slot);
  }

  settled(slot: number) { return !!this.stored[slot]?.length && this.stored[slot]!.every(({ held }) => held.ripe === 1 && held.joint === 1); }

  whole(slot: number) { return !!this.stored[slot]?.some(({ held }) => held.ripe === 1); }

  private chain(slot: number): readonly Held[] {
    let list = this.chains.get(slot);
    if (!list) {
      const above = this.table.above(slot);
      list = [...(this.stored[slot] ?? []).map(({ held }) => held), ...above < 0 ? [] : this.chain(above)].sort((a, b) => b.content - a.content);
      this.chains.set(slot, list);
    }
    return list;
  }

  private shared(slots: readonly number[]): Weights {
    const chains = slots.map(slot => this.chain(slot)), at = chains.map(() => 0), out = new Map<number, number>();
    let left = 1, last = -1;
    const joint = chains.length > 1;
    for (const held of chains[0]!) {
      const { content } = held;
      let least = joint ? held.joint : held.ripe, all = true;
      for (let k = 1; all && k < chains.length; k++) {
        const list = chains[k]!;
        while (at[k]! < list.length && list[at[k]!]!.content > content) at[k]!++;
        const found = list[at[k]!];
        if (found?.content !== content) { all = false; break; }
        least = Math.min(least, found.joint);
      }
      if (!all) continue;
      last = content;
      if (out.size >= MOST_FADING - 1 && least < 1) continue;
      if (least > 0) out.set(content, left * least);
      left *= 1 - least;
      if (left <= 0) return out;
    }
    if (last < 0) last = chains[0]!.at(-1)!.content;
    out.set(last, (out.get(last) ?? 0) + left);
    return out;
  }

  private shown(face: number, level: number, i: number, j: number) {
    const slot = this.table.find({ ball: 0, face, level, i, j });
    return slot < 0 ? undefined : this.standing[slot];
  }

  private over(face: number, level: number, i: number, j: number, quarter: number): Standing | undefined {
    const own = this.shown(face, level, i, j);
    if (own) return own.covered >> quarter & 1 ? undefined : own;
    for (; level > 0; level--) {
      quarter = (i & 1) + 2 * (j & 1);
      const above = this.shown(face, level - 1, i >>= 1, j >>= 1);
      if (above) return above.covered >> quarter & 1 ? undefined : above;
    }
    return undefined;
  }

  private touching(face: number, level: number, i: number, j: number, out: number[]) {
    const own = this.shown(face, level, i, j);
    if (own) out.push(own.slot);
  }

  private on(face: number, at: Vector3) { const a = axisOf(face); return { u: at[(a + 1) % 3]!, v: at[(a + 2) % 3]! }; }
  private within({ face, level, i, j }: PageName, at: Vector3) {
    const { u, v } = this.on(face, at), wide = two(level);
    return [(u + 1) / 2 * wide - i, (v + 1) / 2 * wide - j] as const;
  }

  private beyond(face: number, level: number, u: number, v: number, rim: Vector3) {
    const to = faceOf(onFace(face, u, v)), wide = two(level), cell = (x: number) => Math.min(wide - 1, Math.max(0, Math.floor((x + 1) / 2 * wide)));
    const name = { ball: 0, face: to.face, level, i: cell(to.u), j: cell(to.v) }, [s, t] = this.within(name, rim);
    return { name, s, t };
  }

  private corner(face: number, level: number, I: number, J: number): Weights {
    const wide = two(level), point = onFace(face, 2 * I / wide - 1, 2 * J / wide - 1), key = [level, ...point.map(x => Math.round(x * FINEST))].join();
    const had = this.points.get(key);
    if (had) {
      if (had.from >= 0) this.reads.add(had.from);
      return had.out;
    }
    let coarse: { page: Standing; s: number; t: number } | undefined;
    const cells: { name: PageName }[] = [], slots: number[] = [];
    for (let q = 0; q < 4; q++) {
      const x = (q & 1) - 1, y = (q >> 1) - 1, i = I + x, j = J + y;
      let name: PageName = { ball: 0, face, level, i, j }, quarter = (x ? 1 : 0) + (y ? 2 : 0);
      if (i < 0 || j < 0 || i >= wide || j >= wide) {
        const beside = (n: number, step: number) => n + step >= 0 && n + step < wide ? (2 * n + (step ? -1 : 1)) / wide - 1 : 2 * n / wide - 1 + (step ? -EDGE : EDGE);
        const other = this.beyond(face, level, beside(I, x), beside(J, y), point);
        name = other.name;
        quarter = quarterAt(other.s, other.t);
      }
      cells.push({ name });
      const page = this.over(name.face, level, name.i, name.j, quarter);
      if (!page) continue;
      const [s, t] = this.within(page.name, point);
      if (!((s === 0 || s === 1) && (t === 0 || t === 1)) && (!coarse || page.name.level < coarse.page.name.level)) coarse = { page, s, t };
      else if (page.name.level < level && !slots.includes(page.slot)) slots.push(page.slot);
    }
    let out: Weights;
    if (coarse) out = this.at(coarse.page, coarse.s, coarse.t);
    else {
      for (const { name } of cells) this.touching(name.face, level, name.i, name.j, slots);
      out = this.shared([...new Set(slots)]);
    }
    this.points.set(key, { out, from: coarse ? coarse.page.slot : -1 });
    return out;
  }

  private at(page: Standing, s: number, t: number): Weights {
    this.reads.add(page.slot);
    const { only, contents, inside, edges, corners } = this.field(page), out = new Map<number, number>();
    if (only) return only;
    const x = s * CELLS, y = t * CELLS, a = ramp(x), b = ramp(y), left = Number(s >= .5), top = Number(t >= .5);
    const along = (edge: Float64Array, k: number, n: number) => { const o = Math.min(CELLS - 1, Math.floor(n)), f = n - o; return edge[k * NODES + o]! * (1 - f) + edge[k * NODES + o + 1]! * f; };
    contents.forEach((content, k) => {
      const w = (1 - a) * (1 - b) * inside[k]! + (a ? a * along(edges[left]!, k, y) : 0) + (b ? b * along(edges[2 + top]!, k, x) : 0) - a * b * corners[left + 2 * top]![k]!;
      if (w) out.set(content, w);
    });
    return out;
  }

  private along(page: Standing, from: readonly [number, number], to: readonly [number, number]): Weights | Along {
    this.reads.add(page.slot);
    const { only, contents, inside, edges, corners } = this.field(page);
    if (only) return only;
    const shares = new Float64Array(contents.length * NODES);
    for (let n = 0; n < NODES; n++) {
      const x = (from[0] + (to[0] - from[0]) * n / CELLS) * CELLS, y = (from[1] + (to[1] - from[1]) * n / CELLS) * CELLS, a = ramp(x), b = ramp(y), left = Number(x >= CELLS / 2), top = Number(y >= CELLS / 2);
      const p = Math.min(CELLS - 1, Math.floor(x)), f = x - p, q = Math.min(CELLS - 1, Math.floor(y)), g = y - q, upright = edges[left]!, level = edges[2 + top]!, corner = corners[left + 2 * top]!;
      for (let k = 0, o = 0; k < contents.length; k++, o += NODES) shares[o + n] = (1 - a) * (1 - b) * inside[k]! + a * (upright[o + q]! * (1 - g) + upright[o + q + 1]! * g) + b * (level[o + p]! * (1 - f) + level[o + p + 1]! * f) - a * b * corner[k]!;
    }
    return { contents, shares };
  }

  private field(page: Standing): Field {
    const { slot, name } = page, had = this.fields[slot];
    if (had) return had;
    const outer = this.reads;
    this.reads = new Set();
    const { face, level, i, j } = name, wide = two(level), contents: number[] = [];
    const inside = this.shared([slot]), corners = [0, 1, 2, 3].map(q => this.corner(face, level, i + (q & 1), j + (q >> 1)));
    const edges = SIDES.map(([upright, end]) => {
      const x = i + (upright ? 2 * end - 1 : 0), y = j + (upright ? 0 : 2 * end - 1);
      const place = (n: number): Vector3 => onFace(face, 2 * (i + (upright ? end : n)) / wide - 1, 2 * (j + (upright ? n : end)) / wide - 1);
      let other: PageName = { ball: 0, face, level, i: x, j: y };
      if (x < 0 || y < 0 || x >= wide || y >= wide) {
        const middle = place(.5), rim = this.on(face, middle), out = (2 * end - 1) * EDGE;
        other = this.beyond(face, level, rim.u + (upright ? out : 0), rim.v + (upright ? 0 : out), middle).name;
      }
      const master = this.shown(other.face, level, other.i, other.j) ? undefined : this.over(other.face, level, other.i, other.j, 0);
      if (master) {
        const from = this.within(master.name, place(0)), to = this.within(master.name, place(1));
        return this.along(master, from, to);
      }
      const slots: number[] = [];
      this.touching(face, level, i, j, slots);
      this.touching(other.face, level, other.i, other.j, slots);
      return this.shared(slots);
    });
    const from = [...this.reads];
    this.reads = outer;
    const lone = inside.size === 1 ? [...inside.keys()][0]! : undefined, alone = (weights: Weights | Along) => 'size' in weights && weights.size === 1 && weights.has(lone!);
    if (lone !== undefined && corners.every(alone) && edges.every(alone)) {
      const row = Float64Array.of(1);
      return this.fields[slot] = { from, only: inside, contents: [lone], inside: row, edges: WHOLE, corners: [row, row, row, row] };
    }
    const list = (from: Iterable<number>) => { for (const content of from) if (!contents.includes(content)) contents.push(content); };
    list(inside.keys());
    for (const weights of corners) list(weights.keys());
    for (const edge of edges) list('size' in edge ? edge.keys() : edge.contents.filter((_, k) => { for (let n = 0; n < NODES; n++) if (edge.shares[k * NODES + n]) return true; return false; }));
    contents.sort((a, b) => a - b);
    const row = (weights: Weights) => Float64Array.from(contents, content => weights.get(content) ?? 0);
    const cornerRows = corners.map(row);
    return this.fields[slot] = {
      from, contents, inside: row(inside), corners: cornerRows,
      edges: edges.map((edge, side) => {
        const out = new Float64Array(contents.length * NODES);
        if (!('size' in edge)) {
          edge.contents.forEach((content, from) => { const k = contents.indexOf(content); if (k >= 0) out.set(edge.shares.subarray(from * NODES, (from + 1) * NODES), k * NODES); });
          return out;
        }
        const own = row(edge), first = cornerRows[side < 2 ? side : 2 * (side - 2)]!, last = cornerRows[side < 2 ? side + 2 : 2 * (side - 2) + 1]!;
        for (let k = 0; k < contents.length; k++) for (let n = 0; n < NODES; n++) {
          const r = ramp(n);
          out[k * NODES + n] = (1 - r) * own[k]! + r * (n < CELLS / 2 ? first : last)[k]!;
        }
        return out;
      }),
    };
  }

  private readonly sheets: Float64Array[] = [];
  private texels({ inside, edges, corners }: Field, k: number) {
    const out = this.sheets[k] ??= new Float64Array(STORE * STORE), own = inside[k]!, row = k * NODES;
    for (let y = 0, at = 0; y < STORE; y++) {
      const t = NODE_AT[y]!, b = RAMPS[y]!, top = t >= CELLS / 2 ? 1 : 0, level = edges[2 + top]!, above = corners[2 * top]![k]!, beside = corners[1 + 2 * top]![k]!;
      const left = edges[0]![row + t]!, right = edges[1]![row + t]!;
      for (let x = 0; x < STORE; x++, at++) {
        const s = NODE_AT[x]!, a = RAMPS[x]!, first = s < CELLS / 2;
        out[at] = a || b ? (1 - a) * (1 - b) * own + a * (first ? left : right) + b * level[row + s]! - a * b * (first ? above : beside) : own;
      }
    }
    return out;
  }

  private *ripen(pages: readonly Standing[], view: GroundView, nowS: number, changed: Set<number>, pace: Pace, most: number, seen: Seen | undefined, stoodS: number, feetOverM: number, paid: ReadonlySet<number>): Generator<void, void> {
    // source: OURS, what comes and what leaves has changed these already, and they are laid in this frame whatever passes; one with new ground of its own is counted where it comes, and here for the quarter of a page that it changes beside it, measured on a turn
    let forced = 0;
    if (most < Infinity) for (const slot of changed) if (this.standing[slot] && !paid.has(slot)) forced += this.laid[slot] ? 1 : 1 / 4;
    const passing = new Map<number, { kept: Kept; ripe: number; joint: number }[]>(), pausedS = nowS - this.lastS;
    this.lastS = nowS;
    const eyeM = view.eye.map(x => 1000 * x), fadeS = pace === 'soft' ? FADE : QUICK_S, quick = pace === 'whole' || passesUnseen(stoodS, fadeS);
    this.moving = false;
    for (const { slot, name: { face, level, i, j } } of pages) for (const kept of this.stored[slot] ?? []) {
      const { held } = kept;
      if (held.ripe === 1 && held.joint === 1) continue;
      yield;
      const wide = two(level), mid = onFace(face, (2 * i + 1) / wide - 1, (2 * j + 1) / wide - 1), long = Math.hypot(...mid), half = texelM(this.radiusM, level) * CELLS / 2;
      const atFeet = Math.hypot(...mid.map((x, k) => x / long * this.radiusM - eyeM[k]! / Math.hypot(...eyeM) * this.radiusM)) <= BESIDE_FEET * half;
      // source: OURS, ground under the eye and on the pages beside that carries the eye with it, so there it always passes softly; what rises by less than the feet stand over it carries no one
      const carries = (apartM: number) => atFeet && apartM >= feetOverM;
      // source: OURS, over as many steps as it moves half pixels, and at once on ground that has only just come itself
      const stepsOver = (is: 'ripe' | 'joint') => {
        if (quick && !atFeet || seen && !seen(slot, is === 'joint' ? LINE_REACHES : 1)) return 0;
        const under = this.chain(slot).filter(({ content }) => content < held.content);
        if (!under.some(({ wholeS }) => nowS - wholeS >= fadeS)) return 0;
        const awayM = Math.max(half / CELLS, Math.hypot(...mid.map((x, k) => x / long * this.radiusM - eyeM[k]!)) - half);
        let apartM = 0;
        for (const one of under) {
          if (one[is]) apartM = Math.max(apartM, sheetsApartM(held.sheet(), one.sheet(), level - depthOf(one.content), { i, j }));
          if (one[is] === 1) break;
        }
        kept.apartM = is === 'ripe' ? apartM : Math.max(kept.apartM, apartM);
        if (quick && !carries(apartM)) return 0;
        return Math.min(pace === 'soft' ? MOST_STEPS : QUICK_STEPS, Math.round((MOST_FADING - 1) * apartM * view.focalPx / awayM));
      };
      const begins = (is: 'passes' | 'joins', steps: number) => !steps || this.chain(slot).filter(one => one[is]).length < MOST_FADING - 1;
      if (!held.passes && held.ripe < 1) { kept.sinceS = nowS; kept.steps = stepsOver('ripe'); kept.overS = fadeS; held.passes = begins('passes', kept.steps); }
      // source: OURS, on a line the later of its pages passes, so that a page which has long been whole moves nothing
      if (!held.joins && held.joint < 1) { kept.joinS = nowS; kept.joinSteps = stepsOver('joint'); kept.joinOverS = fadeS; held.joins = begins('joins', kept.joinSteps); }
      const since = (startS: number, steps: number, overS: number) => steps && (pace !== 'whole' || carries(kept.apartM)) ? Math.min(1, Math.max(0, Math.floor(steps * (nowS - startS) / overS) / steps)) : 1;
      const ripe = since(kept.sinceS, kept.steps, kept.overS), joint = Math.min(ripe, since(kept.joinS, kept.joinSteps, kept.joinOverS));
      if (ripe !== held.ripe || joint !== held.joint) passing.set(slot, [...passing.get(slot) ?? [], { kept, ripe, joint }]);
      else if (ripe === 1) { held.passes = false; if (joint === 1) held.joins = false; }
      if (ripe < 1 || joint < 1) this.moving = true;
    }
    // source: OURS, while more pass than a frame can lay, each step would take the turn of another, so the one whose turn it is arrives
    let unpaid = 0;
    for (const slot of passing.keys()) unpaid += Number(!paid.has(slot));
    const crowded = unpaid > most - forced, turn = yield* this.inTurn(passing, most - forced, paid);
    this.moved = new Set(turn);
    for (const slot of turn) {
      for (const { kept, ...share } of passing.get(slot)!) {
        const { held } = kept, ripe = crowded ? 1 : share.ripe, joint = crowded ? 1 : share.joint;
        if (ripe === 1 && held.ripe < 1) held.wholeS = nowS;
        if (ripe === 1) held.passes = false;
        if (joint === 1) held.joins = false;
        held.ripe = ripe;
        held.joint = joint;
        kept.movedS = nowS;
      }
      changed.add(slot);
      passing.delete(slot);
    }
    // source: OURS, what has to wait goes on from where it was, or it would jump after the wait
    for (const all of passing.values()) for (const { kept } of all) {
      this.moving = true;
      kept.sinceS += pausedS;
      kept.joinS += pausedS;
    }
  }

  // source: OURS, a ground passes further only in a frame that has room for all pages it touches, so that every line is told alike by both its pages; the widest first, for finer ones wait for it, then the longest waiting, and with it those that add the fewest pages to what it touches
  private *inTurn(passing: ReadonlyMap<number, readonly { readonly kept: Kept }[]>, most: number, paid: ReadonlySet<number>): Generator<void, number[]> {
    if (most === Infinity) return [...passing.keys()];
    // source: OURS, pages that came at once in this picture have their room already, and that of those beside them
    const out = [...passing.keys()].filter(slot => paid.has(slot));
    if (most < 1) return out;
    const waited = new Map(Array.from(passing, ([slot, all]) => [slot, Math.min(...all.map(({ kept }) => kept.movedS))]));
    const levelOf = (slot: number) => this.standing[slot]!.name.level;
    // source: OURS, a wider page beside it does not hold this ground, so nothing of it changes there
    const turn = [...passing.keys()].filter(slot => !paid.has(slot)).sort((a, b) => levelOf(a) - levelOf(b) || waited.get(a)! - waited.get(b)!)
      .map(slot => ({ slot, beside: [] as number[] }));
    for (const one of turn) { yield; one.beside = this.beside(one.slot).filter(other => levelOf(other) >= levelOf(one.slot)); }
    const touched = new Set<number>(), adds = ({ beside }: typeof turn[number]) => beside.reduce((sum, other) => sum + Number(!touched.has(other) && !paid.has(other)), 0);
    for (let next: typeof turn[number] | undefined = turn.shift(); next; ) {
      for (const other of next.beside) if (!paid.has(other)) touched.add(other);
      out.push(next.slot);
      yield;
      let least = most - touched.size + 1, at = -1;
      for (const [n, one] of turn.entries()) { const more = adds(one); if (more < least) { least = more; at = n; if (!more) break; } }
      next = at < 0 ? undefined : turn.splice(at, 1)[0];
    }
    return out;
  }

  private boxed({ slot, name }: Standing) { boxOf(name, this.boxes, 4 * slot); }

  beside(slot: number, name?: PageName) {
    const box = name && new Float64Array(4);
    if (box) boxOf(name, box);
    return this.near(this.pages, new Set([box ? 0 : slot]), box ?? this.boxes).map(page => page.slot);
  }

  // source: on a cube two squares of its faces meet when their middles are no further apart along any axis than their two half widths
  private near(pages: readonly Standing[], slots: ReadonlySet<number>, boxes: Float64Array, noWider = false) {
    if (slots.size > MOST_APART) return pages;
    const from = [...slots].flatMap(slot => [...boxes.subarray(4 * slot, 4 * slot + 4)]);
    return pages.filter(({ slot }) => {
      const o = 4 * slot, x = this.boxes[o]!, y = this.boxes[o + 1]!, z = this.boxes[o + 2]!, half = this.boxes[o + 3]! + EDGE;
      for (let k = 0; k < from.length; k += 4) {
        // source: OURS, a page reads its own ground and that of pages as wide or wider, never of a finer one
        if (noWider && this.boxes[o + 3]! > from[k + 3]!) continue;
        const reach = half + from[k + 3]!;
        if (Math.abs(x - from[k]!) <= reach && Math.abs(y - from[k + 1]!) <= reach && Math.abs(z - from[k + 2]!) <= reach) return true;
      }
      return false;
    });
  }

  *settle(pages: readonly Standing[], view: GroundView, nowS: number, lay: (slot: number, sheet: Sheet) => void, pace: Pace = 'soft', most = Infinity, seen?: Seen, stoodS = 0, feetOverM = 0, paid: ReadonlySet<number> = NOBODY): Generator<void, void> {
    const { changed, standing } = this, left = new Set(this.pages.map(({ slot }) => slot)), dirty = new Set<number>();
    const alike = (a: Standing | undefined, b: Standing) => !!a && a.covered === b.covered && a.name.level === b.name.level && a.name.face === b.name.face && a.name.i === b.name.i && a.name.j === b.name.j;
    for (const page of pages) { left.delete(page.slot); if (!alike(standing[page.slot], page)) changed.add(page.slot); }
    if (!changed.size && !left.size && !this.moving) return;
    const mark = (slots: ReadonlySet<number>) => { for (const { slot } of this.near(pages, slots, this.boxes, true)) dirty.add(slot); };
    if (changed.size || left.size) {
      this.chains = new Map();
      for (const slot of left) { changed.add(slot); standing[slot] = undefined; }
      const were = new Set([...changed].filter(slot => this.boxes[4 * slot + 3]));
      const before = this.near(pages.filter(page => alike(standing[page.slot], page)), were, this.boxes, true);
      for (const { slot } of before) dirty.add(slot);
      for (const page of pages) { if (changed.has(page.slot)) this.boxed(page); standing[page.slot] = page; }
      for (const slot of left) changed.delete(slot);
      mark(changed);
    }
    // source: OURS, where no ground stood before there is nothing to pass from, and waiting for room would only show the wide ground under a fine page
    const room = this.pages.length ? most : Infinity;
    this.pages = pages;
    yield* this.ripen(pages, view, nowS, changed, pace, room, seen, stoodS, feetOverM, paid);
    if (changed.size) mark(changed);
    changed.clear();
    if (!dirty.size) { this.freeCorners(); return; }
    this.points = new Map();
    const fresh: Standing[] = [];
    for (const page of pages) {
      if (!dirty.has(page.slot) && this.fields[page.slot]?.from.some(slot => dirty.has(slot))) dirty.add(page.slot);
      if (!dirty.has(page.slot)) continue;
      this.fields[page.slot] = undefined;
      fresh.push(page);
    }
    for (const page of fresh) { yield; this.show(page, this.field(page), lay); }
    this.freeCorners();
  }

  // source: OURS, once the texels of a page stand whole nothing reads the ground between its corners, 50 KB, unless a page beside it still passes from it; it takes .35 ms to make again (Node on a loaded M3, 2 January 2027)
  private freeCorners() {
    if (this.moving) return;
    let inUse: Set<Sheet> | undefined;
    for (const kept of this.stored) if (kept?.some(({ held }) => isOwn(held) && held.ripe === 1 && held.joint === 1)) for (const { held } of kept) {
      const made = held.between?.();
      if (!made || !(inUse ??= new Set(this.laid.flatMap(one => one?.sheets ?? []))).has(made)) held.letGo?.();
    }
  }

  private show({ slot, name }: Standing, field: Field, lay: (slot: number, sheet: Sheet) => void) {
    const { contents } = field, chain = this.chain(slot), held = contents.map(content => chain.find(one => one.content === content)!), was = this.laid[slot];
    // source: relief.ts paintsMixed, a page without paint of its own takes the colours that its place has further up
    const paint = held.some(isPaint) ? undefined : chain.find(isPaint);
    const sheets = [...held.map(({ sheet }) => sheet()), ...paint ? [paint.sheet()] : []];
    const alike = (a: Float64Array, b: Float64Array) => a.length === b.length && a.every((x, n) => x === b[n]);
    if (was && was.sheets.length === sheets.length && sheets.every((sheet, k) => sheet === was.sheets[k]) && alike(field.inside, was.field.inside)
      && field.corners.every((row, q) => alike(row, was.field.corners[q]!)) && field.edges.every((edge, q) => alike(edge, was.field.edges[q]!))) return;
    const parts = contents.map((content, k) => ({ sheet: sheets[k]!, levels: name.level - depthOf(content), ...contents.length > 1 && { weights: this.texels(field, k) } }));
    this.laid[slot] = { field, sheets };
    if (paint) parts.unshift({ sheet: paint.sheet(), levels: name.level - depthOf(paint.content), weights: NONE });
    lay(slot, blendSheets(parts, name, SIDE, texelM(this.radiusM, name.level)));
  }
}
