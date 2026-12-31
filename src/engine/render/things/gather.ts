import { profileMs } from '../../../core/tape/profile';
import { mat3ToQuat } from '../../../core/physics/frames/rotation';
import { broken } from '../../../core/result';
import { NONE, type MaterialRow } from '../../../core/physics/matter/types';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { bandsKey } from '../picture/bands';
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
import { copyRungs, eyeHighM, levelBall, type CopyRung, aloneM, keptOf, BESIDE, type Beside } from './copies';
import { addBytes, cornersOf, errorsOf, factsOf, inputOf, levelAt, levelsOf, shownLevels, standingFor, type FormLevels, type MeshFacts } from './levels';
import { standing } from './mist/rows';
import { ROOM_BYTES, SolidSender, type SolidItem, type SolidLevel } from './scene';

// source: OURS, the same allowance as LIMITS in session/selection.ts
const ERROR_PX = 1;
const COARSEST_PX = 16;
// source: OURS, when the room is short what stands beside the picture is told less finely first, and then all things together
const COARSEST_BESIDE = 16;
// source: OURS, the error with which a piece may stand while its right level is made
const FIRST_PX = 8;
// source: OURS, a first level that saves less than half of the time is work for nothing
const FIRST_SHARE = 0.5;
// source: OURS, the pixels by which a thing is wrong are told ever less finely towards this many, so that a huge one near the eye does not outrank the ground
const MOST_WRONG_PX = 16;
// source: the same as BESIDE_PX of session/things/wishes.ts, after all that shows
const BESIDE_PX = 0.9;
// source: OURS, the least width in thin.wgsl
const LEAST_PX = 1.5;
// source: OURS, three triangles for each pixel, and as many in a small picture as in one of 1920 by 1080, for leaves are no fewer there
const TRIANGLES_PER_PIXEL = 3, LEAST_TRIANGLES = 6.2e6;
const SPREAD = [[-0.8, 0.14], [-0.4, 0.23], [0, 0.26], [0.4, 0.23], [0.8, 0.14]] as const, ALONE = [[0, 1]] as const;
const MOST_THINGS = 4096, MOST_PLACED = 120_000;
// source: OURS, a plant of this many pixels is no longer left out for want of room
const MOST_LEAST_PX = 48;
const TAKE_BYTES = 8 << 20;
// source: OURS, those bytes in each frame of a 60 Hz screen, so that a slow frame takes as much as the quick ones it stands for
const TAKE_BYTES_PER_MS = TAKE_BYTES * 60 / 1000;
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
interface Held { readonly kept: string; readonly entry: Entry; readonly item: Entry['item']; readonly near: boolean; readonly eyeM?: number; readonly moment: Moment; readonly bands: Bands; readonly solid: SolidItem }
interface Wanted { readonly s: Seen; readonly distM: number; readonly reachM: number; readonly form: FormLevels; readonly errors: readonly number[]; readonly near: boolean; readonly inPicture: boolean; readonly soonM: number; readonly eyeM?: number; readonly rungs?: readonly CopyRung[] }

export class SolidGather {
  private sender?: SolidSender;
  private readonly facts = new Map<string, MeshFacts>();
  private readonly parts = new Map<string, MadeParts>();
  private readonly held = new Map<string, Held>();
  private kinds = new Set<AnyKind>();
  private errorPx = ERROR_PX;
  private coarserBeside = 1;
  private beyond = 0;
  private leastPx = LEAST_PX;
  private beside: Beside = BESIDE[0]!;
  missing = 0;
  waitingFor: readonly string[] = [];
  private tookMs?: number;
  private bands?: Bands;
  private readonly usual = new Map<string, { bytes: number; made: number }>();
  numbers = { things: 0, placed: 0, triangles: 0, forms: 0, errorPx: ERROR_PX, bytes: 0, dropped: 0, asked: 0, leastPx: LEAST_PX, besideM: Infinity as number };

  constructor(private readonly jobs: Jobs, private readonly sourceOf: (id: string) => string | undefined) {}

