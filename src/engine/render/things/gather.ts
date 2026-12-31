import { mat3ToQuat } from '../../../core/physics/frames/rotation';
import { broken } from '../../../core/result';
import { NONE, type MaterialRow } from '../../../core/physics/matter/types';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../core/math/vec';
import { each } from '../../../core/math/geometry/components';
import type { Made, MadeParts, PieceGroup } from '../../../makers/shared/records/things';
import type { Moment } from '../../../universe/time/clock';
import type { Jobs } from '../../run/jobs/queue';
import { DETAIL_STEP, inView, outOfRange } from '../../run/level/choose';
import { JOINT_WORDS } from '../../run/things/joints';
import { seen, type Entry, type ItemFrames, type Seen } from '../../run/things/items';
import type { AnyKind } from '../../run/things/kind';
import { putInstance } from '../crowds/pack';
import { INSTANCE_WORDS } from '../crowds/types';
import { NEAR_M } from '../debug-picture/view';
import { recipeKey } from '../matter/layers';
import { layoutsOf, rowValues } from './layouts';
import { copyRungs, eyeHighM, levelBall, type CopyRung } from './copies';
import { cornersOf, errorsOf, factsOf, inputOf, levelAt, levelsOf, type FormLevels, type MeshFacts } from './levels';
import { standing } from './mist/rows';
import { SolidSender, type SolidItem, type SolidLevel } from './scene';

// source: OURS, the same allowance as LIMITS in session/selection.ts
const ERROR_PX = 1;
const COARSEST_PX = 16;
// source: OURS, the least width in thin.wgsl
const LEAST_PX = 1.5;
// source: OURS, three triangles for each pixel, and as many in a small picture as in one of 1920 by 1080, for leaves are no fewer there
const TRIANGLES_PER_PIXEL = 3, LEAST_TRIANGLES = 6.2e6;
const SPREAD = [[-0.8, 0.14], [-0.4, 0.23], [0, 0.26], [0.4, 0.23], [0.8, 0.14]] as const, ALONE = [[0, 1]] as const;
const MOST_THINGS = 4096, MOST_PLACED = 120_000;
// source: OURS, a form is asked for by the pixels by which what stands there is off, told ever less finely towards this many, and by a tenth of them beside the picture
const MOST_LACK_PX = 16, BESIDE = 0.1;
const TAKE_BYTES = 8 << 20;
const PIECES_AHEAD = 1.6, PIECES_LATE = 2.2;

export interface GatherAsk {
  readonly entries: Iterable<Entry>;
  readonly now: ItemFrames;
  readonly ahead: readonly ItemFrames[];
  readonly camera: { readonly width: number; readonly height: number };
  readonly focalPx: number;
  readonly bands: Bands;
  readonly errorPx?: number;
}
interface Held { readonly entry: Entry; readonly item: Entry['item']; readonly near: boolean; readonly eyeM?: number; readonly moment: Moment; readonly bands: Bands; readonly solid: SolidItem }
interface Wanted { readonly s: Seen; readonly form: FormLevels; readonly errors: readonly number[]; readonly near: boolean; readonly inPicture: boolean; readonly soonM: number; readonly eyeM?: number; readonly rungs?: readonly CopyRung[] }

export class SolidGather {
  private sender?: SolidSender;
  private readonly facts = new Map<string, MeshFacts>();
  private readonly parts = new Map<string, MadeParts>();
  private readonly held = new Map<string, Held>();
  private kinds = new Set<AnyKind>();
  private errorPx = ERROR_PX;
  missing = 0;
  waitingFor: readonly string[] = [];
  numbers = { things: 0, placed: 0, triangles: 0, forms: 0, errorPx: ERROR_PX };

  constructor(private readonly jobs: Jobs, private readonly sourceOf: (id: string) => string | undefined) {}

