/** Life of the alien seas on generated worlds (src/alien-seas/wild.ts, src/kinds/sea-wild): which waters it may be in, and how it stands on a floor that is not its maker's. Growing it takes the core a minute. */
import { describe, expect, it } from 'vitest';
import { BEND, heapFor, heapsOf, netOver, patchy, windowAt } from '../../../src/alien-seas/heaps';
import { grownIn, middleOf, movedBy, nameOf, wildSea, zoneAt } from '../../../src/alien-seas/wild';
import { cellLevel } from '../../../src/engine/place';
import type { Cell } from '../../../src/engine/kind';
import { inFrame, standing } from '../../../src/engine/stand';
import { seaWild } from '../../../src/kinds/sea-wild/index';
import { direction, faceOf } from '../../../src/photometric/body/land/cube';
import type { Planet } from '../../../src/photometric/body/living/record';

type V3 = [number, number, number];
const world = (o: Partial<Planet> = {}): Planet => ({ seed: 5, gravity: 9, age: 4, water: 0.7, warmth: 293, pressure: 1.2e5, gases: { o2: 0.2 }, haze: 0.1, hazeKind: 'salt', day: 1e5, tilt: 0.3, past: { world: 9, star: 5100, light: 0.9 }, imagined: 1234, ...o });
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

describe('the seas a world may have', () => {
  it('are none without a seed of imagined life, without a sea, frozen or too warm', () => {
    expect(wildSea(world({ imagined: undefined } as never))).toBeNull(); for (const o of [{ water: 0 }, { warmth: 262 }, { warmth: 340 }, { pressure: 500 }, { giant: true }, { past: { world: 9, star: 5100, light: 0.002 } }]) expect(wildSea(world(o)), JSON.stringify(o)).toBeNull(); expect(wildSea(world())).not.toBeNull();
  });
  it('follow from star, air and depth', () => {
    const at = (o: Partial<Planet>, deep: number) => zoneAt(wildSea(world(o))!, deep)?.place, red = { past: { world: 9, star: 3100, light: 0.7 } };
    expect([1, 5, 20, 100, 900].map(d => at({}, d))).toEqual([undefined, 'shallows', 'stalks', 'rafts', 'dark']); expect(at(red, 5)).toBe('gaze'); expect([5, 100].map(d => at({ gases: { co2: 0.1 } }, d))).toEqual(['purple', undefined]);
  });
  it('are told to the maker by the world alone, the same each time', () => {
    const s = wildSea(world())!, name = nameOf(s, s.zones[0]!); expect(name).toBe(nameOf(wildSea(world())!, s.zones[0]!)); expect(name).toMatch(/^shallows@seed=1234,star=5100,flux=1224\.9,gravity=9,/); expect(nameOf(wildSea(world({ imagined: 1235 }))!, s.zones[0]!)).not.toBe(name);
  });
});
describe('windows of a growth', () => {
  const net = netOver({ x: [-20, 60], y: [-40, 40] });
  it('cover all of it, each spot in the one whose middle is nearest, but for the bays of its edge', () => { for (let i = 0; i < 400; i++) { const x = -20 + 80 * ((i * 0.618) % 1), y = -40 + 80 * i / 400, { k, inside } = windowAt(net, x, y), d = net.at.map(m => Math.hypot(m[0] - x, m[1] - y)); if (k < 0) { expect(Math.min(...d)).toBeGreaterThan(9.8 - 1.42 * BEND); continue; } expect(d[k]! - Math.min(...d)).toBeLessThan(2 * 1.42 * BEND); expect(inside).toBeGreaterThanOrEqual(0); } });
  it('let a bed of rock down into the sand at every edge, and leave its middle as it was', () => {
    // A bed of a metre over a sloping floor.
    const n = 161, p: number[] = [], f: number[] = [], high = (x: number, y: number) => -7 + 0.1 * x - 0.03 * y; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = -20 + i / 2, y = -40 + j / 2; p.push(x, y, high(x, y) + 1); if (i && j) { const a = j * n + i; f.push(a - n - 1, a - n, a, a - n - 1, a, a - 1); } }
    const one = Array.from({ length: 3 * n * n }, () => 1), up = Array.from({ length: 3 * n * n }, (_, i) => i % 3 === 2 ? 1 : 0), all = heapsOf({ meshes: [{ corners: n * n, triangles: f.length / 3, p, n: up, t: one, c: one, f, m: new Uint32Array(f.length / 3) }], materials: [], copies: [] }, net, high);
    expect(all.of.length).toBeGreaterThan(40); all.meshes.forEach((M, h) => {
      const m = net.at[all.of[h]!]!, edges = new Map<string, number>(); let top = 0; for (let q = 0; q < M.f.length; q += 3) for (let a = 0; a < 3; a++) { const [u, v] = [M.f[q + a]!, M.f[q + (a + 1) % 3]!], k = `${Math.min(u, v)},${Math.max(u, v)}`; edges.set(k, (edges.get(k) ?? 0) + 1); }
      let down = 0, slant = 0; for (let i = 0; i < M.corners; i++) { top = Math.max(top, M.p[3 * i + 2]!); down = Math.min(down, M.n[3 * i + 2]!); slant = Math.max(slant, Math.abs(Math.hypot(M.n[3 * i]!, M.n[3 * i + 1]!, M.n[3 * i + 2]!) - 1)); } expect(down).toBe(0); expect(slant).toBeLessThan(1e-4);
      // An open edge lies in the sand, but where the bed itself ends.
      let open = -1; for (const [k, c] of edges) if (c === 1) for (const i of k.split(',').map(Number)) { const x = M.p[3 * i]! + m[0], y = M.p[3 * i + 1]! + m[1]; if (x > -19.9 && x < 59.9 && y > -39.9 && y < 39.9) open = Math.max(open, M.p[3 * i + 2]!); } expect(open).toBeLessThan(0.05);
      if (m[0] > -10 && m[0] < 50 && Math.abs(m[1]) < 30) expect(top).toBeCloseTo(1, 4);
    });
  });
  it('come by their share', () => { const heaps = [0.5, 0.3, 0.2].map(share => ({ of: [], lamps: [], share })); expect([0, 0.49, 0.51, 0.79, 0.81, 0.9999].map(c => heapFor(heaps, c))).toEqual([0, 0, 1, 1, 2, 2]); });
  it('lie thick and thin without a seam', () => { let least = 1, most = 0, step = 0; for (let i = 0; i < 3000; i++) { const p = [6e6 + i * 0.7, -2e5 + i * 0.3, 40], a = patchy(3, p, 24), b = patchy(3, p.map(v => v + 0.01), 24); step = Math.max(step, Math.abs(a - b)); least = Math.min(least, a); most = Math.max(most, a); } expect(step).toBeLessThan(0.003); expect(least).toBeLessThan(0.25); expect(most).toBeGreaterThan(0.75); });
});