  show(sender: SolidSender, asked: GatherAsk): void {
    // source: OURS, each question to a worker brings its own copy of the same bands, and by that alone every thing was laid and sent again
    const bands = this.bands && bandsKey(this.bands) === bandsKey(asked.bands) ? this.bands : asked.bands, ask = { ...asked, bands };
    this.bands = bands;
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
    const order = new Map(things.map(s => [s, { shows: inView(s, camera, focalPx) ? 0 : 1, wide: wide(s) }] as const));
    things.sort((a, b) => { const p = order.get(a)!, q = order.get(b)!; return p.shows - q.shows || (p.wide === q.wide ? a.originM - b.originM : q.wide - p.wide) || (a.entry.key < b.entry.key ? -1 : 1); });
    this.beyond = things.splice(MOST_THINGS).filter(s => inView(s, camera, focalPx)).length;
    const wanted = things.map((s): Wanted => {
      this.refine(s.entry);
      const { kind, item } = s.entry, form = levelsOf(kind, item), errors = errorsOf(form, this.facts);
      const apart = form.near > 0 && !!kind.distributed, eyeM = apart && item.groups?.some(g => g.postM !== undefined) ? eyeHighM(s) : undefined;
      const rungs = (apart || !form.near) && (item.groups?.length ?? 0) > 1 ? copyRungs(s, camera, focalPx) : undefined;
      const [lone] = !form.near && item.groups?.length === 1 ? copyRungs(s, camera, focalPx) : [], distM = lone?.distM ?? s.distM;
      const least = apart && rungs ? rungs.reduce((m, r) => Math.min(m, r.distM), Infinity) : distM;
      let soonM = distM, soonest = least;
      for (const later of ask.ahead) { const then = seen(s.entry, later); soonM = Math.min(soonM, then ? lone ? distM - s.originM + then.originM : then.distM : Infinity); if (then) soonest = Math.min(soonest, least - s.originM + then.originM); }
      const wasNear = this.held.get(s.entry.key)?.near ?? false;
      const reachM = form.near ? form.scale * errors[form.near - 1]! * focalPx * (wasNear ? PIECES_LATE : PIECES_AHEAD) : Infinity;
      return { s, distM, reachM: lone?.reachM ?? s.entry.reachM, form, errors, near: ask.errorPx !== undefined && ask.errorPx < ERROR_PX || !(soonest > reachM), inPicture: lone ? lone.seen > 0 : inView(s, camera, focalPx), soonM, eyeM, ...rungs && { rungs } };
    });
    this.fit(wanted, ask);
    this.ask(wanted, focalPx, camera.width);
    this.thin(wanted, ask);
    this.lay(wanted, ask);
  }