  show(sender: SolidSender, ask: GatherAsk): void {
    if (this.sender !== sender) this.held.clear();
    this.sender = sender;
    const { camera, focalPx, now } = ask;
    const things: Seen[] = [];
    for (const entry of ask.entries) {
      const s = seen(entry, now);
      if (s && !outOfRange(s)) things.push(s);
    }
    this.take(new Set([...things.map(s => s.entry.kind), ...this.kinds]));
    const wide = (s: Seen) => s.originM <= s.entry.reachM ? Infinity : s.entry.reachM / s.originM;
    const order = new Map(things.map(s => [s, { shows: things.length > MOST_THINGS && inView(s, camera, focalPx) ? 0 : 1, wide: wide(s) }] as const));
    things.sort((a, b) => { const p = order.get(a)!, q = order.get(b)!; return p.shows - q.shows || q.wide - p.wide || (a.entry.key < b.entry.key ? -1 : 1); });
    if (things.length > MOST_THINGS) things.length = MOST_THINGS;
    const wanted = things.map((s): Wanted => {
      this.refine(s.entry);
      const { kind, item } = s.entry, form = levelsOf(kind, item), errors = errorsOf(form, this.facts);
      const apart = form.near > 0 && !!kind.distributed, eyeM = apart && item.groups?.some(g => g.postM !== undefined) ? eyeHighM(s) : undefined;
      const rungs = (apart || !form.near) && (item.groups?.length ?? 0) > 1 ? copyRungs(s, camera, focalPx) : undefined;
      const least = apart && rungs ? rungs.reduce((m, r) => Math.min(m, r.distM), Infinity) : s.distM;
      let soonM = s.distM, soonest = least;
      for (const later of ask.ahead) { const then = seen(s.entry, later); soonM = Math.min(soonM, then?.distM ?? Infinity); if (then) soonest = Math.min(soonest, least - s.originM + then.originM); }
      const wasNear = this.held.get(s.entry.key)?.near ?? false;
      const reachM = form.near ? form.scale * errors[form.near - 1]! * focalPx * (wasNear ? PIECES_LATE : PIECES_AHEAD) : Infinity;
      return { s, form, errors, near: ask.errorPx !== undefined && ask.errorPx < ERROR_PX || !(soonest > reachM), inPicture: inView(s, camera, focalPx), soonM, eyeM, ...rungs && { rungs } };
    });
    this.fit(wanted, ask);
    this.ask(wanted, focalPx);
    this.lay(wanted, ask);
  }

  private take(kinds: ReadonlySet<AnyKind>): void {
    for (const kind of kinds) if (kind.jobs) for (const { key, made } of this.jobs.take<Made>(kind, TAKE_BYTES)) {
      this.facts.set(key, factsOf(made));
      if (made.parts) this.parts.set(key, made.parts);
      this.sender!.mesh(key, made);
    }
  }

  private refine(entry: Entry): void {
    const { kind, item } = entry;
    if (!item.whole || !kind.refine) return;
    for (const level of levelsOf(kind, item).levels) {
      const parts = level.needs.map(key => this.parts.get(key)).find(Boolean);
      if (!parts) continue;
      entry.item = kind.refine(item, parts);
      entry.reachM = kind.reachM(entry.item);
      return;
    }
  }

  private ready({ levels }: FormLevels, level: number): boolean { return levels[level]!.needs.every(key => this.sender!.hasMesh(key)); }

  private grown(form: FormLevels, have: (key: string) => boolean): boolean {
    const { levels, near } = form, late = levels[0]!.slots.map((_, slot) => slot).filter(slot => levels.some((l, i) => i >= near && l.slots[slot]!.key) && !levels.some((l, i) => i < near && l.slots[slot]!.key));
    return near > 0 && late.length > 0 && late.every(slot => levels.some((l, i) => i >= near && l.slots[slot]!.key && have(l.slots[slot]!.key!)));
  }
  private slotLevel(form: FormLevels, near: boolean, slot: number, level: number): number | undefined {
    if (!form.near) return level;
    if (!near) return Math.min(level, form.near - 1);
    const far = form.levels.some((l, i) => i < form.near && l.slots[slot]!.key), close = form.levels.some((l, i) => i >= form.near && l.slots[slot]!.key);
    return close ? far ? level : Math.max(level, form.near) : undefined;
  }

