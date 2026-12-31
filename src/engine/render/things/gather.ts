import { profileMs } from '../../../core/tape/profile';
import { mat3ToQuat } from '../../../core/physics/frames/rotation';
import { broken } from '../../../core/result';
import { NONE, type MaterialRow } from '../../../core/physics/matter/types';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../core/math/vec';
import { each } from '../../../core/math/geometry/components';
import type { Made, MadeParts } from '../../../makers/shared/records/things';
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
import { copyRungs, type CopyRung } from './copies';
import { cornersOf, errorsOf, factsOf, inputOf, levelAt, levelsOf, type FormLevels, type MeshFacts } from './levels';
import { SolidSender, type SolidItem, type SolidLevel } from './scene';

// source: OURS, the same allowance as LIMITS in session/selection.ts
const ERROR_PX = 1;
const COARSEST_PX = 16;
// source: OURS, the least width in thin.wgsl
const LEAST_PX = 1.5;
// source: OURS, three triangles for each pixel, and a million in a small picture
const TRIANGLES_PER_PIXEL = 3, LEAST_TRIANGLES = 1e6;
const SPREAD = [[-0.8, 0.14], [-0.4, 0.23], [0, 0.26], [0.4, 0.23], [0.8, 0.14]] as const, ALONE = [[0, 1]] as const;
// source: OURS, half the radius, the middle distance from a line through the middle of a round patch
const BESIDE = 0.5;
const MOST_THINGS = 4096, MOST_PLACED = 120_000;
const TAKE_BYTES = 8 << 20;
// source: OURS, those bytes in each frame of a 60 Hz screen, so that a slow frame takes as much as the quick ones it stands for
const TAKE_BYTES_PER_MS = TAKE_BYTES * 60 / 1000;
// source: OURS, a cut that errs by more than this stands for nothing on the picture; ground at the feet waits for its fine cut
const FIRST_PX = 24, FIRST_SHARE = 1.9, LEAST_SHARE = 0.1;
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
interface Held { readonly entry: Entry; readonly item: Entry['item']; readonly near: boolean; readonly moment: Moment; readonly bands: Bands; readonly solid: SolidItem }
interface Wanted { readonly s: Seen; readonly form: FormLevels; readonly errors: readonly number[]; readonly near: boolean; readonly inPicture: boolean; readonly soonM: number; readonly rungs?: readonly CopyRung[] }

