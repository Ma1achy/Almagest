import { mat3ToQuat } from '../../../core/physics/frames/rotation';
import { NONE, type MaterialRow } from '../../../core/physics/matter/types';
import { heard } from '../../../core/workers/spawn';
import { attemptAsync } from '../../../core/result';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../core/math/vec';
import { each } from '../../../core/math/geometry/components';
import type { Made, MadeParts } from '../../../makers/shared/records/things';
import type { Moment } from '../../../universe/time/clock';
import type { Jobs } from '../../run/jobs/queue';
import { DETAIL_STEP, inView, outOfRange } from '../../run/level/choose';
import { JOINT_WORDS } from '../../run/things/joints';
import { seen, type Entry, type ItemFrames, type Seen } from '../../run/things/items';
import type { AnyDrawnKind, AnyKind } from '../../run/things/kind';
import { putInstance } from '../crowds/pack';
import { INSTANCE_WORDS } from '../crowds/types';
import { NEAR_M } from '../debug-picture/view';
import { recipeKey } from '../matter/layers';
import { layoutsOf, materialsOf, programCode, rowValues } from './code';
import { cornersOf, errorsOf, factsOf, inputOf, levelAt, levelsOf, type FormLevels, type MeshFacts } from './levels';
import { SolidSender, type SolidItem, type SolidLevel } from './scene';

// source: OURS, the same allowance as LIMITS in session/selection.ts
const ERROR_PX = 1;
const COARSEST_PX = 32;
// source: thin.wgsl, Cook et al. (2007): a kept thing stays above one pixel wide
const LEAST_PX = 1.5;
// source: measured in software at 960 by 600; one triangle for each pixel, and three in a wood close by
const TRIANGLES_PER_PIXEL = 3;
const MOST_THINGS = 4096, MOST_PLACED = 120_000;
const TAKE_BYTES = 8 << 20;
// A thing takes its pieces when it is this much farther off than the first near level asks, and drops them this much later.
const PIECES_AHEAD = 1.6, PIECES_LATE = 2.2;

export interface GatherAsk {
  readonly entries: Iterable<Entry>;
  readonly now: ItemFrames;
  readonly ahead: readonly ItemFrames[];
  readonly camera: { readonly width: number; readonly height: number };
  readonly focalPx: number;
  readonly bands: Bands;
}
interface Drawn { readonly kind: AnyDrawnKind; readonly code: () => string }
interface Held { readonly entry: Entry; readonly item: Entry['item']; readonly near: boolean; readonly moment: Moment; readonly bands: Bands; readonly solid: SolidItem }
interface Wanted { readonly s: Seen; readonly form: FormLevels; readonly errors: readonly number[]; readonly near: boolean; readonly inPicture: boolean; readonly soonM: number }

export class SolidGather {
  private sender?: SolidSender;
  private readonly facts = new Map<string, MeshFacts>();
  private readonly parts = new Map<string, MadeParts>();
  private readonly held = new Map<string, Held>();
  private readonly drawn = new Map<string, Drawn | 'coming' | 'none'>();
  private kinds = new Set<AnyKind>();
  private errorPx = ERROR_PX;
  missing = 0;
  numbers = { things: 0, placed: 0, triangles: 0, forms: 0, errorPx: ERROR_PX };

  constructor(private readonly jobs: Jobs, private readonly drawnKind: (kind: AnyKind) => Promise<AnyDrawnKind | undefined>, private readonly wake: () => void) {}

  draws(kind: AnyKind): boolean { return typeof this.drawnOf(kind) === 'object'; }
  private drawnOf(kind: AnyKind) {
    const known = this.drawn.get(kind.id);
    if (known) return known;
    this.drawn.set(kind.id, 'coming');
    heard(attemptAsync(() => this.drawnKind(kind), cause => ({ kind: 'drawn-kind', cause } as const)).then(found => {
      if (!found.ok) { this.drawn.delete(kind.id); throw found.error.cause; }
      let text: string | undefined;
      const own = found.value;
      this.drawn.set(kind.id, own ? { kind: own, code: () => text ??= programCode(own) } : 'none');
      this.wake();
    }), `Could not load the drawing of '${kind.id}'`);
    return 'coming';
  }

