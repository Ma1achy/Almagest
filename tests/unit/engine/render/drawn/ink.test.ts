import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { drawnScene, type DrawnScene } from '../../../../../src/engine/render/drawn/placement/anchors';
import { drawPoints, toneError, type Ask, type Drawings, type Placed, type See } from '../../../../../src/engine/render/drawn/draw';
import { Hand, edgeOf, type HandData } from '../../../../../src/engine/render/drawn/placement/grow';
import { seats } from '../../../../../src/engine/render/drawn/placement/ground';
import { COATS, COUNTED, WORDS, oilRecords, oilShader, skyRecords } from '../../../../../src/engine/render/drawn/marks/coats';
import { LEAN, clean, type Picture } from '../../../../../src/engine/render/drawn/marks/paint';
import { keyedGpu } from './key';
import { AROUND, NEAR, keyShader } from '../../../../../src/engine/render/drawn/key/shader';
import { seated, type SeatView } from '../../../../../src/engine/render/drawn/placement/seated';
import { evenness, evenOrder, faces } from '../../../../../src/engine/render/drawn/placement/order';
import { InkPage } from '../../../../../src/engine/render/drawn/page/index';
import { MODES } from '../../../../../src/engine/render/drawn/marks/paper';
import { DRAWN, blotRows, drawnShader, drawnUniform, lineRows } from '../../../../../src/engine/render/drawn/records';
import { unit } from '../../../../../src/engine/render/drawn/placement/chance';
import { DOTS, coverOf, dotted } from '../../../../../src/engine/render/drawn/marks/tone';
import { sheet } from '../../../../../tools/studies/drawn/files';
import { defaultParams, makeGalaxyPopulation } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { defaultCamera, projectPoint3DToScreen, type CameraState } from '../../../../../src/engine/render/camera/flight/state';

const at = new URL('../../../../../public/drawn/', import.meta.url), data = JSON.parse(readFileSync(new URL('hand.json', at), 'utf8')) as HandData, hand = new Hand(data), W = 480, H = 400;
const from = at.pathname.replaceAll('%20', ' '), dots = sheet('dots', from), stars = sheet('stars', from);
const D: Drawings = { dots: { ...dots, fill: (dots.meta.extent as number[]).map((e, i) => Math.min(1, e * 4 * (dots.meta.scale[i] ?? 1) / dots.meta.w)) }, stars, hand },
  ask: Ask = { mode: MODES.ink, pen: 1, colour: false, own: .35, wobble: 1 };
const params = defaultParams({ seed: 11 }); let scene: DrawnScene;
beforeAll(() => { scene = drawnScene(makeGalaxyPopulation(params), 60000, dots.count, stars.count); });
const eye = (turn: number, dist = 14): See => {
  const c = Math.cos(turn), s = Math.sin(turn), i = .7, ci = Math.cos(i), si = Math.sin(i);
  return (x, y, z) => { const u = c * x + s * y, v = -s * x + c * y, d = dist + v * si - z * ci, k = 1000 / d;
  return d > .1 ? [W / 2 + u * k, H / 2 - (v * ci + z * si) * k, d, k] : null; };
};
function picture(see: See, gain = 1) {
  let a = new Float32Array(W * H);
  const A = scene.anchors;
  for (let i = 0; i < A.n; i++) { const p = see(A.x[i]!, A.y[i]!, A.z[i]!);
  if (p && p[0] >= 0 && p[1] >= 0 && p[0] < W && p[1] < H) a[Math.floor(p[1]) * W + Math.floor(p[0])]! += 1; }
  for (let r = 0; r < 3; r++) for (const s of [1, W]) {
    const b = new Float32Array(a.length);
    for (let i = 3 * s; i < a.length - 3 * s; i++) { let v = 0; for (let k = -3; k <= 3; k++) v += a[i + k * s]!; b[i] = v / 7; }
    a = b;
  }
  return a.map(v => Math.min(1, Math.asinh(gain * v * 3) / 3.2));
}
const dotsOnly = (): DrawnScene => ({ ...scene, strands: [], anchors: { ...scene.anchors, stands: undefined } });
const draw = (see: See, light: Float32Array, dist = 14) => { const page = new InkPage(W, H), r = drawPoints(page, see, dist, scene, light, D, ask);
return { page, ...r }; };