export class SolidGather {
  private sender?: SolidSender;
  private readonly facts = new Map<string, MeshFacts>();
  private readonly parts = new Map<string, MadeParts>();
  private readonly held = new Map<string, Held>();
  private kinds = new Set<AnyKind>();
  private errorPx = ERROR_PX;
  missing = 0;
  waitingFor: readonly string[] = [];
  private tookMs?: number;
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
    things.sort((a, b) => wide(b) - wide(a) || (a.entry.key < b.entry.key ? -1 : 1));
    if (things.length > MOST_THINGS) things.length = MOST_THINGS;
    const wanted = things.map((s): Wanted => {
      this.refine(s.entry);
      const { kind, item } = s.entry, form = levelsOf(kind, item), errors = errorsOf(form, this.facts);
      let soonM = s.distM;
      for (const later of ask.ahead) soonM = Math.min(soonM, seen(s.entry, later)?.distM ?? Infinity);
      const wasNear = this.held.get(s.entry.key)?.near ?? false;
      const reachM = form.near ? form.scale * errors[form.near - 1]! * focalPx * (wasNear ? PIECES_LATE : PIECES_AHEAD) : Infinity;
      return { s, form, errors, near: ask.errorPx !== undefined && ask.errorPx < ERROR_PX || !(Math.min(soonM, s.distM) > reachM), inPicture: inView(s, camera, focalPx), soonM,
        ...!form.near && item.groups?.some(({ at }, i) => i > 0 || at.some(Boolean)) && { rungs: copyRungs(s, camera, focalPx) } };
    });
    this.fit(wanted, ask);
    this.ask(wanted, focalPx);
    this.lay(wanted, ask);
  }

  private take(kinds: ReadonlySet<AnyKind>): void {
    const nowMs = profileMs(), bytes = Math.max(TAKE_BYTES, TAKE_BYTES_PER_MS * (nowMs - (this.tookMs ?? nowMs)));
    this.tookMs = nowMs;
    for (const kind of kinds) if (kind.jobs) for (const { key, made } of this.jobs.take<Made>(kind, bytes)) {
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
          for (const { slot, distM, midM, reachM, many, seen: copies } of rungs) if (copies) for (const [along, weight] of many ? SPREAD : ALONE) {
            const allowedM = errorPx * (many ? Math.max(Math.hypot(midM + along * reachM, BESIDE * reachM), NEAR_M) : distM) / (focalPx * form.scale);
            corners += weight * copies * cornersOf(form.levels[this.known(form, levelAt(errors, allowedM))]!.slots[slot]!, this.facts);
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
    for (const { s, form, errors, inPicture, soonM, rungs } of wanted) {
      const { kind, levels, scale } = form;
      if (!kind.jobs) continue;
      kinds.add(kind);
      const at = (distM: number) => levelAt(errors, this.errorPx * Math.max(distM, NEAR_M) / (focalPx * scale));
      const wide = s.entry.reachM / Math.max(s.distM, NEAR_M), least = rungs?.reduce((m, r) => r.seen ? Math.min(m, r.distM) : m, Infinity) ?? s.distM;
      const now = at(Number.isFinite(least) ? least : s.distM);
      const coarsest = levels.findIndex(level => level.needs.length), firstM = rungs ? rungs.reduce((m, r) => r.seen || !inPicture ? Math.max(m, r.distM) : m, 0) : s.distM;
      const first = Math.max(coarsest, Math.min(at(firstM), levelAt(errors, FIRST_PX * Math.max(firstM, NEAR_M) / (focalPx * scale))));
      const want = (level: number, priority: number, shown: boolean) => {
        for (const use of levels[level]!.slots) {
          if (!use.key || !use.job) continue;
          this.sender!.use(use.key);
          if (this.sender!.hasMesh(use.key) || jobs.hopeless(use.key)) continue;
          if (shown) awaited.set(use.key, kind.id + ' ' + use.key);
          jobs.ask(kind, use.job, inputOf(kind, use.job, form.data), priority);
        }
      };
      if (first >= 0 && now >= first) want(first, (inPicture ? 2 : 1) + wide, inPicture);
      if (rungs) {
        const asked = new Map<number, number>();
        for (const { distM, seen: copies } of rungs) if (copies) {
          // source: jobs/priority.ts, a priority is the error on the picture that stands until the work is done; the first cut goes before it
          const level = at(distM), owedPx = errors[first]! * focalPx * scale / Math.max(distM, NEAR_M), share = Math.min(Math.max(FIRST_SHARE * owedPx / FIRST_PX, LEAST_SHARE), FIRST_SHARE);
          if (level !== first) asked.set(level, Math.max(share, asked.get(level) ?? 0));
        }
        for (const [level, share] of asked) want(level, share, true);
      } else if (now > first) want(now, (inPicture ? 1 : 0.5) * wide / (1 + wide), inPicture);
      if (soonM < s.distM) want(at(soonM), 0.04, false);
      const farther = at(s.distM + 2 * s.entry.reachM);
      if (!rungs && farther !== now && farther > first) want(farther, 0.04, false);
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
    this.sender!.show(shown, { errorPx: this.errorPx, leastPx: Math.min(LEAST_PX, ask.errorPx ?? LEAST_PX) });
    Object.assign(this.numbers, { things: shown.size, placed, forms: forms.size });
  }

  private formOf({ form, errors, near }: Wanted, slot: number): number {
    const sender = this.sender!, program = sender.program(form.kind.id, this.sourceOf(form.kind.id) ?? broken(`Give the kind '${form.kind.id}' a folder in the registry`));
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