  show(sender: SolidSender, ask: GatherAsk): readonly Seen[] {
    if (this.sender !== sender) this.held.clear();
    this.sender = sender;
    let coming = 0;
    const { camera, focalPx, now } = ask, others: Seen[] = [];
    const things: Seen[] = [];
    for (const entry of ask.entries) {
      const s = seen(entry, now);
      if (!s) continue;
      const drawn = this.drawnOf(entry.kind);
      if (drawn === 'none') { others.push(s); continue; }
      if (drawn === 'coming') { coming++; continue; }
      if (!outOfRange(s)) things.push(s);
    }
    this.take(new Set([...things.map(s => s.entry.kind), ...this.kinds]));
    const wide = (s: Seen) => s.originM <= s.entry.reachM ? Infinity : s.entry.reachM / s.originM;
    things.sort((a, b) => wide(b) - wide(a) || (a.entry.key < b.entry.key ? -1 : 1));
    if (things.length > MOST_THINGS) things.length = MOST_THINGS;
    const wanted = things.map((s): Wanted => {
      this.refine(s.entry);
      const { kind, item } = s.entry, form = levelsOf(kind, item.data), errors = errorsOf(form, this.facts);
      let soonM = s.distM;
      for (const later of ask.ahead) soonM = Math.min(soonM, seen(s.entry, later)?.distM ?? Infinity);
      const wasNear = this.held.get(s.entry.key)?.near ?? false;
      const reachM = form.near ? form.scale * errors[form.near - 1]! * focalPx * (wasNear ? PIECES_LATE : PIECES_AHEAD) : Infinity;
      return { s, form, errors, near: !(Math.min(soonM, s.distM) > reachM), inPicture: inView(s, camera, focalPx), soonM };
    });
    this.fit(wanted, camera, focalPx);
    this.ask(wanted, focalPx);
    this.missing += coming;
    this.lay(wanted, ask);
    return others;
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
    for (const level of levelsOf(kind, item.data).levels) {
      const parts = level.needs.map(key => this.parts.get(key)).find(Boolean);
      if (!parts) continue;
      entry.item = kind.refine(item, parts);
      entry.reachM = kind.reachM(entry.item);
      return;
    }
  }

  private ready({ levels }: FormLevels, level: number): boolean { return levels[level]!.needs.every(key => this.sender!.hasMesh(key)); }

  // The error allowed rises for near and far alike until the picture has room for its triangles.
  private fit(wanted: readonly Wanted[], { width, height }: GatherAsk['camera'], focalPx: number): void {
    const most = TRIANGLES_PER_PIXEL * width * height;
    const count = (errorPx: number) => {
      let corners = 0;
      for (const { s, form, errors, near, inPicture } of wanted) {
        if (!inPicture) continue;
        const allowedM = errorPx * Math.max(s.distM, NEAR_M) / (focalPx * form.scale), want = Math.min(levelAt(errors, allowedM), near ? Infinity : form.near - 1);
        let level = want;
        while (level > 0 && !this.ready(form, level)) level--;
        const { pieces, groups } = s.entry.item;
        form.levels[level]!.slots.forEach((use, slot) => {
          const each = cornersOf(use, this.facts);
          if (each) corners += each * (groups ? groups.reduce((sum, g) => sum + ((g.mesh ?? 0) === slot ? g.count : 0), 0) : slot ? 0 : pieces?.length ?? 1);
        });
      }
      return corners / 3;
    };
    let errorPx = Math.max(ERROR_PX, this.errorPx / DETAIL_STEP), triangles = count(errorPx);
    while (triangles > most && errorPx < COARSEST_PX) triangles = count(errorPx *= DETAIL_STEP);
    this.errorPx = errorPx;
    Object.assign(this.numbers, { triangles, errorPx });
  }

  private ask(wanted: readonly Wanted[], focalPx: number): void {
    const { jobs } = this, kinds = new Set<AnyKind>(), awaited = new Set<string>();
    for (const { s, form, errors, inPicture, soonM } of wanted) {
      const { kind, levels, scale } = form;
      if (!kind.jobs) continue;
      kinds.add(kind);
      const at = (distM: number) => levelAt(errors, this.errorPx * Math.max(distM, NEAR_M) / (focalPx * scale));
      const wide = s.entry.reachM / Math.max(s.distM, NEAR_M), now = at(s.distM);
      const first = levels.findIndex(level => level.needs.length);
      const want = (level: number, priority: number, shown: boolean) => {
        for (const use of levels[level]!.slots) {
          if (!use.key || !use.job) continue;
          this.sender!.use(use.key);
          if (this.sender!.hasMesh(use.key) || jobs.hopeless(use.key)) continue;
          if (shown) awaited.add(use.key);
          jobs.ask(kind, use.job, inputOf(kind, use.job, form.data), priority);
        }
      };
      if (first >= 0 && now >= first) want(first, (inPicture ? 2 : 1) + wide, inPicture);
      if (now > first) want(now, (inPicture ? 1 : 0.5) * wide / (1 + wide), inPicture);
      if (soonM < s.distM) want(at(soonM), 0.04, false);
      const farther = at(s.distM + 2 * s.entry.reachM);
      if (farther !== now && farther > first) want(farther, 0.04, false);
    }
    for (const kind of this.kinds) if (!kinds.has(kind) && kind.jobs) jobs.begin(kind);
    this.kinds = kinds;
    if (kinds.size) jobs.begin(...kinds);
    this.missing = awaited.size;
  }

