// source: matterSun at cf096f26e on the 600 decoded rows below; the 510 rows that hold a leaf or a colour of a maker renewed for the bands of 193fc09fb and of core/physics/light/colour/crossing; 59 values of rows with leaves or makers' colours again at 6f8c32ac2.; the three rows with soils of the Moon by the law itself in double precision (../light/sun.ts), where the small stand-in of 5c20ff22a was .2 % off
import sky from '../../simulate/light/sky.json';
import { GROWN_SINCE } from '../../../core/grown-since';
import { describe, expect, it } from 'vitest';
import { LOOK, flat, samples } from './twin';
import { run } from './probe';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { radiance } from '../../../../../src/core/physics/light/planck';
import { matterOf } from './initial';
// source: matterSun and matterOver at 1fd772e27 with the seeded inputs in these tests.
import mixes from './over.json';
import { mixMatter } from './over';
import { integrateSun, sunlight } from '../light/sun';
import { matterSkin, matterSkins, thinLayers } from './skin';
import { albedo, mirrorShares, skyLight } from './gloss';
import { readMaterial } from './read';
import { packMaterial } from '../../../../../src/engine/render/matter/row';
import { SUBSTANCES } from '../../../../../src/core/physics/matter/substances/index';
import { MatterTable, PLANCK, substanceFloats } from '../../../../../src/engine/render/matter/table';
import { NONE, NO_CAUSE, materialRow, type Matter, type MaterialRow, type Substance, type Vector3 } from '../../../../../src/core/physics/matter/types';

let state = 7;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const between = (a: number, b: number) => a + (b - a) * random();
const way = (up = false): Vector3 => { const z = up ? between(.05, 1) : between(-1, 1), a = between(0, 6.283), r = Math.sqrt(1 - z * z);
return [r * Math.cos(a), r * Math.sin(a), z]; };
const VISIBLE: Bands = { channels: [[[.65, 1]], [[.55, .6], [.53, .4]], [[.45, 1]]], z: 0 };
const WARM: Bands = { channels: [[[24, 1]], [[12, 1]], [[8, 1]]], z: 0 };
const { body } = SUBSTANCES[0]!, LIST: Substance[] = [...SUBSTANCES.filter(({ id }) => !GROWN_SINCE.test(id)).slice(0, mixes.stuffs),
  { id: 'clear', um: [.4, .7], sent: [0, 0], index: 1.5, inertia: 1000, body, lossPerM: [900, 90], source: 'test', measured: false },
  { id: 'red', um: [.4, .7], sent: [.05, .6], index: 1.6, inertia: 1200, body, lossPerM: [4000, 400], scatterPerM: 9000, source: 'test', measured: false },
  { id: 'gold', um: [.45, .55, .65], sent: [0], metal: { n: [1.4, .35, .16], k: [1.9, 2.7, 3.5] }, index: 1, inertia: 25000, body, source: 'test', measured: false }];

const someRow = (): MaterialRow => {
  const n = 1 + Math.floor(random() * 4), sub = [0, 1, 2, 3].map(i => i < n ? Math.floor(random() * LIST.length) : NONE), share = sub.map(s => s === NONE ? 0 : random() + .01);
  return materialRow({ family: 0, form: Math.floor(random() * 256), flags: Math.floor(random() * 65536), seed: Math.floor(random() * 2 ** 32), sub: sub as never, share: share as never,
    film: random() < .5 ? NONE : 1, filmUm: between(0, 300), rough: between(0, 1), reliefM: between(0, .01), piece: {
      length: between(0, .5), height: random(), depth: random(), joint: between(0, .02) },
    answers: {
      heat: random(),
      water: random(),
      wind: random(),
      life: random(),
      touch: random(),
      time: random(),
      radiation: random() }, own: Array.from({ length: 10 }, () => between(-50, 50)), thickM: random() < .5 ? 0 : 10 ** between(-6, -1) });
};