describe('marks hang from the scene', () => {
  it('gives the same marks for the same seed, and others for another', () => {
    const again = drawnScene(makeGalaxyPopulation(defaultParams({ seed: 11 })), 60000, dots.count, stars.count),
      other = drawnScene(makeGalaxyPopulation(defaultParams({ seed: 12 })), 4000, dots.count, stars.count);
    expect(again.anchors.x).toEqual(scene.anchors.x);
    expect(again.anchors.rank).toEqual(scene.anchors.rank);
    expect(again.face).toEqual(scene.face);
    expect(again.strands.length).toBe(scene.strands.length);
    expect(other.anchors.x[0]).not.toBe(scene.anchors.x[0]);
    const v = eye(.3), L = picture(v); expect(draw(v, L).page.ink).toEqual(draw(v, L).page.ink);
  });
  it('keeps every mark on its thing while the camera turns, and drops or adds few', () => {
    let last: Map<number, Placed> | undefined,
      ink = 0,
      change = 0;
    for (let f = 0; f < 8; f++) { const v = eye(.3 + f * Math.PI / 180), now = new Map(draw(v, picture(v)).placed.map(p => [p.index, p] as const));
      for (const p of now.values()) { const q = v(scene.anchors.x[p.index]!, scene.anchors.y[p.index]!, scene.anchors.z[p.index]!)!;
      expect(Math.hypot(q[0] - p.x, q[1] - p.y)).toBeLessThan(1e-9); }
      if (last) for (const k of new Set([...last.keys(), ...now.keys()])) {
        const a = (last.get(k)?.size ?? 0) ** 2, b = (now.get(k)?.size ?? 0) ** 2;
        ink += b;
        change += Math.abs(a - b);
        expect(last.get(k)?.form ?? now.get(k)?.form).toBe(now.get(k)?.form ?? last.get(k)?.form);
      }
      last = now; }
    expect(change / ink).toBeLessThan(.09);
  });
  it(
    'only adds marks as the light grows',
    () => {
      const v = eye(.3), few = draw(v, picture(v, .5)).placed, many = new Set(draw(v, picture(v, .5).map(x => Math.min(1, 1.3 * x))).placed.map(p => p.index));
      expect(few.length).toBeGreaterThan(300);
      expect(few.filter(p => !many.has(p.index)).length).toBe(0);
    }
  );
  it('puts down the tone the light asks for', () => {
    const own = scene, all: number[] = [];
    try {
      for (const seed of [11, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12]) {
        scene = seed === 11 ? own : drawnScene(makeGalaxyPopulation(defaultParams({ seed })), 60000, dots.count, stars.count);
        for (const share of [0, .35, 1]) {
          const v = eye(1.1), L = picture(v), page = new InkPage(W, H), r = drawPoints(page, v, 14, dotsOnly(), L, D, { ...ask, own: share });
          all.push(toneError(page, r.cover));
        }
      }
    } finally { scene = own; }
    expect(Math.max(...all)).toBeLessThan(.073); expect(all.reduce((a, b) => a + b) / all.length).toBeLessThan(.06);
  });
  it('keeps dots apart however hard the light, and leaves faint light as it was', () => {
    for (const k of [DOTS.ink, DOTS.dry]) {
      expect(dotted(.2, k)).toBe(.2);
      let last = 0;
      for (let c = 0; c <= .92; c += .01) { const d = dotted(c, k); expect(d).toBeGreaterThanOrEqual(last); expect(d).toBeLessThan(k[0] + k[1]); last = d; }
    }
    for (const turn of [.3, .3 + Math.PI / 2]) {
      const v = eye(turn), L = picture(v).map(x => Math.min(1, Math.max(0, 8 * (x - .3)))), page = new InkPage(W, H);
      drawPoints(page, v, 14, dotsOnly(), L, D, ask);
      let full = 0, inked = 0, lit = 0;
      for (let y = 0; y + 12 <= H; y += 12) for (let x = 0; x + 12 <= W; x += 12) {
        let s = 0, light = 0;
        for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) {
          const at = (y + j) * W + x + i;
          s += page.ink[4 * at + 3]! / 144;
          light = Math.max(light, L[at]!);
        }
        if (light > 0) lit++;
        if (s > .04) inked++;
        if (s > .85) full++;
      }
      // source: a square with light enough for a dot carries one; dots at the edge of the light hang over into dark squares and can only add to them
      expect(inked, `inked squares against lit ones, seen from ${turn}`).toBeGreaterThanOrEqual(lit);
      expect(full / inked, `filled squares, seen from ${turn}`).toBeLessThan(.05);
    }
    const cells = drawnShader('cells'); expect(cells).toContain(`vec2f(${DOTS.ink.join(', ')}), vec2f(${DOTS.dry.join(', ')})`); expect(coverOf(1, true)).toBe(.92);
  });
  it(
    'never puts an original near itself, up to 16 in a square',
    () => {
      const n = 1600,
        x = Float32Array.from({ length: n }, (_, i) => unit(i, 1) * 10),
        y = Float32Array.from({ length: n }, (_, i) => unit(i, 2) * 10),
        r = Float32Array.from({ length: n }, (_, i) => unit(i, 3)),
        f = faces(x, y, r, .5, 256, 4);
      let near = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (f[i] === f[j] && Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!) < 1.2) near++;
      expect(near).toBe(0);
    }
  );
  it(
    'spaces dots as evenly as the owner does (1.5 to 2.0; chance gives 1.0)',
    () => {
      const n = 9000,
        x = Float32Array.from({ length: n }, (_, i) => 2 * unit(i, 1) - 1),
        y = Float32Array.from({ length: n }, (_, i) => 2 * unit(i, 2) - 1),
        r = evenOrder(x, y, new Float32Array(n).fill(2 / Math.sqrt(n)), 3);
      for (const share of [.02, .08]) {
        const a: number[] = [], b: number[] = [];
        for (let i = 0; i < n; i++) if (r[i]! < share) { a.push(x[i]! + 1); b.push(y[i]! + 1); }
        expect(evenness(a, b, 2, 2)).toBeGreaterThan(1.45);
      }
    }
  );
  it(
    'keeps a coarse level of ground seats inside every finer one',
    () => {
      const all = (d: number) => { const s = new Map<number, number>();
      seats({ u: 0, v: 0, size: 1, id: 3 }, () => d, a => { if (a.born < d) s.set(a.u * 7 + a.v, a.born); });
      return s; },
        a = all(3),
        b = all(4.5);
      expect(a.size).toBeGreaterThan(40);
      for (const k of a.keys()) expect(b.has(k)).toBe(true);
      expect(b.size / a.size).toBeGreaterThan(6);
      expect(b.size / a.size).toBeLessThan(10);
    }
  );
});