  private known({ levels }: FormLevels, level: number): number {
    while (level > 0 && !levels[level]!.needs.every(key => this.facts.has(key))) level--;
    return level;
  }

  private fit(wanted: readonly Wanted[], { camera: { width, height }, focalPx, errorPx: fixed }: GatherAsk): void {
    const most = Math.max(LEAST_TRIANGLES, TRIANGLES_PER_PIXEL * width * height);
    const count = (errorPx: number) => {
      let corners = 0;
      for (const { s, form, errors, near, inPicture, rungs } of wanted) {
        if (!inPicture) continue;
        if (rungs) {
          for (const { slot, distM, seen: copies } of rungs) if (copies) {
            const level = this.slotLevel(form, near, slot, levelAt(errors, errorPx * distM / (focalPx * form.scale)));
            if (level !== undefined) corners += copies * cornersOf(form.levels[this.known(form, level)]!.slots[slot]!, this.facts);
          }
          continue;
        }
        const { pieces, groups } = s.entry.item, spread = form.near ? ALONE : SPREAD;
        for (const [along, weight] of spread) {
          const allowedM = errorPx * Math.max(form.near ? s.distM : Math.abs(s.originM + along * s.entry.reachM), NEAR_M) / (focalPx * form.scale);
          const level = this.known(form, Math.min(levelAt(errors, allowedM), near ? Infinity : form.near - 1));
          form.levels[level]!.slots.forEach((use, slot) => {
            const each = cornersOf(use, this.facts);
            if (each) corners += weight * each * (groups ? groups.reduce((sum, g) => sum + ((g.mesh ?? 0) === slot ? g.count : 0), 0) : slot ? 0 : pieces?.length ?? 1);
          });
        }
      }
      return corners / 3;
    };
    let errorPx = fixed ?? ERROR_PX, triangles = count(errorPx);
    while (fixed === undefined && triangles > most && errorPx < COARSEST_PX) triangles = count(errorPx *= DETAIL_STEP);
    this.errorPx = errorPx;
    Object.assign(this.numbers, { triangles, errorPx });
  }

  private ask(wanted: readonly Wanted[], focalPx: number): void {
    const { jobs } = this, kinds = new Set<AnyKind>(), awaited = new Map<string, string>();
    for (const { s, form, errors, near, inPicture, soonM, rungs } of wanted) {
      const { kind, levels, scale } = form;
      if (!kind.jobs) continue;
      kinds.add(kind);
      const at = (distM: number) => levelAt(errors, this.errorPx * Math.max(distM, NEAR_M) / (focalPx * scale));
      const least = rungs?.reduce((m, r) => r.seen ? Math.min(m, r.distM) : m, Infinity) ?? s.distM;
      const nearest = Number.isFinite(least) ? least : s.distM, now = at(nearest);
      const first = levels.findIndex(level => level.needs.length);
      const want = (level: number, priority: number, shown: boolean) => {
        for (const use of levels[level]!.slots) {
          if (!use.key || !use.job) continue;
          this.sender!.use(use.key);
          if (this.sender!.hasMesh(use.key) || jobs.hopeless(use.key)) continue;
          if (shown) awaited.set(use.key, kind.id + ' ' + use.key);
          jobs.ask(kind, use.job, inputOf(kind, use.job, form.data), priority);
        }
      };
      const lack = (distM: number, level: number) => {
        let drawn = level - 1;
        while (drawn > 0 && !this.ready(form, drawn)) drawn--;
        const px = Math.min(errors[Math.max(drawn, 0)]!, s.entry.reachM / scale) * scale * focalPx / Math.max(distM, NEAR_M);
        return (inPicture ? 1 : BESIDE) * px / (1 + px / MOST_LACK_PX);
      };
      if (first >= 0 && now >= first && (now === first || !this.ready(form, first))) want(first, lack(nearest, first), inPicture);
      if (rungs) {
        const asked = new Map<number, number>();
        for (const { slot, distM, seen: copies } of rungs) if (copies) {
          const level = this.slotLevel(form, near, slot, at(distM)) ?? first;
          if (level > first) asked.set(level, Math.max(lack(distM, level), asked.get(level) ?? 0));
        }
        for (const [level, px] of asked) want(level, px, true);
      } else if (now > first) want(now, lack(nearest, now), inPicture);
      if (soonM < s.distM) want(at(soonM), 0.04, false);
      const farther = at(s.distM + 2 * s.entry.reachM);
      if (farther !== now && farther > first) want(farther, 0.04, false);
    }
    for (const kind of this.kinds) if (!kinds.has(kind) && kind.jobs) jobs.begin(kind);
    this.kinds = kinds;
    if (kinds.size) jobs.begin(...kinds);
    this.missing = awaited.size;
    this.waitingFor = [...awaited.values()];
  }

