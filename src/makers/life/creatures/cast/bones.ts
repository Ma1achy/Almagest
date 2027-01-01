import { broken } from '../../../../core/result';
import type { Vec3 } from '../growth/types';

export interface TextBone { readonly id: string; readonly name: string; readonly up: number; readonly paired: boolean; readonly lengthM: number; readonly fromM: Vec3; readonly toM: Vec3; readonly minDeg: Vec3; readonly maxDeg: Vec3; readonly ranged: boolean; readonly radiusM: number; readonly acrossM: number; readonly along: Vec3; readonly front: Vec3; readonly out: Vec3 }
export interface TextBody { readonly bones: readonly TextBone[]; readonly eyes: { readonly count: number; readonly radiusM: number }; readonly saysKg: number | undefined; readonly clawed: ReadonlySet<string>; readonly hoofed: ReadonlySet<string> }

export interface Line { readonly kind: string; readonly name: string; readonly words: readonly string[]; readonly given: Readonly<Record<string, readonly number[]>>; readonly rows: string[][] }
interface Frame { readonly at: Vec3; readonly along: Vec3; readonly front: Vec3; readonly out: Vec3 }

export function linesOf(text: string): Line[] {
  const lines: Line[] = [];
  for (const raw of text.split('\n')) {
    const said = raw.split('#')[0]!, words = said.trim().split(/\s+/);
    if (!words[0]) continue;
    if (/^\s/.test(said)) { lines.at(-1)?.rows.push(words); continue; }
    const plain = words.filter(w => !w.includes('=') || w.startsWith('skip=')), given = words.filter(w => w.includes('=')).map(w => { const [key = '', list = ''] = w.split('='); return [key, list.split(',').map(Number)] as const; });
    lines.push({ kind: plain[0] ?? '', name: plain[1] ?? '', words: plain.slice(2), given: Object.fromEntries(given), rows: [] });
  }
  return lines;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const long = Math.hypot(...a); return [a[0] / long, a[1] / long, a[2] / long]; };
const three = (v: readonly number[] | undefined, usual: Vec3): Vec3 => [v?.[0] ?? usual[0], v?.[1] ?? usual[1], v?.[2] ?? usual[2]];
// source: ESTIMATE, places are written to a hundredth of a millimetre and lengths apart from them
const JOINED_M = 1e-3;
const RAD = Math.PI / 180, USUAL_RANGE = [-20, 20, -8, 8, -8, 8];

function along(values: readonly number[], share: number): number {
  const x = share * (values.length - 1), low = Math.min(Math.floor(x), Math.max(0, values.length - 2));
  return values[low]! + ((values[low + 1] ?? values[low]!) - values[low]!) * (x - low);
}
const inBone = (f: Frame, [a, b, c]: Vec3): Vec3 => plus(plus(plus(f.at, f.along, a), f.front, b), f.out, c);

// source: src/makers/life/fauna/cast/rust/body/src/bones.rs, Bones::read: the left side of the resting stance
function frameOf(dir: Vec3, at: Vec3, front: readonly number[] | undefined, paired: boolean, up: { readonly frame: Frame; readonly middle: boolean } | undefined): Frame {
  const left: Vec3 = [-dir[2], 0, dir[0]], carried = up?.middle ? dot(up.frame.front, [-up.frame.along[2], 0, up.frame.along[0]]) > 0 : left[2] >= 0;
  const wanted = front ? three(front, [0, 0, 0]) : paired ? [1, 0, 0] as const : carried ? left : [-left[0], 0, -left[2]] as const;
  const flat = unit(plus(wanted, dir, -dot(wanted, dir))), out = cross(dir, flat), turned = out[1] < 0 || out[1] === 0 && out[2] < 0;
  return { at, along: dir, front: flat, out: turned ? [-out[0], -out[1], -out[2]] : out };
}

interface Section { readonly bone: string; readonly radius: number; readonly across: number }
const FLAT = 1.6;
function sectionsOf(lines: readonly Line[]): Map<string, Section[]> {
  const rows = lines.filter(l => l.kind === 'loft').flatMap(l => l.rows.map((r): Section => {
    const [bone = '', , up, down, side] = r, high = (Number(up) + Number(down)) / 2, wide = Number(side), broad = Math.max(high, wide), thin = Math.min(high, wide);
    return { bone: bone.replace('~', ''), radius: Math.sqrt(high * wide), across: broad > FLAT * thin ? 2 * broad : 0 };
  }));
  const byBone = new Map<string, Section[]>();
  for (const row of rows) byBone.set(row.bone, [...byBone.get(row.bone) ?? [], row]);
  return byBone;
}