describe('the hand', () => {
  it(
    'grows strokes that keep to their path and vary as the hand does',
    () => {
      const path: number[] = [];
      for (let i = 0; i <= 80; i++) path.push(3 * i, 20 * Math.sin(i / 24));
      const a = hand.stroke(path, 3, 5), b = hand.stroke(path, 3, 6);
      expect(a.y).not.toEqual(b.y);
      expect(hand.stroke(path, 3, 5)).toEqual(a);
      let far = 0;
      for (let i = 0; i < a.n; i++) far = Math.max(far, Math.hypot(a.x[i]! - path[2 * i]!, a.y[i]! - path[2 * i + 1]!));
      expect(far).toBeLessThan(3 * 2.2);
    }
  );
  it(
    'grows a dot that is none of the owner\'s',
    () => {
      const b = hand.dot(4, 9);
      expect(data.dots.some(d => d.waves.flat().every((v, i) => Math.abs(v - b.waves[i]!) < 1e-4))).toBe(false);
      let r = 0;
      for (let i = 0; i < 64; i++) r += edgeOf(b, i / 64 * 2 * Math.PI) ** 2 / 64;
      expect(Math.sqrt(r)).toBeGreaterThan(.85);
      expect(Math.sqrt(r)).toBeLessThan(1.2);
    }
  );
  it(
    'keeps the owner\'s drawings and made marks apart',
    () => {
      for (const f of readdirSync(at).filter(f => f.endsWith('.json') && f !== 'hand.json' && f !== 'mergers.json')) {
        const m = JSON.parse(readFileSync(new URL(f, at), 'utf8'));
        expect(m.made, f).toBe(false);
        expect(m.src.length).toBe(m.n);
      }
      expect(existsSync(new URL('grown.png', at))).toBe(false);
    }
  );
});