describe('a material row', () => {
  it('packs and unpacks to the same bytes', () => { for (let i = 0; i < 500; i++) { const w = packMaterial(someRow());
  expect([...packMaterial(readMaterial(w))]).toEqual([...w]); } });
  it('keeps shares that add up to 1', () => { for (let i = 0; i < 500; i++) expect(readMaterial(packMaterial(someRow())).share.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12); });
  it('refuses what does not fit', () => {
    expect(() => packMaterial(materialRow({ share: [0, 0, 0, 0] }))).toThrow();
    expect(() => packMaterial(materialRow({ share: [.5, .5, 0, 0] }))).toThrow('without a substance');
    expect(() => packMaterial(materialRow({ own: Array(11).fill(1) }))).toThrow(); expect(() => packMaterial(materialRow({ sub: [70000, NONE, NONE, NONE] }))).toThrow();
  });
});

describe('substances', () => {
  it('have a source, and send back no more than comes', () => {
    for (const s of [...LIST, ...SUBSTANCES]) {
      expect(s.source.length).toBeGreaterThan(3); expect(s.sent.every(x => x >= 0 && x <= 1)).toBe(true); if (!s.metal) expect(s.sent.length).toBe(s.um.length);
      for (const b of [VISIBLE, WARM]) { const f = substanceFloats(s, b); for (let c = 0; c < 3; c++) expect(f[c]! + f[4 + c]! + f[12 + c]!).toBeCloseTo(1, 12); }
    }
  });
  it('take one row for the same material twice', () => { const t = new MatterTable(LIST), r = someRow();
  expect([t.add(r), t.add(someRow()), t.add({ ...r }), t.version]).toEqual([0, 1, 0, 2]); });
});