  private lay(wanted: readonly Wanted[], ask: GatherAsk): void {
    const shown = new Map<string, SolidItem>(), forms = new Set<string>();
    let placed = 0;
    for (const want of wanted) {
      const { s: { entry }, form, near, eyeM } = want, { kind, item } = entry;
      const known = this.held.get(entry.key), moving = !!(kind.time || kind.joints || item.place.way);
      const fresh = known?.entry === entry && known.item === item && known.near === near && known.eyeM === eyeM && known.bands === ask.bands && (!moving || known.moment === ask.now.time);
      const ids = form.levels[0]!.slots.map((_, slot) => this.formOf(want, slot));
      forms.add(form.key + near);
      const solid = fresh ? known.solid : this.solidOf(want, ids, ask);
      if (!fresh) this.held.set(entry.key, { entry, item, near, eyeM, moment: ask.now.time, bands: ask.bands, solid });
      placed += solid.placed.length / INSTANCE_WORDS;
      if (placed > MOST_PLACED) break;
      shown.set(entry.key, solid);
    }
    for (const key of this.held.keys()) if (!shown.has(key)) this.held.delete(key);
    this.sender!.show(shown, { errorPx: this.errorPx, leastPx: Math.min(LEAST_PX, ask.errorPx ?? LEAST_PX) });
    Object.assign(this.numbers, { things: shown.size, placed, forms: forms.size });
  }

  private formOf({ form, errors, near }: Wanted, slot: number): number {
    const sender = this.sender!, program = sender.program(form.kind.id, this.sourceOf(form.kind.id) ?? broken(`Give the kind '${form.kind.id}' a folder in the registry`));
    const levels: SolidLevel[] = [], grown = near && !!form.kind.distributed && this.grown(form, key => sender.hasMesh(key));
    for (let level = (near ? form.levels.length : form.near) - 1; level >= 0; level--) {
      const { slots, needs } = form.levels[level]!, use = slots[slot]!;
      if (grown ? this.slotLevel(form, near, slot, level) !== level || !!use.key && !sender.hasMesh(use.key) : !this.ready(form, level)) continue;
      const errorM = Number.isFinite(errors[level]!) ? errors[level]! : 1e30;
      levels.push({ level, errorM, needs, mesh: use.key, corners: cornersOf(use, this.facts) });
    }
    if (!levels.length) levels.push({ level: 0, errorM: 1e30, needs: [], corners: 0 });
    return sender.form(`${form.key}|${slot}|${near}`, { program, slot, levels });
  }

  private readonly materialRow = (material: MaterialRow): number => this.sender!.material(recipeKey(material), () => material);