describe('the graphics side reads the same numbers', () => {
  it(
    'places anchors where the engine\'s camera does',
    () => {
      const cam: CameraState = { ...defaultCamera(900, 700), inclDeg: 50, azDeg: 33, paDeg: 12 }, u = drawnUniform(cam, { mode: 'ink' }, 900, 700, 10, 5, 512);
      for (const p of [[.4, -1.1, .05], [2, 1, -.2], [0, 0, 0]] as const) {
        const q = p.map((v, i) => v - u[12 + i]!),
          dot = (o: number) => u[o]! * q[0]! + u[o + 1]! * q[1]! + u[o + 2]! * q[2]!,
          depth = u[11]! - dot(8),
          s = u[15]! / depth,
          want = projectPoint3DToScreen(cam, p[0], p[1], p[2])!;
        expect(Math.abs(u[3]! + dot(0) * s - want[0])).toBeLessThan(.02);
        expect(Math.abs(u[7]! + dot(4) * s - want[1])).toBeLessThan(.02);
      }
    }
  );
  it(
    'packs rows the shader can walk',
    () => {
      const l = lineRows(scene, hand, 160), b = blotRows(data, [.5]);
      expect(l.length % 24).toBe(0);
      expect(l.length).toBeGreaterThan(20 * 71 * 10);
      expect(b.length).toBe(16 * data.dots.length + 12);
      expect(b[15]).toBeCloseTo(.5);
      for (const f of ['cells', 'marks', 'page'] as const) expect(drawnShader(f)).toContain('struct Drawn');
      expect(DRAWN.layers).toBeLessThanOrEqual(256);
    }
  );
});

describe('oil', () => {
  it(
    'sorts strokes by coat and rank, so that a frame can stop early',
    () => {
      const a = oilRecords(scene.anchors), u = new Uint32Array(a.data.buffer);
      expect(oilRecords(scene.anchors)).toEqual(a);
      expect(a.count.reduce((x, y) => x + y)).toBe(scene.anchors.n);
      for (let k = 0; k < 4; k++) for (let i = 0,
        last = -1; i < a.count[k]!; i++) {
        const o = WORDS * (a.start[k]! + i);
        if ((u[o + 9]! & 3) !== k || a.data[o + 3]! < last) throw new Error(`stroke ${i} of coat ${k}`);
        last = a.data[o + 3]!;
      }
    }
  );
  it(
    'counts a third of the strokes and finds the whole',
    () => {
      const a = oilRecords(scene.anchors);
      for (let k = 0; k < 4; k++) {
        const n = Math.ceil(a.count[k]! * COUNTED);
        expect(a.data[WORDS * (a.start[k]! + n) + 3]!).toBeGreaterThan(COUNTED - .03);
        expect(a.data[WORDS * (a.start[k]! + n) + 3]!).toBeLessThan(COUNTED + .03);
      }
    }
  );
  it(
    'lays the sky for the view only, and keeps it while the eye turns',
    () => {
      const at = (t: number) => skyRecords([Math.cos(t), Math.sin(t), 0, 0, 0, 1, Math.sin(t), -Math.cos(t), 0], 1500, 960, 540, 1920, 1080, 1.93),
        a = at(0),
        b = at(.004),
        ids = (r: typeof a) => {
          const u = new Uint32Array(r.data.buffer), m = new Map<number, number>();
          for (let i = 0; i < r.data.length; i += WORDS) m.set(u[i + 8]!, -r.data[i + 3]!);
          return m;
        },
        A = ids(a),
        B = ids(b);
      expect(A.size).toBeGreaterThan(1200);
      expect(A.size).toBeLessThan(9000);
      let same = 0;
      for (const [id, g] of A) if (Math.abs((B.get(id) ?? 0) - g) < .05) same++;
      expect(same / A.size).toBeGreaterThan(.95);
    }
  );
  it(
    'leans colours without moving their mean or lightness',
    () => {
      for (const c of [[.5, .5, .5], [.9, .7, .2], [.05, .1, .3], [1, 1, 1]]) {
        const four = [0, 1, 2, 3].map(l => clean(c, l, .09));
        for (let k = 0; k < 3; k++) expect(four.reduce((s, v) => s + v[k]!, 0) / 4).toBeCloseTo(c[k]!, 6);
      }
      for (const l of LEAN) expect(.3 * l[0]! + .59 * l[1]! + .11 * l[2]!).toBeCloseTo(0, 6);
    }
  );
  it(
    'gives the card the numbers of the study',
    () => {
      const code = oilShader(), row = (k: string) => new RegExp(`${k} = vec4f\\(([^)]*)\\)`).exec(code)![1]!.split(',').map(Number);
      expect(row('LONG')).toEqual(COATS.map(c => c.long));
      expect(row('WIDE')).toEqual(COATS.map(c => c.wide));
      expect(row('TIMES')).toEqual(COATS.map(c => c.times));
    }
  );
  it('seats strokes on a ball by their size on the screen, and keeps them there', () => {
    const view = (dist: number, turn = 0): SeatView => {
      const e = [dist * Math.sin(turn), -dist * Math.cos(turn), 0] as const, f = [-Math.sin(turn), Math.cos(turn), 0], r = [Math.cos(turn), Math.sin(turn), 0];
      return {
        w: 800,
        h: 600,
        focal: 900,
        eye: e,
        see: p => {
          const d = [p[0] - e[0], p[1] - e[1], p[2] - e[2]] as const, z = d[0] * f[0]! + d[1] * f[1]!, s = 900 / Math.max(1e-6, z);
          return [400 + s * (d[0] * r[0]! + d[1] * r[1]!), 300 - s * d[2], z, Math.hypot(...d)];
        } };
    };
    const face = (k: number, u: number, v: number) => {
      const q = [[1, u, v], [-1, v, u], [v, 1, u], [u, -1, v], [u, v, 1], [v, u, -1]][k]!, l = Math.hypot(...q);
      return [q[0]! / l, q[1]! / l, q[2]! / l] as const;
    },
      ball = {
        roots: [0, 1, 2, 3, 4, 5].map(k => ({ u: 4 * k - 1, v: -1, size: 2, id: k })),
        place: (u: number, v: number) => { const k = Math.floor((u + 1) / 4); return face(k, u - 4 * k, v); },
        normal: (p: readonly [number, number, number]) => p,
        scale: .72 };
    const seats = (v: SeatView) => { const m = new Map<number, { at: readonly number[]; grown: number }>(); seated(v, ball, 1, 1 / 170, s => m.set(s.id, s)); return m; },
      far = seats(view(6)),
      near = seats(view(3)),
      next = seats(view(6, Math.PI / 720));
    expect(far.size).toBeGreaterThan(150); expect(near.size / far.size).toBeGreaterThan(2.5); expect(near.size / far.size).toBeLessThan(6);
    let change = 0,
      all = 0;
    for (const id of new Set([...far.keys(), ...next.keys()])) {
      const a = far.get(id), b = next.get(id);
      if (a && b) expect(b.at).toEqual(a.at);
      change += Math.abs((a?.grown ?? 0) - (b?.grown ?? 0));
      all += b?.grown ?? 0;
    }
    expect(change / all).toBeLessThan(.03);
  });
});