describe('the shader', () => {
  it('gives the twin of any plain row, thin ones too, from the same words (the families: matter-twin-*.test.ts)', () => {
    const N = 4096, table = new MatterTable(LIST), given = new Float32Array(N * 8), n: Vector3[] = [];
    const rows = Array.from({ length: N }, () => table.add(someRow()));
    rows.forEach((row, i) => { const [x, y, z] = way();
    n.push([Math.fround(x), Math.fround(y), Math.fround(z)]);
    given.set([between(-3, 3), between(-3, 3), between(-3, 3), row, ...n[i]!, 10 ** between(-4, 0)], 8 * i); });
    const out = run(table.words(VISIBLE), given, N, 20, `let g = given[2u * i]; let h = given[2u * i + 1u]; let m = mat_at(u32(g.w), g.xyz, h.xyz, h.w, Cause(0.0, 0.5, 1.0, 0.0)); ${LOOK}`);
    const reference = samples(rows.map((row, i) => {
      const g = given.subarray(8 * i, 8 * i + 8);
      return [table.materials[row]!, [g[0]!, g[1]!, g[2]!], n[i]!, g[7]!, NO_CAUSE];
    }));
    let worst = 0;
    reference.forEach((m, i) => {
      flat(m).forEach((x, k) => {
        const w = x === NONE ? -1 : x;
        worst = Math.max(worst, Math.abs(out[20 * i + k]! - w) / Math.max(1, Math.abs(w)));
      });
    });
    expect(worst).toBeLessThan(1e-5);
  });

  it('gives a lamp its share of a black body\'s light, and mixes lamps by weight; without one there is none', () => {
    const table = new MatterTable(LIST),
      row = table.add(someRow()),
      T = 2700,
      lamps = [[0, 0], [T, 4e-4], [T, 0]] as const,
      given = new Float32Array(lamps.flatMap(l => [row, ...l, .25, 0, 0, 0, 0]));
    const out = run(table.words(VISIBLE), given, 3, 8,
      `let g = given[2u * i]; var m = mat_at(u32(g.x), vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.01, Cause(0.0, 0.5, 1.0, 0.0)); var other = m; m.lamp = g.yz; let a = matter_lamp(m);
      let q = matter_over(other, m, g.w); for (var k = 0u; k < 3u; k++) { out[o + k] = a[k]; } out[o + 4u] = q.lamp.x; out[o + 5u] = q.lamp.y;`);
    lamps.forEach(([k, share], i) => {
      VISIBLE.channels.forEach((c, b) => {
        const want = share * c.reduce((a, [um, w]) => a + w * radiance(k || 300, um), 0);
        expect(Math.abs(out[8 * i + b]! - want)).toBeLessThanOrEqual(2e-3 * want);
      });
      const m = matterOf(table.materials[0]!, [0, 0, 1]),
        q = mixMatter([[m, { ...m, lamp: [k, share] }, .25]])[0]!.lamp;
      expect(q).toEqual([[0, 0], [2700, 1e-4], [0, 0]][i]);
      expect(out[8 * i + 4]).toBe(q[0]);
      expect(out[8 * i + 5]).toBeCloseTo(q[1], 9);
    });
  });
  it('returns the reference light from the sun and both sides of the sky', () => {
    state = sky.seed;
    expect(sky.sun).toHaveLength(600);
    const N = 600,
      table = new MatterTable(LIST),
      given = new Float32Array(N * 8),
      rows = Array.from({ length: N }, () => table.add(someRow())),
      n: Vector3 = [0, 0, 1],
      wet = rows.map(() => random());
    rows.forEach((row, i) => given.set([...way(), row, ...way(true), wet[i]!], 8 * i));
    const out = run(table.words(VISIBLE), given, N, 9, `let g = given[2u * i]; let h = given[2u * i + 1u]; var m = mat_at(u32(g.w), vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.01, Cause(0.0, 0.5, 1.0, 0.0));
      m.wet = h.w;
      m.shade = 0.9;
      let s = matter_skin(m);
      let a = matter_sun(s, g.xyz, 0.005, h.xyz);
      let b = matter_sky(s, vec3f(1.0, 2.0, 3.0), h.xyz) + matter_sky_behind(s, vec3f(3.0, 1.0, 2.0), h.xyz);
      for (var k = 0u; k < 3u; k++) { out[o + k] = a[k]; out[o + 3u + k] = b[k]; out[o + 6u + k] = s.warm[k]; }`);
    let worst = 0;
    const matters = samples(rows.map(row => [table.materials[row]!, [0,0,0], n, .01, NO_CAUSE])).map((m, i) => {
      const g = given.subarray(8 * i, 8 * i + 8);
      m.wet = g[7]!;
      m.shade = .9;
      return m;
    });
    const skins = matterSkins(matters, VISIBLE, LIST);
    const cosine = (i: number) => Math.max(given[8 * i + 6]!, 1e-3);
    const looks = albedo(skins.map((s, i) => [cosine(i), Math.max(.02, s.rough)]));
    skins.forEach((s, i) => {
      [...sky.sun[i]!, ...skyLight(s, looks[i]!, cosine(i), [1, 2, 3], [3, 1, 2]), ...s.warm].forEach((x, k) => { worst = Math.max(worst, Math.abs(out[9 * i + k]! - x) / (Math.abs(x) + 1e-2)); });
    });
    expect(worst).toBeLessThan(4e-4);
  });

  it('has the share a rough mirror sends back, as its integral over the half vectors gives it', () => {
    const at = [.15, .3, .5, .75, .97].flatMap(c => [.02, .05, .15, .4, .7, 1].map(a => [c, a] as const));
    albedo(at).forEach(([whole, grazing], i) => {
      const [a, b] = mirrorShares(...at[i]!);
      expect(Math.abs(whole - a), at[i]!.join()).toBeLessThan(.005);
      expect(Math.abs(grazing - b), at[i]!.join()).toBeLessThan(.005);
    });
    const steps = 256, over = Array.from({ length: steps }, (_, i) => (i + .5) / steps);
    for (const a of [.02, .15, .4, .7, 1]) {
      const looks = albedo(over.map(c => [c, a] as const));
      const mean = looks.reduce((sum, [x, y], i) => sum + 2 * over[i]! * (x + y) / steps, 0);
      expect(Math.abs(looks[0]![2] - mean), `mean ${a}`).toBeLessThan(.005);
    }
  });

  it('mixes two matters side by side, and four by weight', () => {
    state = mixes.seed;
    expect(mixes.over).toHaveLength(500);
    const N = 500, table = new MatterTable(LIST), given = new Float32Array(N * 8), rows = Array.from({ length: 2 * N }, () => table.add(someRow())), w = rows.map(() => random());
    for (let i = 0; i < N; i++) given.set([rows[2 * i]!, rows[2 * i + 1]!, w[i]!, 0, random(), random(), 0, 0], 8 * i);
    const out = run(table.words(VISIBLE), given, N, 13, `let g = given[2u * i]; let h = given[2u * i + 1u]; let c = Cause(0.0, 0.5, 1.0, 0.0); let n = vec3f(0.0, 0.0, 1.0);
      var a = mat_at(u32(g.x), vec3f(0.0), n, 0.01, c); var b = mat_at(u32(g.y), vec3f(0.0), n, 0.01, c); a.shade = 0.5 + h.x; b.shade = 0.5 + h.y; let m = matter_over(a, b, g.z);
      for (var k = 0u; k < 4u; k++) {
        out[o + k] = select(f32(m.sub[k]), -1.0, m.sub[k] == NO_ROW);
        out[o + 4u + k] = m.share[k];
      }
      out[o + 8u] = m.shade;
      out[o + 9u] = m.rough;
      out[o + 10u] = m.thick_m;
      let q = mat_mixed(vec4u(u32(g.x), u32(g.y), NO_ROW, NO_ROW), vec4f(2.0 * (1.0 - g.z), 2.0 * g.z, 5.0, 0.0), vec3f(0.0), n, 0.01, c); out[o + 11u] = q.rough; out[o + 12u] = q.shade;`);
    let worst = 0;
    const pairs = Array.from({ length: N }, (_, i) => {
      const [a, b] = [rows[2 * i]!, rows[2 * i + 1]!].map(r => matterOf(readMaterial(packMaterial(table.materials[r]!)), [0, 0, 1])) as [Matter, Matter];
      a.shade = .5 + given[8 * i + 4]!;
      b.shade = .5 + given[8 * i + 5]!;
      return [a, b, w[i]!] as const;
    });
    mixMatter(pairs).forEach((m, i) => {
      expect(m.share.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 9);
      const actual = [...m.sub.map(s => s === NONE ? -1 : s), ...m.share, m.shade, m.rough, m.thickM];
      actual.forEach((v, k) => expect(v).toBeCloseTo(mixes.over[i]![k]!, 9));
      mixes.over[i]!.forEach((x, k) => { worst = Math.max(worst, Math.abs(out[13 * i + k]! - x) / Math.max(1, Math.abs(x))); });
    });
    expect(worst).toBeLessThan(1e-5);
  });

  it('has the black body from 3 K to 1e8 K, in light and in heat', () => {
    const T = Array.from({ length: 300 }, () => Math.exp(between(Math.log(3), Math.log(1e8)))), given = new Float32Array(T.length * 8), table = new MatterTable();
    T.forEach((t, i) => { given[8 * i] = Math.log(t); });
    for (const bands of [VISIBLE, WARM]) {
      const out = run(table.words(bands), given, T.length, 3, 'let a = planck(given[2u * i].x); for (var k = 0u; k < 3u; k++) { out[o + k] = a[k]; }');
      T.forEach((t, i) => bands.channels.forEach((ch, c) => {
        const real = ch.reduce((a, [um, w]) => a + w * radiance(t, um), 0);
        if (real > 1e-25) expect(Math.abs(out[3 * i + c]! / real - 1), `${t} K`).toBeLessThan(.003);
      }));
    }
    expect(PLANCK.steps * 16).toBe(4096);
  });
});