  private take(kinds: ReadonlySet<AnyKind>): void {
    const nowMs = profileMs(), bytes = Math.max(TAKE_BYTES, TAKE_BYTES_PER_MS * (nowMs - (this.tookMs ?? nowMs)));
    this.tookMs = nowMs;
    for (const kind of kinds) if (kind.jobs) for (const { key, made } of this.jobs.take<Made>(kind, bytes)) {
      const facts = factsOf(made), job = kind.id + '|' + key.split('|', 2)[1], usual = this.usual.get(job) ?? { bytes: 0, made: 0 };
      this.facts.set(key, facts);
      // source: OURS, a mesh that is not made yet is taken for as large as the mean of those that this job has made
      this.usual.set(job, { bytes: usual.bytes + facts.bytes, made: usual.made + 1 });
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

  private known(form: FormLevels, level: number): number {
    const { levels } = form;
    const had = levels[level]!.needs.every(key => this.facts.has(key));
    if (had) return level;
    const stands = standingFor(form, levels[level]!.nominalM);
    if (stands >= 0) return stands;
    while (level > 0 && !levels[level]!.needs.every(key => this.facts.has(key))) level--;
    return level;
  }

  private fit(wanted: readonly Wanted[], { camera: { width, height }, focalPx, errorPx: fixed }: GatherAsk): void {
    const most = Math.max(LEAST_TRIANGLES, TRIANGLES_PER_PIXEL * width * height);
    const count = (errorPx: number) => {
      let corners = 0;
      for (const { s, distM: awayM, reachM, form, errors, near, inPicture, rungs } of wanted) {
        if (!inPicture) continue;
        if (rungs) {
          for (const { slot, distM, seen: copies } of rungs) if (copies) {
            const level = this.slotLevel(form, near, slot, levelAt(errors, errorPx * distM / (focalPx * form.scale)));
            if (level !== undefined) corners += copies * cornersOf(form.levels[this.known(form, level)]!.slots[slot]!, this.facts);
          }
          continue;
        }
        const { pieces, groups } = s.entry.item, middleM = groups?.length === 1 && !form.near ? awayM + reachM : s.originM, spread = form.near ? ALONE : SPREAD;
        for (const [along, weight] of spread) {
          const allowedM = errorPx * Math.max(form.near ? awayM : Math.abs(middleM + along * reachM), NEAR_M) / (focalPx * form.scale);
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
    let beside = 1, bytes = this.bytesAt(wanted, focalPx, errorPx, beside);
    while (fixed === undefined && bytes > ROOM_BYTES && (beside < COARSEST_BESIDE || errorPx < COARSEST_PX)) {
      if (beside < COARSEST_BESIDE) beside *= 2; else errorPx *= DETAIL_STEP;
      bytes = this.bytesAt(wanted, focalPx, errorPx, beside);
    }
    this.errorPx = errorPx;
    this.coarserBeside = beside;
    Object.assign(this.numbers, { triangles, errorPx, bytes });
  }

  private bytesAt(wanted: readonly Wanted[], focalPx: number, errorPx: number, beside: number): number {
    const counted = new Set<string>();
    let bytes = 0;
    for (const want of wanted) if (want.form.kind.jobs) for (const level of this.levelsNow(want, focalPx, want.inPicture ? errorPx : errorPx * beside))
      bytes += addBytes(want.form.levels[level]!, this.facts, counted, job => { const usual = this.usual.get(want.form.kind.id + '|' + job); return usual && usual.bytes / usual.made; });
    return bytes;
  }

  private *levelsNow({ distM: awayM, form, errors, near, rungs }: Wanted, focalPx: number, errorPx: number): Generator<number> {
    const at = (distM: number) => levelAt(errors, errorPx * Math.max(distM, NEAR_M) / (focalPx * form.scale));
    const seen = rungs?.filter(rung => rung.seen);
    if (!seen?.length) { yield at(awayM); return; }
    for (const { slot, distM } of seen) {
      const level = this.slotLevel(form, near, slot, at(distM));
      if (level !== undefined) yield level;
    }
  }

  private ask(wanted: readonly Wanted[], focalPx: number, widthPx: number): void {
    const { jobs } = this, kinds = new Set<AnyKind>(), awaited = new Map<string, string>();
    for (const { distM: awayM, reachM: wideM, form, errors, near, inPicture, soonM, rungs } of wanted) {
      const { kind, levels, scale } = form;
      if (!kind.jobs) continue;
      kinds.add(kind);
      const pxPerM = (distM: number) => focalPx / Math.max(distM, NEAR_M);
      const at = (distM: number, errorPx = inPicture ? this.errorPx : this.errorPx * this.coarserBeside) => levelAt(errors, errorPx / (pxPerM(distM) * scale));
      const least = rungs?.reduce((m, r) => r.seen ? Math.min(m, r.distM) : m, Infinity) ?? awayM, nearM = Number.isFinite(least) ? least : awayM;
      const now = at(nearM), start = levels.findIndex(level => level.needs.length);
      const want = (level: number, priority: number, shown: boolean) => {
        for (const use of levels[level]!.slots) {
          if (!use.key || !use.job) continue;
          this.sender!.use(use.key);
          if (this.sender!.hasMesh(use.key) || jobs.hopeless(use.key)) continue;
          if (shown) awaited.set(use.key, kind.id + ' ' + use.key);
          jobs.ask(kind, use.job, inputOf(kind, use.job, form.data), priority);
        }
      };
      if (start >= 0 && now >= start) {
        // source: Hoppe 1997, first what mends the most of the picture: a piece waits by the pixels that it is wrong by now
        const wrongPx = (level: number, distM = nearM, reachM = wideM) => Math.min(widthPx, 2 * reachM * pxPerM(distM), level < start ? Infinity : errors[level]! * scale * pxPerM(distM));
        const waits = (px: number) => inPicture ? Math.max(ERROR_PX, px / (1 + px / MOST_WRONG_PX)) : BESIDE_PX * Math.min(1, px / widthPx);
        const held = (level: number) => level >= start && !!levels[level]!.needs.length && this.ready(form, level);
        let stands = now;
        while (stands >= start && !held(stands)) stands--;
        if (stands < start) stands = levels.findIndex((_, level) => level > now && held(level));
        const takesMs = (level: number) => levels[level]!.slots.reduce((ms, { job }) => ms + (job ? kind.jobs![job]!.estimateMs : 0), 0);
        const hopeless = levels[now]!.needs.some(key => jobs.hopeless(key));
        const first = rungs ? start : Math.min(now, Math.max(start, at(nearM, FIRST_PX)));
        const before = stands < start && (hopeless || takesMs(first) < FIRST_SHARE * takesMs(now));
        if (before) {
          want(first, waits(wrongPx(-1)), inPicture);
          stands = first;
        } else if (stands >= start) want(stands, 0, false);
        if (rungs) {
          const asked = new Map<number, number>();
          for (const { slot, distM, seen: copies, reachM } of rungs) if (copies) {
            const level = this.slotLevel(form, near, slot, at(distM)) ?? start;
            if (level > start || !before) asked.set(level, Math.max(wrongPx(stands, distM, reachM), asked.get(level) ?? 0));
          }
          if (!asked.size && stands < start) want(start, waits(wrongPx(-1)), inPicture);
          for (const [level, px] of asked) want(level, waits(px), true);
        } else if (stands !== now) want(now, stands < now ? waits(wrongPx(stands)) : BESIDE_PX, inPicture);
      }
      if (soonM < awayM) want(at(soonM), 0.04, false);
      const farther = at(awayM + 2 * wideM);
      if (farther !== now && farther > start) want(farther, 0.04, false);
    }
    for (const kind of this.kinds) if (!kinds.has(kind) && kind.jobs) jobs.begin(kind);
    this.kinds = kinds;
    if (kinds.size) jobs.begin(...kinds);
    this.missing = awaited.size;
    this.waitingFor = [...awaited.values()];
  }

  private thin(wanted: readonly Wanted[], ask: GatherAsk): void {
    const usual = Math.min(LEAST_PX, ask.errorPx ?? LEAST_PX);
    const last = BESIDE.at(-1)!, needs = (leastPx: number, beside: Beside) => wanted.reduce((sum, want) => sum + keptOf(want.s, ask, leastPx, beside).reduce((n, { count, share }) => n + count * share, 0), 0);
    let leastPx = usual;
    while (leastPx < MOST_LEAST_PX && needs(leastPx, last) > MOST_PLACED) leastPx *= DETAIL_STEP;
    this.beside = BESIDE.find(beside => needs(leastPx, beside) <= MOST_PLACED) ?? last;
    // source: OURS, room that comes back is given back in steps, so that no eye which turns to and fro sees plants come and go
    this.leastPx = Math.max(usual, leastPx, leastPx < this.leastPx ? this.leastPx / DETAIL_STEP : 0);
  }

  private lay(wanted: readonly Wanted[], ask: GatherAsk): void {
    const shown = new Map<string, SolidItem>(), forms = new Set<string>();
    let placed = 0;
    const asked = wanted.reduce((sum, { s: { entry: { item } } }) => sum + (item.groups?.reduce((n, g) => n + g.count, 0) ?? item.pieces?.length ?? 1), 0);
    for (const want of wanted) {
      const { s: { entry }, form, near, eyeM } = want, { kind, item } = entry;
      const shares = keptOf(want.s, ask, this.leastPx, this.beside).map(({ share }) => share), kept = shares.join();
      const known = this.held.get(entry.key), moving = !!(kind.time || kind.joints || item.place.way);
      const fresh = known?.entry === entry && known.item === item && known.near === near && known.kept === kept && known.eyeM === eyeM && known.bands === ask.bands && (!moving || known.moment === ask.now.time);
      const ids = form.levels[0]!.slots.map((_, slot) => this.formOf(want, slot));
      forms.add(form.key + near);
      const solid = fresh ? known.solid : this.solidOf(want, ids, ask, shares);
      if (!fresh) this.held.set(entry.key, { entry, item, near, kept, eyeM, moment: ask.now.time, bands: ask.bands, solid });
      placed += solid.placed.length / INSTANCE_WORDS;
      if (placed > MOST_PLACED) break;
      shown.set(entry.key, solid);
    }
    for (const key of this.held.keys()) if (!shown.has(key)) this.held.delete(key);
    this.sender!.show(shown, { errorPx: this.errorPx, leastPx: this.leastPx });
    const dropped = this.beyond + wanted.filter(({ s, inPicture }) => inPicture && !shown.has(s.entry.key)).length;
    if (dropped) this.waitingFor = [...this.waitingFor, `room for ${dropped} things of the picture`];
    Object.assign(this.numbers, { things: shown.size, placed, asked, forms: forms.size, dropped, leastPx: this.leastPx, besideM: this.beside.besideM });
  }

  private formOf({ form, errors, near }: Wanted, slot: number): number {
    const sender = this.sender!, program = sender.program(form.kind.id, this.sourceOf(form.kind.id) ?? broken(`Give the kind '${form.kind.id}' a folder in the registry`));
    const grown = near && !!form.kind.distributed && this.grown(form, key => sender.hasMesh(key));
    const here = form.levels.flatMap(({ slots }, level) => level < (near ? form.levels.length : form.near || form.levels.length) && (grown ? this.slotLevel(form, near, slot, level) === level && (!slots[slot]!.key || sender.hasMesh(slots[slot]!.key!)) : this.ready(form, level)) ? [level] : []);
    const levels = shownLevels(form, errors, here).map(({ level, errorM, stands }): SolidLevel => { const { slots, needs } = form.levels[level]!, use = slots[slot]!; return { level, errorM, needs, mesh: use.key, corners: cornersOf(use, this.facts), ...stands && { stands } }; });
    if (!levels.length) levels.push({ level: 0, errorM: 1e30, needs: [], corners: 0 });
    return sender.form(`${form.key}|${slot}|${near}`, { program, slot, levels });
  }

  private readonly materialRow = (material: MaterialRow): number => this.sender!.material(recipeKey(material), () => material);

  private solidOf({ s, form, near, eyeM }: Wanted, forms: readonly number[], { now, bands }: GatherAsk, shares: readonly number[]): SolidItem {
    const { entry, own, offset } = s, { kind, item, reachM } = entry, { row, piece } = layoutsOf(kind), data = item.data as object;
    const { materialRow } = this, joints = kind.joints?.count(data) ?? 0;
    const size = item.size ?? 1, metres = now.in(item.place.frame)!.metres;
    const groups = item.groups ?? [{ count: item.pieces?.length ?? 1, at: [0, 0, 0] as const, reachM: reachM / size, mesh: 0 }];
    const active = forms.map((_, slot) => form.levels.slice(0, near ? undefined : form.near).some(level => level.slots[slot]!.key || level.slots[slot]!.corners));
    const stand: number[][] = [];
    let from = 0;
    groups.forEach(({ count, mesh = 0 }, k) => {
      const first = from, share = shares[k] ?? 1;
      stand.push(active[mesh] ? Array.from({ length: count }, (_, i) => first + i).filter(i => share >= 1 || lotOf(item.n, i) < share) : []);
      from += count;
    });
    const count = stand.reduce((sum, all) => sum + all.length, 0);
    const words = new Uint32Array(row.words + joints * JOINT_WORDS + count * piece.words), placed = new Float32Array(count * INSTANCE_WORDS), placedWords = new Uint32Array(placed.buffer);
    row.write(rowValues(kind, data, now.time, bands), words, 0, materialRow);
    const jointsAt = row.words, piecesAt = jointsAt + joints * JOINT_WORDS;
    if (joints) kind.joints!.at(data, now.time, new Float32Array(words.buffer, 4 * jointsAt, joints * JOINT_WORDS));
    const [a, b, c] = own;
    const rotation = mat3ToQuat([a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]);
    const inFrame = ([x, y, z]: readonly [number, number, number]): Vector3 => each(i => size * (x * a[i]! + y * b[i]! + z * c[i]!) / metres);
    const ballOf = (group: PieceGroup) => { const ball = levelBall(group, eyeM ?? 0); return { centre: inFrame(ball.at), radiusM: ball.reachM * size }; };
    const together = form.near > 0, thin = reachM < 2 || !!item.pieces && !together;
    let at = 0;
    for (const [k, group] of groups.entries()) {
      const slot = group.mesh ?? 0;
      for (const i of stand[k]!) {
        const own = item.pieces?.[i], wordAt = piecesAt + at * piece.words;
        const values = own && kind.piece ? kind.piece.values(own) : undefined;
        if (values && piece.fields.length) piece.write(values, words, wordAt, materialRow);
        const spot = kind.piece?.row.fixed.at === 'vec3f' && values ? values.at as readonly [number, number, number] : undefined;
        const alone = !!spot && group.count > 1;
        const centre = inFrame(alone ? spot : group.at), heightM = alone ? kind.heightM?.(item.data, own) ?? group.reachM * size : 0, radiusM = alone ? aloneM(heightM, group.reachM * size) : Math.min(group.reachM * size, reachM);
        putInstance(placed, placedWords, at, {
          cellIndex: 0, archetypeIndex: forms[slot]!, position: [...offset], scaleM: form.scale, sized: true, rotation,
          radiusM, emitterId: item.n, reflectance: [0, 0, 0], centre, thin, lot: lotOf(item.n, i),
          ...together && { whole: kind.distributed ? ballOf(group) : { centre: [0, 0, 0], radiusM: reachM } },
        });
        placedWords.set([0, wordAt, joints ? jointsAt : NONE, piecesAt], at * INSTANCE_WORDS + 20);
        at++;
      }
    }
    const bodies = standing(kind.mist?.(item.data) ?? []);
    return { key: entry.key, frame: item.place.frame, at: offset, radiusM: reachM, words, placed, ...bodies.length && { mist: { axes: own, size, bodies } } };
  }
}

// source: Weyl sequence of the golden ratio, Knuth (1998) volume 3, 6.4
const lotOf = (n: number, piece: number): number => ((Math.imul(n + 1, 0x9e3779b1) ^ Math.imul(piece + 1, 0x85ebca6b)) >>> 0) / 2 ** 32;