describe('the key before the first layer', () => {
  const w = 280,
    h = 280,
    light = (x: number, y: number) => { const r = Math.hypot(x - 140, y - 140); return r > 110 ? 0 : .5 * (1 + .1 * Math.exp(-(((r - 60) / 4) ** 2))); },
    plain: Picture = { w, h, rgb: Float32Array.from({ length: 3 * w * h }, (_, k) => { const i = Math.floor(k / 3); return light(i % w, Math.floor(i / w)); }) },
    out = keyedGpu(plain),
    at = (x: number) => out.rgb[3 * (140 * w + x)]!;
  it(
    'turns black into indigo and sets an arm off against its surroundings',
    () => { expect([0, 1, 2].map(c => out.rgb[c])).toEqual([.02, .032, .1].map(Math.fround)); expect(at(200) / at(182)).toBeGreaterThan(1.2); }
  );
  it(
    'keeps a star beside the picture, not in it',
    () => {
      const rgb = plain.rgb.slice();
      for (let c = 0; c < 3; c++) rgb[3 * (12 * w + 12) + c] = 1;
      const q = keyedGpu({ w, h, rgb }), i = 12 * w + 12;
      expect(q.points[i]!).toBeGreaterThan(5);
      expect(q.rgb[3 * i + 1]!).toBeLessThan(.1);
      expect(q.points[140 * w + 200]!).toBeCloseTo(1, 5);
    }
  );
  it(
    'has the numbers of its shader',
    () => {
      const code = keyShader(), of = (k: string) => Number(new RegExp(`const ${k} = ([\\d.]+);`).exec(code)![1]);
      expect(['LIFT', 'DIM', 'SET_OFF', 'MOST', 'POINT'].map(of)).toEqual([.8, .83, 4.5, 2.6, 2.2]);
      expect([NEAR, AROUND]).toEqual([3, 14]);
    }
  );
});
