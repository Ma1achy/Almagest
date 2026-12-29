/** Grows the generator's groups and writes src/fauna/cast/groups.ts, where each stands, by the lines of `stand` and `parade` in its main.rs, and their sizes into bred.ts: node tools/fauna/run.mjs tools/fauna/groups.ts [name ...]. What is known is kept; it stops by itself after eight minutes. */
import { writeFileSync } from 'node:fs';
import { type Bred, bred, bredKey } from '../../src/fauna/cast/cast';
import { BRED, BRED_VIEWS } from '../../src/fauna/cast/bred';
import { type Group, GROUPS } from '../../src/fauna/cast/groups';
import type { Size } from '../../src/fauna/cast/sizes';

type V3 = [number, number, number];
/** What the fliers of the old sheet weighed at most: its command is lost, this is the weight that puts each where the old sheet has it. */
const FLIER_KG = Number(process.env.FLIER_KG ?? 0);
const t0 = Date.now(), sizes: Record<string, Size> = { ...BRED }, groups: Record<string, Group> = { ...GROUPS }, asked = process.argv.slice(2), r = (v: number) => Math.round(v * 1e4) / 1e4, rad = Math.PI / 180;
/** Rows of a picture 2400 wide, each so high by the size of its sheet; how far each animal is turned. */
const WIDE = 2400, YAW = 16, HIGH = (sheet: string): number => sheet.startsWith('worlds') ? 700 : sheet.startsWith('mix') ? 650 : 750, PERSON = { world: 'sel', seed: 1, group: { is: 'person' } } satisfies Bred, SECS = 8, V = 1.15;
const many = (n: number, f: (n: number) => Bred): Bred[] => Array.from({ length: n }, (_, i) => f(i));
const family = (world: string, fam: number) => many(12, n => ({ world, seed: 1, group: { is: 'family', n, fam } })), worlds = (life: string, mass?: number) => many(6, n => ({ world: 'sel', seed: 1, group: { is: 'worlds', n, life, ...mass && { mass } } }));
const SHEETS: Readonly<Record<string, readonly Bred[]>> = { 'family-lyre-0': family('lyre', 0), 'family-sel-0': family('sel', 0), 'family-vesper-1': family('vesper', 1), 'worlds-grazer': worlds('grazer'), 'worlds-flier': worlds('flier', FLIER_KG), 'mix-and-lend': many(8, n => ({ world: 'lyre', seed: 1, group: { is: 'mix', n, fam: 1, life: 'grazer', with: 'w5:0' } })) };
interface Grown { lo: V3; hi: V3; middle: number }
/** The climbers of the families, by the old sheets' tables: one that hangs below its branch is lifted. */
const CLIMBERS = ['sel 1 family 6 0', 'vesper 1 family 9 1'];
const seen = new Map<string, Grown>();
/** Its bounds when turned by `yaw`; and its size, for the engine. */
function look(a: Bred, yaw: number, rest?: true): Grown {
  const key = `${bredKey(a)} ${yaw} ${rest ?? ''}`, had = seen.get(key); if (had) return had;
  const g = bred(a, { fine: 2, ...rest && { rest } }), c = Math.cos(yaw * rad), s = Math.sin(yaw * rad), lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9], own = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }, sum = [0, 0, 0]; let nt = 0, n = 0;
  g.scene.mesh.forEach((m, q) => { nt += m.nt; for (let i = 0; i < m.nv; i++) { const p = [0, 1, 2].map(k => m.p.a[3 * i + k]!), t = [p[0]! * c - p[1]! * s, p[0]! * s + p[1]! * c, p[2]!]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, t[k]!); hi[k] = Math.max(hi[k]!, t[k]!); own.lo[k] = Math.min(own.lo[k]!, p[k]!); own.hi[k] = Math.max(own.hi[k]!, p[k]!); if (!q) { sum[k]! += m.c.a[3 * i + k]! * g.scene.mat[q]!.refl[k]!; n++; } } } });
  if (!rest) {
    const pad = 0.03 * Math.max(...own.hi.map((v, k) => v - own.lo[k]!)), on = a.film && a.go ? a.go.v * a.film : 0;
    sizes[bredKey(a)] = { lo: own.lo.map(v => r(v - pad - (on ? 0.1 : 0))) as never, hi: own.hi.map((v, k) => r(v + pad + (on ? 0.1 : 0) + (k ? 0 : on))) as never, px: 1, triangles: 4 * nt, mean: sum.map(v => r(3 * v / n)) as never, kg: Math.round(g.mass * 1e4) / 1e4 };
  }
  const o: Grown = { lo, hi, middle: g.seen?.[0][0] ?? 0 }; seen.set(key, o); return o;
}
function stand(name: string, all: readonly Bred[]): void {
  const pw = WIDE, rh = HIGH(name), yaw = YAW, per = Math.ceil(all.length / 2);
  for (const row of [0, 1]) {
    const who = [PERSON, ...all.slice(row * per, (row + 1) * per)], b = who.map(a => look(a, yaw)), wide = b.slice(1).reduce((s, q) => s + q.hi[0] - q.lo[0], 0), gap = 0.022 * wide; let x = 0, high = 0;
    const at = b.map((q, i): V3 => { const a = who[i]!, climbs = CLIMBERS.includes(bredKey(a)), p: V3 = [x - q.lo[0], 0, climbs && q.lo[2] < -1e-3 ? -q.lo[2] : 0]; x += q.hi[0] - q.lo[0] + gap; if (i) high = Math.max(high, q.hi[2] - Math.min(q.lo[2], 0)); return p; });
    let w = x + gap; const tall = Math.max(w * rh / pw, high * 1.22); w = tall * pw / rh; const mid: V3 = [0.5 * (x - gap), 0, tall * 0.44], far = w * 8;
    groups[`${name}-${row + 1}`] = { like: `sheets/${name}`, eye: [mid[0], -far * Math.cos(0.07), mid[2] + far * Math.sin(0.07)].map(r) as V3, to: mid.map(r) as V3, fovDeg: 2 / rad * Math.atan(tall / 2 / far), yawDeg: yaw, sun: [-0.45, -0.72, 0.55], who: who.map((a, i) => ({ a, at: at[i]!.map(r) as V3, label: r(((at[i]![0] + 0.5 * (b[i]!.lo[0] + b[i]!.hi[0]) - mid[0]) / w + 0.5) * pw) })) };
  }
}
/** Twelve walkers in two files over rough ground, the camera beside them (clips/walk-line-2.mp4): 1920 x 1080. */
function parade(): void {
  const all = many(12, n => ({ world: `w${n + 1}`, seed: 1, group: { is: 'walker' } })), per = 6, at: [number, number][] = []; let wide = 0;
  for (const row of [0, 1]) { let x = 0; const ids = all.map((_, i) => i).filter(i => Math.floor(i / per) === row); for (const i of ids) { const q = look(all[i]!, 0, true); at[i] = [x - q.lo[0] + q.middle, row * 3.4]; x += q.hi[0] - q.lo[0] + 0.7; } for (const i of ids) at[i]![0] -= 0.5 * (x - 0.7); wide = Math.max(wide, x); }
  const far = wide * 0.5 * 1080 / 1920 / Math.tan(11 * rad) * 0.95, el = 12 * rad, mid: V3 = [0, 1.7, 1.25], who = all.map((a, i): Bred => ({ ...a, go: { v: V, x: r(at[i]![0]), y: at[i]![1] }, film: SECS })); who.forEach(a => look(a, 0));
  groups['walk-line'] = { like: 'clips/walk-line-2', eye: [mid[0] + 0.12 * far, mid[1] - far * Math.cos(el), mid[2] + far * Math.sin(el)].map(r) as V3, to: mid, fovDeg: 22, yawDeg: 0, sun: [-0.62, -0.55, 0.30], going: [V, SECS], who: who.map(a => ({ a, at: [0, 0, 0], label: 0 })) };
}
for (const name of asked.length ? asked : [...Object.keys(SHEETS), 'walk-line']) {
  if ((`${name}-2` in groups || name in groups) && !asked.length || Date.now() - t0 > 420e3) continue;
  if (name === 'walk-line') parade(); else stand(name, SHEETS[name]!); console.log(name, Math.round((Date.now() - t0) / 1000), 's', JSON.stringify([1, 2].map(k => groups[`${name}-${k}`]?.who.map(w => [w.label, sizes[bredKey(w.a)]!.kg]))));
  writeFileSync('src/fauna/cast/groups.ts', `import type { Bred } from './cast';\nimport type { V3 } from '../plans/kit';\n/** Groups of the creature generator as its maker set them side by side: who, where, and the camera. Made by tools/fauna/groups.ts. \`label\`: where its name stood under it, pixels of 2400; \`going\`: m/s and seconds of a walk, its camera goes along. */\nexport interface Group { like: string; eye: V3; to: V3; fovDeg: number; yawDeg: number; sun: V3; going?: readonly [number, number]; who: readonly { a: Bred; at: V3; label: number }[] }\nexport const GROUPS: Readonly<Record<string, Group>> = ${JSON.stringify(groups).replaceAll('},{"a"', '},\n    {"a"').replaceAll('},"', '},\n  "')};\n`);
  writeFileSync('src/fauna/cast/bred.ts', `import type { Size } from './sizes';\n/** The animals of the creature generator's sheets, seeds 1 to 64 of three worlds, the parts of its places (spots.ts) and its groups (groups.ts): as sizes.ts. Made by tools/fauna/bred.ts and groups.ts. */\nexport const BRED: Readonly<Record<string, Size>> = ${JSON.stringify(sizes).replaceAll('},', '},\n  ')};\n/** Cameras of the places: from and to. */\nexport const BRED_VIEWS: Readonly<Record<string, readonly [readonly number[], readonly number[]]>> = ${JSON.stringify(BRED_VIEWS)};\n`);
}
