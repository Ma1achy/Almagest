import { add, cross, dot, len, mix, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import { smoothstep01 as smooth } from '../../../../core/math/smooth';
import type { BaseFlesh, FleshEye, FleshStation, FleshStrand } from '../growth/bases/design';
import { linesOf, type Line, type TextBone } from './bones';

export type JointOf = (bone: number, side: 1 | -1) => { readonly joint: string; readonly fromM: readonly [number, number, number] };
interface Tie { readonly bone: number; readonly share: number; readonly at: Vector3; readonly front: Vector3; readonly out: Vector3; readonly along: Vector3 }
interface Section { readonly tie: Tie; readonly up: number; readonly down: number; readonly wide: number; readonly square: number }
interface Cut extends Section { readonly to: Tie; readonly toShare: number; readonly at: Vector3; readonly dir: Vector3; readonly upward: Vector3 }

const RAD = Math.PI / 180, PER_TIE = 4, LONG_LINE = 8, PER_LONG = 4, MANE_M = 0.012, LEAD = 0.3, RIM_LEAD = 0.1, TURNS = 60, LEAST_SQUARE = 0.87;
// source: ESTIMATE, a hide spans what lies within a cell and a fifth of each other, eight millimetres on a horse, and the skin of a face lies softer over its muscles than the flayed one; two surfaces that blend over k meet across a third of k
const CLOSED_CELLS = 1.2, HORN_ROOM = 0.3, HOOF_MEAN = 1, RING_CUTS = 4, RING_HIGH = 0.07, RINGED = 0.7, HEEL = 0.25, FACE_SOFT = 2.5;
const mirrored = ([x, y, z]: readonly [number, number, number], side: 1 | -1): Vector3 => [x, side * y, z];
// source: Fritsch and Carlson 1980, SIAM J. Numer. Anal. 17:238: a curve through the cuts whose slope never overshoots them, so that no cut stands out as a ring
function eased(before: number, a: number, b: number, after: number, t: number): number {
  const rise = b - a, slope = (left: number, right: number) => left * right <= 0 ? 0 : Math.sign(left) * Math.min(Math.abs(left + right) / 2, 3 * Math.min(Math.abs(left), Math.abs(right)));
  const m0 = slope(a - before, rise), m1 = slope(rise, after - b), t2 = t * t, t3 = t2 * t;
  return a + (3 * t2 - 2 * t3) * rise + (t3 - 2 * t2 + t) * m0 + (t3 - t2) * m1;
}
const between = (list: readonly number[], share: number) => {
  const x = share * (list.length - 1), i = Math.min(Math.floor(x), Math.max(0, list.length - 2)), a = list[i]!;
  return a + ((list[i + 1] ?? a) - a) * (x - i);
};

const named = (word: string, name: string) => word.endsWith('*') ? name.startsWith(word.slice(0, -1)) : word === name;
export function joined(text: string, others: Readonly<Record<string, string>>): Line[] {
  return linesOf(text).flatMap(line => {
    if (line.kind !== 'use') return [line];
    const by = line.given.scale?.[0] ?? 1, metres = (name: string) => /^(w|t|k|r|len|wide|high)$/.test(name);
    const offsets = (words: readonly string[]) => words.map((word, i) => i % 5 === 2 || i % 5 === 3 ? String(Number(word) * by) : word);
    const skipped = (line.words.find(word => word.startsWith('skip='))?.slice(5).split(',') ?? []), skips = (name: string) => skipped.some(word => named(word, name.replace('~', '')));
    return linesOf(others[line.name] ?? '').filter(({ name }) => !skips(name)).map((other): Line => ({ ...other,
      given: Object.fromEntries(Object.entries(other.given).map(([key, list]) => [key, metres(key) ? list.map(x => x * by) : list])),
      words: other.kind === 'loft' ? other.words : offsets(other.words),
      rows: other.rows.map(row => row.map((word, i) => i >= 2 && i <= 4 ? String(Number(word) * by) : word.replace(/^([fo])=(.+)$/, (_, key: string, x: string) => `${key}=${Number(x) * by}`))) }));
  });
}

export function fleshOf(text: string, others: Readonly<Record<string, string>>, metres: number, bones: readonly TextBone[], jointOf: JointOf, long?: Readonly<Record<string, number>>): BaseFlesh {
  const lines = joined(text, others), byId = new Map(bones.map((bone, i) => [bone.id, i])), strands: FleshStrand[] = [];
  let eye: FleshEye | undefined;
  const tieAt = (name: string, share: number, front: number, out: number, side: 1 | -1): Tie | undefined => {
    const at = byId.get(name.replace('~', ''));
    if (at === undefined) return undefined;
    const bone = bones[at]!, axes = { along: mirrored(bone.along, side), front: mirrored(bone.front, side), out: bone.paired ? mirrored(bone.out, side) : scale([...bone.out], side) };
    return { bone: at, share, ...axes, at: add(add(add(mirrored(bone.fromM, side), axes.along, share * bone.lengthM), axes.front, front * metres), axes.out, out * metres) };
  };
  const line0 = (tie: Tie): Vector3 => mirrored(bones[tie.bone]!.fromM, tie.out[1] < 0 && bones[tie.bone]!.paired ? -1 : 1);
  const axisOf = (tie: Tie): Vector3 => add(line0(tie), tie.along, tie.share * bones[tie.bone]!.lengthM);
  const radial = (tie: Tie): Vector3 => { const away = sub(tie.at, axisOf(tie)); return len(away) < 1e-6 ? tie.front : unit(away); };
  const tiesOf = (words: readonly string[], side: 1 | -1): Tie[] => {
    const ties: Tie[] = [];
    for (let i = 0; i < words.length; i += 5) {
      const tie = tieAt(words[i]!, Number(words[i + 1]), Number(words[i + 2]), Number(words[i + 3]), side);
      if (tie) ties.push(tie);
    }
    return ties;
  };
  const station = (cut: Cut, side: 1 | -1): FleshStation => {
    const { tie, to, toShare, dir, up, down, wide, square } = cut, upward = unit(add(cut.upward, dir, -dot(cut.upward, dir)));
    const middle = add(cut.at, upward, (up - down) / 2), a = jointOf(tie.bone, side), b = jointOf(to.bone, side), round = (v: Vector3): Vector3 => [+v[0].toFixed(6), +v[1].toFixed(6), +v[2].toFixed(6)];
    return { joints: [a.joint, b.joint], share: toShare, fromM: [round(sub(middle, mirrored(a.fromM, side))), round(sub(middle, mirrored(b.fromM, side)))],
      side: round(cross(upward, dir)), up: round(upward), wideM: Math.max(wide, 1e-5), highM: Math.max((up + down) / 2, 1e-5), square };
  };
  // source: OURS, where a path turns through the front of its bone the front changes sides along it: the side is carried on from the slice that stands clearest, so that no two slices face away from each other
  const faced = (fronts: readonly Vector3[], ways: readonly Vector3[]): Vector3[] => {
    const square = fronts.map((front, i) => add(front, ways[i]!, -dot(front, ways[i]!))), clearest = square.reduce((best, v, i) => len(v) > len(square[best]!) ? i : best, 0), out = square.map(v => unit(v));
    const carry = (i: number, from: number) => { if (dot(out[i]!, out[from]!) + dot(cross(out[i]!, ways[i]!), cross(out[from]!, ways[from]!)) < 0) out[i] = scale(out[i]!, -1); };
    for (let i = clearest + 1; i < out.length; i++) carry(i, i - 1);
    for (let i = clearest - 1; i >= 0; i--) carry(i, i + 1);
    return out;
  };
  // source: OURS, a bend is spread over as long a stretch of the path as the part hangs deep: two slices that cross within the flesh would leave a wall where one ends
  const spread = (at: readonly Vector3[], fronts: readonly Vector3[], square: readonly Vector3[], high: readonly number[], wide: readonly number[]): Vector3[] => {
    let ways = [...square];
    for (let turn = 0; turn < TURNS; turn++) {
      const ups = faced(fronts, ways), rims = at.map((m, i) => { const aside = cross(ups[i]!, ways[i]!); return [add(m, ups[i]!, high[i]!), add(m, ups[i]!, -high[i]!), add(m, aside, wide[i]!), add(m, aside, -wide[i]!)]; });
      const crossing = at.map((m, i) => { const next = at[i + 1]; if (!next) return false; const step = sub(next, m), long = len(step), way = unit(add(ways[i]!, ways[i + 1]!)); return rims[i]!.some((rim, k) => dot(sub(rims[i + 1]![k]!, rim), way) < RIM_LEAD * long); });
      if (!crossing.some(Boolean)) break;
      const near = crossing.map((_, i) => [-2, -1, 0, 1].some(k => crossing[i + k])), was = ways;
      ways = was.map((way, i) => near[i] ? unit(add(add(way, was[i - 1] ?? way, 0.5), was[i + 1] ?? way, 0.5)) : way);
    }
    return ways;
  };
  const swept = (sections: readonly Section[], upOf: (tie: Tie) => Vector3): Cut[] => {
    const cuts: Cut[] = [], per = sections.length > LONG_LINE ? PER_LONG : PER_TIE;
    for (let i = 0; i + 1 < sections.length; i++) for (let k = 0; k < per + Number(i + 2 === sections.length); k++) {
      const a = sections[i]!, b = sections[i + 1]!, t = k / per, before = sections[i - 1]?.tie.at ?? a.tie.at, after = sections[i + 2]?.tie.at ?? b.tie.at;
      const m0 = scale(sub(b.tie.at, before), 0.5), m1 = scale(sub(after, a.tie.at), 0.5), t2 = t * t, t3 = t2 * t, num = (of: (s: Section) => number) => eased(of(sections[i - 1] ?? a), of(a), of(b), of(sections[i + 2] ?? b), t);
      const at = add(add(add(scale(a.tie.at, 2 * t3 - 3 * t2 + 1), m0, t3 - 2 * t2 + t), b.tie.at, 3 * t2 - 2 * t3), m1, t3 - t2);
      cuts.push({ tie: a.tie, to: b.tie, toShare: smooth(0, 1, t), at, dir: [0, 0, 0], upward: mix(upOf(a.tie), upOf(b.tie), t), up: num(s => s.up), down: num(s => s.down), wide: num(s => s.wide), square: num(s => s.square) });
    }
    const along = (spots: readonly Vector3[], i: number) => sub(spots[Math.min(spots.length - 1, i + 1)]!, spots[Math.max(0, i - 1)]!), spots = cuts.map(({ at }) => at);
    // source: OURS, a slice stands square to the line through the middles of all slices: where a part grows deeper on one side its slices would else stand aslant to it and break into plates
    const ups = faced(cuts.map(({ upward }) => upward), cuts.map((_, i) => unit(along(spots, i)))), middles = cuts.map(({ at, up, down }, i) => add(at, ups[i]!, (up - down) / 2));
    // source: OURS, where a path bends more sharply than its part hangs deep, the middles run backwards: a slice that falls behind the one before it is left out, and the two beside it span the bend
    const held: number[] = [];
    for (let i = 0; i < cuts.length; i++) {
      const way = unit(along(spots, i)), last = i === cuts.length - 1, behind = (k: number) => dot(sub(middles[i]!, middles[k]!), way) < LEAD * Math.abs(dot(sub(spots[i]!, spots[k]!), way));
      if (last) while (held.length > 1 && behind(held.at(-1)!)) held.pop();
      if (!held.length || last || !behind(held.at(-1)!)) held.push(i);
    }
    const kept = held.map(i => middles[i]!), square = kept.map((_, k) => unit(along(kept, k))), fronts = held.map(i => ups[i]!), highs = held.map(i => (cuts[i]!.up + cuts[i]!.down) / 2), dirs = spread(kept, fronts, square, highs, held.map(i => cuts[i]!.wide)), upwards = faced(fronts, dirs);
    return held.map((i, k) => ({ ...cuts[i]!, at: kept[k]!, upward: upwards[k]!, up: highs[k]! / Math.max(LEAST_SQUARE, dot(dirs[k]!, square[k]!)), down: highs[k]! / Math.max(LEAST_SQUARE, dot(dirs[k]!, square[k]!)), dir: dirs[k]! }));
  };
  const cellM = (lines.find(({ kind }) => kind === 'body')?.given.cell?.[0] ?? 0.005) * metres;
  const slackOf = (bone: string) => {
    let [thick, gap] = [0.002, 0.004];
    for (const { kind, name, given } of lines) if (kind === 'skin' && name.split(',').some(word => named(word, bone))) [thick, gap] = [given.thick?.[0] ?? thick, given.gap?.[0] ?? gap];
    return { roomM: ((bone === 'ear' ? 0 : gap) + 2 * thick + fat) * metres, hideM: (2 * thick + fat) * metres };
  };
  const fat = lines.find(({ kind, name }) => kind === 'fat' && name === 'all')?.given.t?.[0] ?? 0;
  const put = (cuts: readonly Cut[], side: 1 | -1, hide: string, blend: number, cut = false) => {
    const sound = cuts.filter(c => len(c.dir) > 0.5 && len(add(c.upward, c.dir, -dot(c.upward, c.dir))) > 1e-6);
    if (sound.length > 1) strands.push({ hide, blendM: cut || hide === 'horn' ? blend : hide === 'face' ? FACE_SOFT * blend : Math.max(blend, 3 * CLOSED_CELLS * cellM), slackM: cut ? 0 : hide === 'horn' ? HORN_ROOM * cellM : slackOf(bones[sound[sound.length >> 1]!.tie.bone]!.name).roomM, cut, stations: sound.map(c => station(c, side)) });
  };
  const hideOf = (sections: readonly { tie: Tie }[]) => {
    const { name } = bones[sections.at(-1)!.tie.bone]!;
    return /^(head|jaw)/.test(name) ? 'face' : long?.tail && name.startsWith('tail') ? 'tail' : 'body';
  };
  const feet = lines.filter(line => line.kind === 'mark' && line.name.startsWith('foot')).flatMap(line => tiesOf(line.words, 1));
  const groundM = feet.length ? Math.min(...feet.map(({ at }) => at[2])) : Math.min(...bones.map(({ toM }) => toM[2]));

  for (const line of lines) for (const side of (line.name.endsWith('~') ? [1, -1] : [1]) as (1 | -1)[]) {
    const { kind, given, words, rows } = line, one = (key: string, usual: number) => given[key]?.[0] ?? usual, k = one('k', 0.01) * metres;
    if (kind === 'loft' || kind === 'cut') {
      const sections = rows.flatMap((row): Section[] => {
        const plain = row.filter(word => !word.includes('=')), shift = (key: string) => Number(row.find(word => word.startsWith(key + '='))?.slice(2) ?? 0);
        const tie = tieAt(plain[0]!, Number(plain[1]), shift('f'), shift('o'), side), n = Number(plain[5] ?? 2);
        return tie ? [{ tie, up: Number(plain[2]) * metres, down: (given.by ? -1 : 1) * Number(plain[3]) * metres, wide: Number(plain[4]) * metres, square: (n + Number(plain[6] ?? n)) / 2 }] : [];
      });
      if (sections.length > 1) put(swept(sections, tie => tie.front), side, hideOf(sections), k, kind === 'cut');
      const crest = long?.mane && side === 1 && kind === 'loft' ? sections.filter(({ tie }) => bones[tie.bone]!.name === 'neck') : [];
      // source: ESTIMATE, the hair of a mane grows from a strip a finger wide on the crest of the neck
      if (crest.length > 3 && crest[0]!.up > 0.5 * crest[0]!.wide && line.name.startsWith('neck')) put(swept(crest.map(({ tie, up }) => ({ tie: { ...tie, at: add(tie.at, tie.front, up) }, up: MANE_M, down: MANE_M, wide: MANE_M, square: 2 })), tie => tie.front), side, 'mane', MANE_M);
    } else if (kind === 'muscle') {
      const ties = tiesOf(words, side), w = (given.w ?? [0.02]).map(x => x * metres), thick = one('t', 0.01) * metres, [rise = 0.1, fall = 0.1] = given.tend ?? [], belly = one('belly', 0.45);
      // source: ESTIMATE, a strap that lies on other flesh is thinner than the hide over it
      if (ties.length < 2 || given.lie || thick < slackOf(bones[ties[ties.length >> 1]!.bone]!.name).hideM) continue;
      // source: src/makers/life/fauna/cast/rust/body/src/features/tube.rs, Way::Muscle at rest
      const cuts = swept(ties.map(tie => ({ tie, up: 0, down: 0, wide: 0, square: 2 })), tie => tie.out);
      put(cuts.map((cut, i) => {
        const z = i / (cuts.length - 1), y = (z < belly ? smooth(rise - 0.08, belly, z) : 1 - smooth(belly, 1 - fall + 0.1, z)) ** 0.75, half = Math.max(0.0012 * metres, thick * (0.14 * (1 - y) + y));
        return { ...cut, up: half, down: half, wide: Math.max(0.0015 * metres, between(w, z) * (0.55 + 0.45 * Math.sqrt(y))) };
      }), side, hideOf(ties.map(tie => ({ tie }))), k);
    } else if (kind === 'knob' || kind === 'ball') {
      const [tie] = tiesOf(words, side), r = (given.r ?? [0.01]).map(x => x * metres);
      if (!tie) continue;
      const long = r[0]!, high = r[1] ?? long, wide = r[2] ?? high;
      put([-0.9, -0.5, 0, 0.5, 0.9].map((x): Cut => { const round = Math.sqrt(1 - x * x); return { tie, to: tie, toShare: 0, at: add(tie.at, tie.along, x * long), dir: tie.along, upward: tie.front, up: high * round, down: high * round, wide: wide * round, square: 2 }; }), side, hideOf([{ tie }]), k);
    } else if (kind === 'swell' || kind === 'dent') {
      // source: src/makers/life/fauna/cast/rust/body/src/features/flesh.rs, a push of the skin by `amp` that fades over `r`
      const [tie] = tiesOf(words, side), [long = 0.02, high = 0.01, wide = high] = (given.r ?? []).map(x => x * metres), push = one('amp', 0.005) * metres * (kind === 'dent' ? -1 : 1);
      if (!tie) continue;
      const away = radial(tie), deep = Math.min(high, wide);
      put([-0.9, -0.5, 0, 0.5, 0.9].map((x): Cut => { const round = Math.sqrt(1 - x * x); return { tie, to: tie, toShare: 0, at: add(add(tie.at, away, push - Math.sign(push) * deep), tie.along, x * long), dir: tie.along, upward: away, up: deep * round, down: deep * round, wide: Math.max(high, wide) * round, square: 2 }; }), side, hideOf([{ tie }]), 0.8 * deep, kind === 'dent');
    } else if (kind === 'groove') {
      const ties = tiesOf(words, side), w = (given.w ?? [0.006]).map(x => x * metres), deep = one('t', 0.002) * metres;
      if (ties.length > 1) put(swept(ties.map((tie, i) => ({ tie, up: 2 * deep, down: 2 * deep, wide: between(w, i / (ties.length - 1)), square: 2 })), radial), side, hideOf(ties.map(tie => ({ tie }))), k, true);
    } else if (kind === 'horn' || kind === 'claw' || kind === 'hoof' || kind === 'plate') {
      const [tie] = tiesOf(words, side), long = one('len', 0.02) * metres;
      if (!tie) continue;
      if (kind === 'hoof') {
        // source: hoof.rs, a wall that leans forwards by `slope` and is .8 as wide at its crown as on the ground; ESTIMATE from photographs, the heel leans by a quarter of that; two claws stand side by side
        const high = one('high', 0.05) * metres, wide = one('wide', 0.05) * metres, forward = unit([tie.along[0], tie.along[1], 0]), lean = high / Math.tan(one('slope', 50) * RAD), spread = one('spread', 1);
        const middle: Vector3 = [tie.at[0], tie.at[1], groundM], aside: Vector3 = [-forward[1], forward[0], 0], split = one('cloven', 0) > 0.5;
        const back = (1 + HEEL) / 2 * lean, down = unit([back * forward[0], back * forward[1], -high * HOOF_MEAN]), steep = high * HOOF_MEAN / Math.hypot(back, high * HOOF_MEAN), half = (h: number) => Math.max(0.25 * long, 0.53 * long - (1 - HEEL) / 2 * h * lean) * steep;
        for (const claw of split ? [1, -1] : [0]) put([[1.3, 0.5], [0.94, 0.78], [-0.4, 1.06]].map(([h = 0, w = 1]): Cut => ({ tie, to: tie, toShare: 0,
          at: add(add(add(middle, forward, -h * back), [0, 0, 1], h * high * HOOF_MEAN), aside, claw * 0.5 * spread * wide), dir: down, upward: forward, up: half(h), down: half(h), wide: (split ? 0.49 : 1) * wide * w, square: split ? 2 : 2.3 })), side, 'horn', 0.002 * metres);
        // source: core/src/skin.rs, every piece of a strand ends in a cap as round as it is thick, so a flat sole is cut
        const under = 1.5 * Math.max(long, wide);
        put([-1, 1].map((x): Cut => ({ tie, to: tie, toShare: 0, at: add(add(middle, forward, x * under), [0, 0, 1], -under), dir: forward, upward: [0, 0, 1], up: under, down: under, wide: under, square: 12 })), side, 'horn', 0.004 * metres, true);
        continue;
      }
      const [pitch = kind === 'plate' ? 90 : 0, splay = 0] = given.dir ?? [], p = pitch * RAD, q = splay * RAD, bend = one('curve', kind === 'plate' ? 0 : 40) * RAD;
      const lead = (at: number) => unit(add(add(scale(tie.along, Math.cos(p + at) * Math.cos(q)), tie.front, Math.sin(p + at) * Math.cos(q)), tie.out, Math.sin(q)));
      const aside = Math.abs(dot(lead(0), tie.along)) > 0.95 ? tie.front : tie.along, thick = kind === 'plate' ? one('t', 0.02) * metres : one('r', 0.004) * metres, wide = kind === 'plate' ? one('wide', 0.15) * metres : thick;
      let at = add(tie.at, lead(0), -0.05 * long);
      const rings = one('rings', 0), steps = rings ? RING_CUTS * Math.ceil(rings / RINGED) : 8, taper = one('taper', 0.62);
      put(Array.from({ length: steps }, (_, i): Cut => {
        const v = i / (steps - 1), dir = lead(bend * v), share = kind === 'plate' ? Math.min(0.6 + v, 1) * Math.sqrt(Math.max(0.02, 1 - v ** 2.4)) : Math.max(0.03, (1 - v) ** taper) * (rings && v < RINGED ? 1 + RING_HIGH * Math.cos(2 * Math.PI * v * rings / RINGED) : 1), here = at;
        at = add(at, dir, 1.05 * long / (steps - 1));
        const flat = kind === 'plate' ? thick * (1 - 0.72 * v) : thick * share;
        return { tie, to: tie, toShare: 0, at: here, dir, upward: kind === 'plate' ? cross(dir, aside) : tie.out, up: flat, down: flat, wide: wide * share, square: 2 };
      }), side, 'horn', 0.004 * metres);
    } else if (kind === 'ear') {
      const [tie] = tiesOf(words, side), long = one('len', 0.1) * metres, wide = one('wide', 0.04) * metres;
      if (!tie) continue;
      const leaf = (v: number) => wide * (0.5 + 0.5 * smooth(0, 0.42, v)) * Math.sqrt(Math.max(0.02, 1 - (Math.max(0, v - 0.44) / 0.56) ** 2));
      put([0, 0.1, 0.2, 0.32, 0.45, 0.58, 0.7, 0.8, 0.9, 1].map((v): Cut => ({ tie, to: tie, toShare: 0, at: add(tie.at, tie.along, v * long), dir: tie.along, upward: tie.front, up: 0.45 * leaf(v), down: 0.45 * leaf(v), wide: leaf(v), square: 2 })), side, 'face', 0.008 * metres);
      // source: features/ear.rs, a rolled leaf open to the front: its hollow reaches from the root two thirds of the way to the tip
      put([0.16, 0.3, 0.45, 0.6, 0.72].map((v): Cut => ({ tie, to: tie, toShare: 0, at: add(add(tie.at, tie.along, v * long), tie.front, 0.5 * leaf(v)), dir: tie.along, upward: tie.front, up: 0.42 * leaf(v), down: 0.42 * leaf(v), wide: 0.66 * leaf(v), square: 2 })), side, 'face', 0.004 * metres, true);
    } else if (kind === 'eye' && side === 1) {
      const [name = '', share = '0', front = '0', out = '0'] = words, at = byId.get(name.replace('~', ''));
      if (at !== undefined) eye = { on: jointOf(at, 1).joint, share: Number(share), roundDeg: Math.atan2(Number(out), Number(front)) / RAD, awayM: Math.hypot(Number(front), Number(out)) * metres, radiusM: one('r', 0.01) * metres, pair: line.name.endsWith('~') };
    }
  }
  for (const line of lines) if ((line.kind === 'bone' || line.kind === 'chain') && line.given.r && !line.given.hide) for (const side of (line.name.endsWith('~') ? [1, -1] : [1]) as (1 | -1)[]) {
    const r = line.given.r.map(x => x * metres), n = line.kind === 'chain' ? line.given.n?.[0] ?? 1 : 1, first = r[0]!, last = r.at(-1)!, middle = r.length > 2 ? r[1]! : r[0]! * 0.78;
    for (let i = 0; i < n; i++) {
      const name = line.name.replace('~', '') + (n > 1 ? i + 1 : '');
      const sections = ([[0.02, first], [0.18, 0.4 * first + 0.6 * middle], [0.5, middle], [0.82, 0.4 * last + 0.6 * middle], [0.98, last]] as const).flatMap(([share, radius]): Section[] => {
        const tie = tieAt(name, share, 0, 0, side);
        return tie ? [{ tie, up: radius, down: radius, wide: radius, square: 2 }] : [];
      });
      if (sections.length > 1) put(swept(sections, tie => tie.front), side, hideOf(sections), (line.given.k?.[0] ?? 0.25 * middle / metres) * metres);
    }
  }
  return { cellM, strands, ...eye && { eye }, ...long && { long } };
}