  private lay(wanted: readonly Wanted[], ask: GatherAsk): void {
    const shown = new Map<string, SolidItem>(), forms = new Set<string>();
    let placed = 0;
    for (const want of wanted) {
      const { s: { entry }, form, near } = want, { kind, item } = entry;
      const known = this.held.get(entry.key), moving = !!(kind.time || kind.joints || item.place.way);
      const fresh = known?.entry === entry && known.item === item && known.near === near && known.bands === ask.bands && (!moving || known.moment === ask.now.time);
      const ids = form.levels[0]!.slots.map((_, slot) => this.formOf(want, slot));
      forms.add(form.key + near);
      const solid = fresh ? known.solid : this.solidOf(want, ids, ask);
      if (!fresh) this.held.set(entry.key, { entry, item, near, moment: ask.now.time, bands: ask.bands, solid });
      placed += solid.placed.length / INSTANCE_WORDS;
      if (placed > MOST_PLACED) break;
      shown.set(entry.key, solid);
    }
    for (const key of this.held.keys()) if (!shown.has(key)) this.held.delete(key);
    this.sender!.show(shown, { errorPx: this.errorPx, leastPx: LEAST_PX });
    Object.assign(this.numbers, { things: shown.size, placed, forms: forms.size });
  }

  private formOf({ form, errors, near }: Wanted, slot: number): number {
    const drawn = this.drawn.get(form.kind.id) as Drawn, sender = this.sender!;
    const program = sender.program(form.kind.id, drawn.code);
    const levels: SolidLevel[] = [];
    for (let level = (near ? form.levels.length : form.near) - 1; level >= 0; level--) {
      if (!this.ready(form, level)) continue;
      const { slots, needs } = form.levels[level]!, use = slots[slot]!;
      const errorM = Number.isFinite(errors[level]!) ? errors[level]! : 1e30;
      levels.push({ level, errorM, needs, mesh: use.key, corners: cornersOf(use, this.facts) });
    }
    return sender.form(`${form.key}|${slot}|${near}`, { program, slot, levels });
  }

  private readonly materialRow = (material: MaterialRow): number => this.sender!.material(recipeKey(material), () => material);

  private solidOf({ s, form, near }: Wanted, forms: readonly number[], { now, bands }: GatherAsk): SolidItem {
    const { entry, own, offset } = s, { kind, item, reachM } = entry, { row, piece } = layoutsOf(kind), data = item.data as object;
    const materialRow = materialsOf(kind, this.materialRow), joints = kind.joints?.count(data) ?? 0;
    const size = item.size ?? 1, metres = now.in(item.place.frame)!.metres;
    const groups = item.groups ?? [{ count: item.pieces?.length ?? 1, at: [0, 0, 0] as const, reachM: reachM / size, mesh: 0 }];
    const active = forms.map((_, slot) => form.levels.slice(0, near ? undefined : form.near).some(level => level.slots[slot]!.key || level.slots[slot]!.corners));
    const count = groups.reduce((sum, g) => sum + (active[g.mesh ?? 0] ? g.count : 0), 0);
    const words = new Uint32Array(row.words + joints * JOINT_WORDS + count * piece.words), placed = new Float32Array(count * INSTANCE_WORDS), placedWords = new Uint32Array(placed.buffer);
    row.write(rowValues(kind, data, now.time, bands), words, 0, materialRow);
    const jointsAt = row.words, piecesAt = jointsAt + joints * JOINT_WORDS;
    if (joints) kind.joints!.at(data, now.time, new Float32Array(words.buffer, 4 * jointsAt, joints * JOINT_WORDS));
    const [a, b, c] = own, rotation = mat3ToQuat([a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]);
    const inFrame = ([x, y, z]: readonly [number, number, number]): Vector3 => each(i => size * (x * a[i]! + y * b[i]! + z * c[i]!) / metres);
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
          ...together && { whole: { centre: [0, 0, 0], radiusM: reachM } },
        });
        placedWords.set([0, wordAt, joints ? jointsAt : NONE, piecesAt], at * INSTANCE_WORDS + 20);
        at++;
      }
      from += group.count;
    }
    return { key: entry.key, frame: item.place.frame, at: offset, radiusM: reachM, words, placed };
  }
}

// source: Weyl sequence of the golden ratio, Knuth (1998) volume 3, 6.4
const lotOf = (n: number, piece: number): number => ((Math.imul(n + 1, 0x9e3779b1) ^ Math.imul(piece + 1, 0x85ebca6b)) >>> 0) / 2 ** 32;