describe('a family', () => {
  it.each([['plain', 0]] as const)('is the mean over the pixel: %s', (_, family) => {
    for (let i = 0; i < 40; i++) {
      const r = { ...readMaterial(packMaterial(someRow())), family }, q: Vector3 = [between(-1, 1), between(-1, 1), 0], fp = 10 ** between(-4, -1), sum = [0, 0, 0, 0, 0], n: Vector3 = [0, 0, 1];
      const small = samples(Array.from({ length: 64 }, (_, j) =>
        [r, [q[0] + (Math.floor(j / 8) - 3.5) * fp, q[1] + (j % 8 - 3.5) * fp, 0], n, fp, NO_CAUSE]));
      for (const m of small) {
        m.sub.forEach((s, k) => { const at = r.sub.indexOf(s); if (s !== NONE) sum[at < 0 ? k : at]! += m.share[k]! / 64; });
        sum[4]! += m.shade / 64;
      }
      const wide = samples([[r, q, n, 8 * fp, NO_CAUSE]])[0]!, got = [0, 0, 0, 0, wide.shade];
      wide.sub.forEach((s, k) => { const at = r.sub.indexOf(s); if (s !== NONE) got[at < 0 ? k : at]! += wide.share[k]!; });
      got.forEach((x, k) => expect(Math.abs(x - sum[k]!)).toBeLessThan(.08));
    }
  });
});