  private solidOf({ s, form, near, eyeM }: Wanted, forms: readonly number[], { now, bands }: GatherAsk): SolidItem {
    const { entry, own, offset } = s, { kind, item, reachM } = entry, { row, piece } = layoutsOf(kind), data = item.data as object;
    const { materialRow } = this, joints = kind.joints?.count(data) ?? 0;
    const size = item.size ?? 1, metres = now.in(item.place.frame)!.metres;
    const groups = item.groups ?? [{ count: item.pieces?.length ?? 1, at: [0, 0, 0] as const, reachM: reachM / size, mesh: 0 }];
    const active = forms.map((_, slot) => form.levels.slice(0, near ? undefined : form.near).some(level => level.slots[slot]!.key || level.slots[slot]!.corners));
    const count = groups.reduce((sum, g) => sum + (active[g.mesh ?? 0] ? g.count : 0), 0);
    const words = new Uint32Array(row.words + joints * JOINT_WORDS + count * piece.words), placed = new Float32Array(count * INSTANCE_WORDS), placedWords = new Uint32Array(placed.buffer);
    row.write(rowValues(kind, data, now.time, bands), words, 0, materialRow);
    const jointsAt = row.words, piecesAt = jointsAt + joints * JOINT_WORDS;
    if (joints) kind.joints!.at(data, now.time, new Float32Array(words.buffer, 4 * jointsAt, joints * JOINT_WORDS));
    const [a, b, c] = own;
    const rotation = mat3ToQuat([a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]);
    const inFrame = ([x, y, z]: readonly [number, number, number]): Vector3 => each(i => size * (x * a[i]! + y * b[i]! + z * c[i]!) / metres);
    const ballOf = (group: PieceGroup) => { const ball = levelBall(group, eyeM ?? 0); return { centre: inFrame(ball.at), radiusM: ball.reachM * size }; };
    const together = form.near > 0, thin = reachM < 2 || !!item.pieces && !together;
    let at = 0, from = 0;
    for (const group of groups) {
      const slot = group.mesh ?? 0;
      if (!active[slot]) { from += group.count; continue; }
      for (let i = from; i < from + group.count; i++) {
        const own = item.pieces?.[i], wordAt = piecesAt + at * piece.words;
        const values = own && kind.piece ? kind.piece.values(own) : undefined;
        if (values && piece.fields.length) piece.write(values, words, wordAt, materialRow);
        const spot = kind.piece?.row.fixed.at === 'vec3f' && values ? values.at as readonly [number, number, number] : undefined;
        const alone = !!spot && group.count > 1;
        const centre = inFrame(alone ? spot : group.at), heightM = alone ? kind.heightM?.(item.data, own) ?? group.reachM * size : 0;
        putInstance(placed, placedWords, at, {
          cellIndex: 0, archetypeIndex: forms[slot]!, position: [...offset], scaleM: form.scale, sized: true, rotation,
          radiusM: alone ? Math.min(Math.max(heightM, 0.02), group.reachM * size) : Math.min(group.reachM * size, reachM), emitterId: item.n, reflectance: [0, 0, 0], centre, thin, lot: lotOf(item.n, i),
          ...together && { whole: kind.distributed ? ballOf(group) : { centre: [0, 0, 0], radiusM: reachM } },
        });
        placedWords.set([0, wordAt, joints ? jointsAt : NONE, piecesAt], at * INSTANCE_WORDS + 20);
        at++;
      }
      from += group.count;
    }
    const bodies = standing(kind.mist?.(item.data) ?? []);
    return { key: entry.key, frame: item.place.frame, at: offset, radiusM: reachM, words, placed, ...bodies.length && { mist: { axes: own, size, bodies } } };
  }
}

// source: Weyl sequence of the golden ratio, Knuth (1998) volume 3, 6.4
const lotOf = (n: number, piece: number): number => ((Math.imul(n + 1, 0x9e3779b1) ^ Math.imul(piece + 1, 0x85ebca6b)) >>> 0) / 2 ** 32;