export function readBones(text: string, metres: number): TextBody {
  const lines = linesOf(text), sections = sectionsOf(lines), bones: TextBone[] = [], frames: Frame[] = [], byName = new Map<string, number>();
  // source: src/makers/life/fauna/cast/rust/creatures/src/kin/body_record.rs, a root of a millimetre on the ground only carries the first bone of the trunk
  const carrier = lines.find(l => l.kind === 'bone' && l.words[0] === '-' && (l.given.len?.[0] ?? 1) <= 0.001)?.name;
  for (const l of lines.filter(x => (x.kind === 'bone' || x.kind === 'chain') && x.name !== carrier)) {
    const paired = l.name.endsWith('~'), base = l.name.replace('~', ''), n = l.kind === 'chain' ? l.given.n?.[0] ?? 1 : 1, long = (l.given.len?.[0] ?? broken(`the bone ${base} has no length`)) / n;
    const said = (l.words[0] ?? '-').replace('~', ''), parent = said === carrier ? '-' : said, range = l.given.range ?? USUAL_RANGE, r = l.given.r;
    let up = parent === '-' ? -1 : byName.get(parent) ?? broken(`the bone ${base} hangs on ${parent}, which is not there`);
    for (let i = 0; i < n; i++) {
      const share = n > 1 ? i / (n - 1) : 0, pitch = along(l.given.dir ?? [0], share) * RAD, splay = along(l.given.splay ?? [0], share) * RAD;
      const dir = unit([Math.cos(pitch) * Math.cos(splay), Math.sin(splay), Math.sin(pitch) * Math.cos(splay)]);
      const held = frames[up], from = i === 0 ? l.given.from : undefined;
      const end = held && inBone(held, [bones[up]!.lengthM / metres, 0, 0]), stated = i === 0 && l.given.place ? three(l.given.place, [0, 0, 0]) : undefined;
      const placed = stated && end && Math.hypot(...plus(stated, end, -1)) < JOINED_M / metres ? end : stated, at = placed ?? (held ? inBone(held, from ? [from[0]! * bones[up]!.lengthM / metres, from[1] ?? 0, from[2] ?? 0] : [bones[up]!.lengthM / metres, 0, 0]) : three(from, [0, 0, 1]));
      const id = n > 1 ? `${base}${i + 1}` : base, own = sections.get(id) ?? [], frame = frameOf(dir, at, l.given.front, paired, held && { frame: held, middle: bones[up]!.up >= 0 && !bones[up]!.paired });
      const to = plus(at, dir, long), radius = own.length ? own.reduce((sum, s) => sum + s.radius, 0) / own.length : r ? r.reduce((sum, x) => sum + x, 0) / r.length : 0;
      const scaled = (p: Vec3): Vec3 => [p[0] * metres, p[1] * metres, p[2] * metres];
      bones.push({
        id, name: base, up, paired, lengthM: long * metres, fromM: scaled(at), toM: scaled(to), radiusM: radius * metres, acrossM: Math.max(0, ...own.map(s => s.across)) * metres,
        along: frame.along, front: frame.front, out: frame.out, ranged: !!l.given.range, minDeg: [range[0]!, range[2] ?? -8, range[4] ?? -8], maxDeg: [range[1]!, range[3] ?? 8, range[5] ?? 8],
      });
      frames.push(frame);
      byName.set(id, up = bones.length - 1);
    }
  }
  const said = (kind: string) => lines.filter(l => l.kind === kind && l.name.startsWith('eye')), eyes = said('eye').length ? said('eye') : said('fine'), named = (kind: string) => new Set(lines.filter(l => l.kind === kind).map(l => l.words[0]?.replace('~', '') ?? ''));
  return { bones: filled(bones), eyes: { count: eyes.reduce((sum, e) => sum + (e.name.endsWith('~') ? 2 : 1), 0), radiusM: (lines.find(l => l.kind === 'eye')?.given.r?.[0] ?? 0) * metres }, saysKg: Number(/([\d.]+) kg\b(?!\/)/.exec(text)?.[1]) || undefined, clawed: named('claw'), hoofed: named('hoof') };
}

function filled(bones: readonly TextBone[]): TextBone[] {
  const done: TextBone[] = [];
  for (const b of bones) {
    if (b.radiusM > 0) { done.push(b); continue; }
    const kin = bones.filter(o => o.name === b.name && o.radiusM > 0), near = kin.sort((p, q) => Math.abs(bones.indexOf(p) - bones.indexOf(b)) - Math.abs(bones.indexOf(q) - bones.indexOf(b)))[0], parent = done[b.up];
    done.push({ ...b, acrossM: near?.acrossM ?? 0, radiusM: near?.radiusM ?? Math.min(b.lengthM * 0.14, parent ? parent.radiusM * 0.8 : Infinity) });
  }
  return done;
}