describe('light', () => {
  it('is never more than came, from any side', () => {
    const items = Array.from({ length: 40 }, () => {
      const m = matterOf(readMaterial(packMaterial(someRow())), [0, 0, 1]), eye = way(true); m.wet = random();
      return { m, eye };
    });
    const skins = matterSkins(items.map(x => x.m), VISIBLE, LIST);
    items.forEach(({ eye }, i) => {
      const s = { ...skins[i]! }; s.rough = Math.max(s.rough, .15);
      const sum = integrateSun(s, eye, 160, false);
      for (const x of sum) expect(x).toBeLessThan(1.01);
    });
  });
  it('a thin thing: what comes back, goes through and stays is what came', () => {
    const s = (loss: number, scatter: number) => ({ sent: [.5, .5, .5] as [number, number, number], metal: 0, loss: [loss, loss, loss] as [number, number, number], scatter });
    // source: Bouguer attenuation and Stokes layer composition
    const pairs = [
      ...[100, 3000, 1e5].map(S => [s(0, S), 2e-4] as const),
      ...[10, 1000, 2e4].map(K => [s(K, 0), 2e-4] as const),
      ...Array.from({ length: 200 }, () => { const q = s(10 ** between(1, 5), 10 ** between(2, 5)), t = 10 ** between(-5, -3); return [[q, t], [q, 2 * t]] as const; }).flat(),
      [s(0, 0), 1e-6] as const,
    ];
    const results = thinLayers(pairs);
    [100, 3000, 1e5].forEach((S, i) => { const l = results[i]!;
    expect(l.back[0] + l.through[0]).toBeCloseTo(1, 2);
    expect(l.through[0]).toBeCloseTo(1 / (1 + S * 2e-4), 2); });
    [10, 1000, 2e4].forEach((K, i) => { const l = results[3 + i]!;
    expect(l.through[0]).toBeCloseTo(Math.exp(-K * 2e-4), 2);
    expect(l.back[0]).toBeLessThan(.001); });
    for (let i = 0; i < 200; i++) {
      const one = results[6 + 2 * i]!, two = results[7 + 2 * i]!, [r, h] = [one.back[0], one.through[0]];
      expect(r + h).toBeLessThanOrEqual(1);
      expect(two.through[0]).toBeCloseTo(h * h / (1 - r * r), 3);
      expect(two.back[0]).toBeCloseTo(r + h * h * r / (1 - r * r), 3);
    }
    expect(results.at(-1)!).toEqual({ back: [.5, .5, .5], through: [0, 0, 0] });
  });
  it('through a thin thing is never more than came, both sides together', () => {
    const items = Array.from({ length: 25 }, () => ({
      m: matterOf(readMaterial(packMaterial({ ...someRow(), thickM: 10 ** between(-6, -3) })), [0, 0, 1]),
      eye: way(true),
    }));
    const skins = matterSkins(items.map(x => x.m), VISIBLE, LIST);
    items.forEach(({ eye }, i) => {
      const s = { ...skins[i]! };
      s.rough = Math.max(s.rough, .15);
      const sum = integrateSun(s, eye, 100, true);
      for (const x of sum) expect(x).toBeLessThan(1.01);
    });
  });
  it('a green leaf against the sun is bright green, and the same matter thick lets none through', () => {
    const leaf = SUBSTANCES.findIndex(x => x.id === 'oak leaf'),
      row = materialRow({ sub: [leaf, NONE, NONE, NONE], thickM: 2e-4 }),
      at = (r: MaterialRow) => matterSkin(matterOf(readMaterial(packMaterial(r)), [0, 0, 1]), VISIBLE),
      thin = at(row),
      thick = at({ ...row, thickM: 0 });
    const ray = new Float64Array([0, 0, -1, .005, 0, 0, 1, 0]);
    const behind = sunlight(thin, ray);
    expect(behind[1]!).toBeGreaterThan(3 * behind[0]!);
    expect(behind[1]!).toBeGreaterThan(8 * behind[2]!);
    expect(thin.through[1]).toBeGreaterThan(.08);
    expect(thin.through[1]).toBeLessThan(.4);
    expect(thick.through).toEqual([0, 0, 0]);
    expect([...sunlight(thick, ray)]).toEqual([0, 0, 0]);
    thin.sent.forEach((x, c) => expect(x).toBeLessThanOrEqual(thick.sent[c]! + 1e-9));
  });
  it('moss on bark sends back what its share says', () => {
    const [bark, moss] = ['oak bark', 'moss'].map(id => matterOf(
      materialRow({ sub: [SUBSTANCES.findIndex(x => x.id === id), NONE, NONE, NONE] }),
      [0, 0, 1]
    )) as [Matter, Matter];
    moss.shade = .7;
    bark.shade = 1.2;
    const [mixed, under, top] = mixMatter([.3, 0, 1].map(w => [bark, moss, w]));
    const [a, b, both] = [bark, moss, mixed!].map(m => matterSkin(m, VISIBLE));
    for (let c = 0; c < 3; c++) expect(both!.sent[c]).toBeCloseTo(.7 * a!.sent[c]! + .3 * b!.sent[c]!, 9);
    expect(under).toBe(bark);
    expect(top).toBe(moss);
  });
  it('is the same both ways round', () => {
    const s = matterSkin(matterOf({ ...someRow(), thickM: 0 }, [0, 0, 1]), VISIBLE, LIST);
    const rays = Array.from({ length: 100 }, () => [way(true), way(true)] as const);
    const out = sunlight(s, Float64Array.from(rays.flatMap(([a, b]) => [...a, 0, ...b, 0, ...b, 0, ...a, 0])));
    rays.forEach(([a, b], i) => {
      for (let c = 0; c < 3; c++) expect(out[6 * i + c]! / a[2] / (out[6 * i + 3 + c]! / b[2])).toBeCloseTo(1, 9);
    });
  });
  it('darkens wet ground', () => {
    const m = matterOf(materialRow({}), [0, 0, 1]), dry = matterSkin(m, VISIBLE), wet = matterSkin({ ...m, wet: 1 }, VISIBLE);
    expect(wet.sent[0]).toBeCloseTo(.2 / (1.7689 * .8 + .2), 6); expect(wet.warm[0]).toBeGreaterThan(dry.warm[0]);
  });
});