it('moves a copy by its middle', () => { const l = { shape: { mid: [1, 2, 3] } } as never, m = [1, 0, 0, 5, 0, 1, 0, 2, 0, 0, 1, -7], o = movedBy(l, m, 0.7, 1.2, [9, 8, 7]), p = middleOf(l, o); [9, 8, 7].forEach((v, k) => expect(p[k]).toBeCloseTo(v, 9)); expect(Math.hypot(o[0]!, o[4]!, o[8]!)).toBeCloseTo(1.2, 9); expect(o[4]! / o[0]!).toBeCloseTo(Math.tan(0.7), 9); });

describe('on a floor of the world', () => {
  const R = 6.3e6, mid: V3 = [0.8, 0.36, 0.48], level = cellLevel(R, 52), n = 2 ** level, f = faceOf(mid), cell = { frame: 'w', level, layer: 0, at: [f.face, Math.floor((f.u + 1) / 2 * n), Math.floor((f.v + 1) / 2 * n)] } as unknown as Cell;
  const middle = direction(f.face, 2 * (cell.at[1] + 0.5) / n - 1, 2 * (cell.at[2] + 0.5) / n - 1), turn = standing(middle), x = inFrame(turn, [1, 0, 0]), y = inFrame(turn, [0, 1, 0]);
  /** Aslant and wavy, `deep` m down in the middle. */
  const floor = (deep: number) => (d: readonly number[]) => -deep + 0.06 * dot(d, x) * R + 1.2 * Math.sin(dot(d, y) * R / 9);
  const items = (planet: Planet, high: (d: readonly number[]) => number, water = (_: readonly number[]) => 1) => [...seaWild.place!.items({ seed: 1, settings: {}, body: { id: 'w', radiusM: R, gravity: 9, land: { planet } }, fields: { at: (id: string, p: { dir: V3 }) => id === 'land.height' ? high(p.dir) : water(p.dir) }, chance: () => 0.3, chanceIn: () => () => 0.3 } as never, cell)];
  it('nothing alien is where there is no sea, or a lake', () => { expect(items(world(), () => 40)).toHaveLength(0); expect(items(world(), () => -5, () => 0)).toHaveLength(0); expect(items(world({ imagined: undefined } as never), () => -5)).toHaveLength(0); });
  it.each([['dark', 760], ['shallows', 7]] as const)('%s: each thing stands over it as over its maker\'s', (place, deep) => {
    const planet = world(), sea = wildSea(planet)!, zone = zoneAt(sea, deep)!; expect(zone.place).toBe(place); const high = floor(deep), all = items(planet, high); expect(all.length).toBeGreaterThan(5); expect(new Set(all.map(i => i.n)).size).toBe(all.length);
    let count = 0, heaps = 0, off = 0, wide = 0, top = -Infinity; const g = grownIn(sea, zone), stand = new Map<number, Set<number>>(); for (const h of g.heaps) for (const m of h.of) (stand.get(m.shape) ?? stand.set(m.shape, new Set()).get(m.shape)!).add(m.up);
    for (const i of all) {
      const at = sea.zones[Math.floor(i.n / 100000)]!, k = i.n % 100000, { laid, rock } = grownIn(sea, at).stood[k]!; expect(i.data.of).toEqual(laid.shape.of); if (rock !== undefined) heaps++;
      for (const c of i.pieces!) {
        const p = middleOf(laid, c.m); top = Math.max(top, p[2]); wide = Math.max(wide, Math.abs(p[0]), Math.abs(p[1])); count++;
        // By some size of 0.8 to 1.28 it is as high over the floor as one of its kind was; the plane under a window is off by less than half a metre.
        if (at === zone) { const v = [0, 1, 2].map(a => middle[a]! * R + p[0] * x[a]! + p[1] * y[a]!), l = Math.hypot(...v), h = p[2] - high(v.map(a => a / l)); let least = Infinity; for (const up of stand.get(k)!) { const [a, b] = [0.8 * up, 1.28 * up].sort((q, r) => q - r) as [number, number]; least = Math.min(least, Math.max(a - h, h - b, 0)); } off = Math.max(off, least); }
      }
    }
    expect(top).toBeLessThan(-0.49); expect(count).toBeGreaterThan(20); expect(off).toBeLessThan(0.6); expect(wide).toBeLessThan(50); expect(heaps > 0).toBe(place === 'shallows'); console.log(`SEA ${place}: ${g.heaps.length} windows, ${all.length} shapes, ${count} copies, ${heaps} mounds of rock, off by ${off.toFixed(2)} m`);
  }, 900_000);
});
