// Worlds with ground made of minerals. Each is a record of bulk chemistry, size, age and seed; its rocks follow from
// crust.ts, its places from the maps here. Names are presets.
import { type V3, clamp, cross, dot, fbm, hash4, mix, noise, sat, scale, shown, smooth, unit, Rand, add } from '../planet-surfaces/core.ts';
import { exposure } from './ground/craters.ts';
import { C } from './ground/height.ts';
import { F, FIELDS, WORLDS as BASE, type World, macro as macroOf } from './ground/worlds.ts';
import { type Bulk, type Rock, differentiate, melt, norm, scaled } from './crust.ts';
import { type Mix, blend, elements, normal } from './minerals.ts';
import { LUNAR, type Soil } from './optics.ts';
import { type Component, type Geo, type Place, ripeness } from './skin.ts';

const SUN = { T: 5772, flux: 1361, radius: 0.00465 };
const airless = { sea: false, wind: 0, axis: [0, 0, 1] as V3 };
export const comp = (name: string, m: Mix, soil: Partial<Soil> = {}, areal = false): Component => ({ name, mix: normal(m), soil: { ...LUNAR, ...soil }, areal });
const put = (o: Float64Array, i: number, v: Partial<Record<keyof typeof F, number>>) => { o.fill(0, i, i + FIELDS); for (const k in v) o[i + F[k as keyof typeof F]] = v[k as keyof typeof F]!; };

/** Patches, each one lava flow or one province, with ragged fronts. a, b: random numbers of the nearest and next patch; t: 0 inside, 0.5 on the border. */
const unitOut = { a: 0, b: 0, t: 0, a2: 0, b2: 0 };
export function units(d: V3, f: number, seed: number, px: number, blur: number): typeof unitOut {
  // borders bend at every scale down to the pixel, as flow fronts do
  let x = d[0] * f, y = d[1] * f, z = d[2] * f, l = 1.1, a = 0.3; for (let o = 0; o < 7; o++, l *= 0.5, a *= 0.56) { if (shown(l / f, px) <= 0) break; const k = 1 / l; const X = x, Y = y, Z = z; x += a * noise(X * k, Y * k, Z * k, seed + o); y += a * noise(X * k + 9, Y * k, Z * k, seed + 20 + o); z += a * noise(X * k, Y * k + 9, Z * k, seed + 40 + o); }
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let m = 1e9, n = 1e9, hm = 0, hn = 0;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const h = hash4(ix + i, iy + j, iz + k, seed + 77), px2 = ix + i + 0.1 + 0.8 * (h & 1023) / 1023 - x, py = iy + j + 0.1 + 0.8 * ((h >>> 10) & 1023) / 1023 - y, pz = iz + k + 0.1 + 0.8 * ((h >>> 20) & 1023) / 1023 - z, e = Math.sqrt(px2 * px2 + py * py + pz * pz); if (e < m) { n = m; hn = hm; m = e; hm = h; } else if (e < n) { n = e; hn = h; } }
  const r = (h: number, k: number) => (hash4(h | 0, k, 1, 5) >>> 8) / 16777216; unitOut.a = r(hm, 1); unitOut.b = r(hn, 1); unitOut.a2 = r(hm, 2); unitOut.b2 = r(hn, 2); unitOut.t = 0.5 * smooth(blur * f, 0, (n - m) / 2); return unitOut;
}
const patch = (q: Place, f: number, seed: number, g: (a: number, a2: number) => number, blurKm = 8, R = 1.7e6) => { const o = units(q.u, f, seed, q.fp / R, blurKm * 1e3 / R); return mix(g(o.a, o.a2), g(o.b, o.b2), o.t); };

/** Height over the mean sphere, m. */
const surfaceHeight = (q: Place, w: World) => Math.hypot(q.p[0], q.p[1], q.p[2]) - w.R;

// ---------------------------------------------------------------- Moon-like
export const MOON_BULK: Bulk = { mass: 0.0123, metal: 0.02, carbon: 0, water: 0, silicate: { SiO2: 45.5, TiO2: 0.2, Al2O3: 3.9, FeO: 12, MgO: 35, CaO: 3.2, Na2O: 0.05, K2O: 0.004, Th: 0.1, U: 0.027 } };
/** Rock that is left when the floated crust (share x, plagioclase) has gone: what the seas are later melted from. */
const minus = (r: Rock, x: number): Rock => { const s = scaled(r), p: Rock = { SiO2: 44.2, Al2O3: 35.4, CaO: 19.0, Na2O: 0.5, FeO: 0.4 }; return { ...scaled({ ...s, SiO2: s.SiO2! - x * 44.2, Al2O3: s.Al2O3! - x * p.Al2O3!, CaO: s.CaO! - x * p.CaO!, FeO: s.FeO! - x * 0.4 }), Th: s.Th! * 0.35, U: s.U! * 0.35, K2O: s.K2O! * 0.6 }; };
const lunarHeat = (w: World, d: V3) => dot(d, w.axis) + 0.28 * fbm(d, 1.1, 1, 0.8, 0.05, w.seed + 3);
function moonGeo(b: Bulk): Geo {
  const L = differentiate(b), source = minus(b.silicate, 0.075), sea = norm(melt(source, 0.09)), kreep = norm({ ...melt({ ...b.silicate, K2O: 0.03 }, 0.025), MgO: 9, Al2O3: 15.5, CaO: 10, FeO: 11 });
  const comps = [
    comp('sea lava, low titanium', sea), comp('sea lava, high titanium', blend([sea, 0.79], [{ ilmenite: 1 }, 0.21])),
    comp('highland', L.upper), comp('pure anorthosite', blend([L.upper, 0.12], [{ anorthite: 0.96, albite: 0.04 }, 0.88])), comp('lower crust', L.lower),
    comp('KREEP rock', { ...kreep, thoria: 15 * 1.138e-6, urania: 4 * 1.134e-6 }), comp('mantle', L.mantle), comp('fire-fountain glass', blend([sea, 0.9], [{ ilmenite: 1 }, 0.1]), { d: 30, glass: 0.95, iron: 0.013 }),
  ];
  return { comps, strata: true, rays: 17,
    macro(w, d, o, i) {
      const heat = lunarHeat(w, d), s = w.seed, thick = smooth(0.6, -0.7, heat);
      const h = mix(-1500, 1500, thick) + 750 * fbm(d, 0.9, 1, 0.9, 0.04, s + 6);
      const level = mix(-5200, -600, smooth(-0.6, 0.55, heat)) + 260 * noise(d[0] * 2.1, d[1] * 2.1, d[2] * 2.1, s + 8);
      const n1 = exposure(w.age), nf = exposure(3.45 + 0.17 * noise(d[0] * 3, d[1] * 3, d[2] * 3, s + 9) - 0.55 * smooth(0.55, 1.1, heat));
      put(o, i, { h, relief: 1, T: 250, rain: nf, n1, aux: level, sand: smooth(0.3, 0.75, heat), flood: smooth(-200, 300, level - h) });
    },
    shares(w, q, s) {
      const heat = lunarHeat(w, q.u), sd = w.seed, lava = q.ch[C.a]!, low = q.ch[C.lower]!, deep = q.ch[C.deep]!, up = Math.max(0, 1 - lava - low - deep), R = w.R;
      const ti = patch(q, 6.5, sd + 200, (a, b) => sat((a ** 2.1) * 0.9 + 0.12 * (b - 0.3) + 0.16 * noise(q.u[0] * 1.6, q.u[1] * 1.6, q.u[2] * 1.6, sd + 12)), 9), hot = smooth(0.25, 0.8, heat);
      const pure = smooth(0.2, 2.4, fbm(q.u, 0.2, 1, 0.42, q.fp / R, sd + 14)) * 0.55 * (1 - hot);
      s[0] = lava * (1 - ti) * (1 - 0.2 * hot); s[1] = lava * ti * (1 - 0.2 * hot); const mixed = 0.10 * hot; s[2] = up * (1 - pure) * (1 - mixed - 0.42 * hot); s[3] = up * pure; s[4] = low * (1 - 0.65 * hot) + up * mixed; s[5] = low * 0.65 * hot + up * 0.42 * hot + lava * 0.20 * hot; s[6] = deep;
      const edge = 4 * lava * (1 - lava) * 1.2, ash = smooth(1.35, 2.0, noise(q.u[0] * 13, q.u[1] * 13, q.u[2] * 13, sd + 16) + 0.5 * noise(q.u[0] * 40, q.u[1] * 40, q.u[2] * 40, sd + 17) + 0.4 * edge) * smooth(0, 0.2, edge) * 0.75; for (let i = 0; i < 7; i++) s[i]! *= 1 - ash; s[7] = ash; void R;
      return ripeness(q, 3.2e-4);
    } };
}

// ---------------------------------------------------------------- Mercury-like
export const MERCURY_BULK: Bulk = { mass: 0.055, metal: 0.7, carbon: 0.004, water: 0, silicate: { SiO2: 53.5, TiO2: 0.12, Al2O3: 4.6, FeO: 1.9, MgO: 34.0, CaO: 3.4, Na2O: 1.35, K2O: 0.043, S: 1.5, Th: 0.068, U: 0.027 } };
function mercuryGeo(b: Bulk): Geo {
  // melts without oxygen carry sulphur up to what they can dissolve, and that rises with heat (Namur et al. 2016, PRIOR)
  const soak = (F: number, S: number) => norm({ ...melt(b.silicate, F), S }), cool = soak(0.2, 1.7), hot = soak(0.45, 3.4), iron = { iron: 0.0095, dust: 0.0012, d: 34 }, soot = blend([soak(0.3, 2.2), 0.962], [{ graphite: 1 }, 0.026], [{ troilite: 1 }, 0.012]);
  return { strata: true, rays: 20, look: [1.9, 0.07, 0.07], comps: [comp('smooth plains lava', cool, iron), comp('high-magnesium lava', hot, iron), comp('old crust', blend([soak(0.32, 2.3), 0.991], [{ graphite: 1 }, 0.009]), iron), comp('graphite-bearing rock', soot, iron), comp('mantle', norm(b.silicate), iron), comp('hollow floor', blend([hot, 0.8], [{ forsterite: 1 }, 0.2]), { iron: 0, dust: 0.0001, glass: 0, d: 24 })],
    macro(w, d, o, i) {
      const s = w.seed, r = fbm(d, 1.0, 1, 0.85, 0.05, s + 6), h = 900 * fbm(d, 0.8, 1, 0.85, 0.04, s + 7) - 300 * r, level = -1050 + 1250 * smooth(0.1, 1.2, r) + 200 * noise(d[0] * 3, d[1] * 3, d[2] * 3, s + 8);
      put(o, i, { h, relief: 1, T: 440, rain: exposure(3.72), sand: 1, n1: exposure(w.age), aux: level, flood: smooth(-200, 300, level - h) });
    },
    shares(w, q, s) {
      const sd = w.seed, u = q.u, lava = q.ch[C.a]!, low = q.ch[C.lower]!, deep = q.ch[C.deep]!, up = Math.max(0, 1 - lava - low - deep), mg = smooth(0.25, 1.15, 0.9 * noise(u[0] * 1.1, u[1] * 1.1, u[2] * 1.1, sd + 11) + 0.3 * fbm(u, 0.5, 1, 0.7, q.fp / w.R, sd + 12)), lens = smooth(0.5, 1.5, fbm(u, 0.45, 1, 0.75, q.fp / w.R, sd + 13));
      s[0] = lava * (1 - 0.35 * mg); s[1] = lava * 0.35 * mg + up * mg * 0.85; s[2] = up * (1 - 0.85 * mg) * (1 - 0.55 * lens); s[3] = low + up * (1 - 0.85 * mg) * 0.55 * lens; s[4] = deep;
      const pit = smooth(1.5, 2.0, noise(q.p[0] / 9e3, q.p[1] / 9e3, q.p[2] / 9e3, sd + 14)) * smooth(0.3, 0.7, low) * shown(9e3, q.fp); for (let i = 0; i < 5; i++) s[i]! *= 1 - pit; s[5] = pit;
      return ripeness(q, 1.6e-4, 0.72);
    } };
}

// ---------------------------------------------------------------- Mars-like
export const MARS_BULK: Bulk = { mass: 0.107, metal: 0.2, carbon: 0, water: 3e-4, silicate: { SiO2: 44.4, TiO2: 0.14, Al2O3: 3.0, FeO: 13.2, MgO: 31.5, CaO: 2.45, Na2O: 0.5, K2O: 0.058, Th: 0.088, U: 0.025 } };
export const marsMap = (w: World, d: V3) => { const o = new Float64Array(FIELDS); macroOf(BASE.mars, d, o, 0); void w; return o; };
function marsGeo(b: Bulk): Geo {
  // the later lavas came from a source richer in iron: set to the northern excess that gamma rays show
  const young = norm(melt({ ...b.silicate, FeO: b.silicate.FeO! * 1.22 }, 0.075)), old = norm(melt(b.silicate, 0.13)), oliv = blend([old, 0.72], [{ forsterite: 0.58, fayalite: 0.42 }, 0.28]);
  const salt: Mix = { kieserite: 0.45, gypsum: 0.35, halite: 0.2 }, dust = blend([old, 0.62], [{ nontronite: 1 }, 0.10], [{ rust: 1 }, 0.06], [salt, 0.115], [{ quartz: 1 }, 0.06], [{ haematite: 1 }, 0.006], [{ magnetite: 1 }, 0.028]);
  const rock = { iron: 0, dust: 0, glass: 0, d: 480 };
  const stain = (m: Mix, x: number) => blend([m, 1 - x], [{ rust: 1 }, x * 0.22], [{ magnetite: 1 }, 0.035]);
  return { look: [0.9, 0.07, 0.05], comps: [comp('dust', dust, { ...rock, d: 34 }), comp('old southern basalt', stain(old, 0.013), rock), comp('young northern basalt', stain(blend([young, 0.93], [{ quartz: 1 }, 0.07]), 0.017), rock), comp('olivine sand', blend([oliv, 0.93], [{ magnetite: 1 }, 0.065], [{ rust: 1 }, 0.005]), { ...rock, d: 480 }), comp('clay-bearing rock', stain(blend([old, 0.6], [{ nontronite: 0.6, saponite: 0.4 }, 0.36], [{ magnesite: 1 }, 0.04]), 0.012), rock), comp('sulphate beds', stain(blend([old, 0.42], [{ kieserite: 0.6, gypsum: 0.4 }, 0.5], [{ quartz: 1 }, 0.08]), 0.02), rock), comp('grey haematite plain', blend([old, 0.8], [{ haematite: 1 }, 0.06], [{ magnetite: 1 }, 0.09], [{ kieserite: 1 }, 0.05]), { ...rock, d: 200 }), comp('carbon dioxide frost', { co2Ice: 0.97, waterIce: 0.03 }, { ...rock, d: 700 }, true), comp('water ice', { waterIce: 0.96, saponite: 0.04 }, { ...rock, d: 300 }, true)],
    shares(w, q, s) {
      const u = q.u, sd = w.seed, ch = q.ch, R = w.R, M = marsMap(w, u), px = q.fp / R, ancient = smooth(exposure(3.4), exposure(3.75), M[F.n1]!), north = smooth(-1200, -3000, M[F.h]!);
      const warp: V3 = [u[0] + 0.12 * noise(u[0] * 4, u[1] * 4, u[2] * 9, sd + 1), u[1] + 0.12 * noise(u[0] * 4, u[1] * 4 + 5, u[2] * 9, sd + 2), 1.5 * u[2]]; const v = fbm(warp, 1.15, 0.72, 0.78, px, sd + 4), dusty = smooth(-0.3, 0.4, v - 0.16 + 0.55 * smooth(3500, 6500, M[F.h]!)), cover = sat(0.05 + 0.93 * dusty - 0.75 * smooth(0.45, 0.9, q.tan) + 0.05 * q.mot) * (1 - 0.6 * sat(ch[C.c]!));
      const sand = sat(ch[C.d]!) * smooth(1, 0.5, dusty), rock = 1 - cover;
      const cl = ancient * smooth(1.0, 1.8, fbm(u, 0.12, 1, 0.6, px, sd + 30) + 1.2 * smooth(0.35, 0.8, q.tan)), su = sat(M[F.aux]!) * smooth(0.1, 0.8, fbm(u, 0.06, 1, 0.6, px, sd + 31)) * smooth(0.6, 0.2, q.tan), hm = smooth(2.15, 2.4, noise(u[0] * 5, u[1] * 5, u[2] * 5, sd + 32) + 0.35 * noise(u[0] * 17, u[1] * 17, u[2] * 17, sd + 33));
      const vol = smooth(4500, 7500, M[F.h]!), base = rock * (1 - cl) * (1 - su) * (1 - hm), yng = Math.max(north, 0.85 * vol);
      s[0] = cover; s[1] = base * (1 - yng) * (1 - sand); s[2] = base * yng * (1 - sand); s[3] = base * sand; s[4] = rock * cl; s[5] = rock * (1 - cl) * su; s[6] = rock * (1 - cl) * (1 - su) * hm;
      const cap = sat(ch[C.a]! * 1.3 - 0.4 * smooth(0.12, 0.3, q.tan)); for (let i = 0; i < 7; i++) s[i]! *= 1 - cap; const dry = smooth(0.988, 0.994, Math.abs(u[2]) + 0.003 * noise(u[0] * 40, u[1] * 40, u[2] * 40, sd + 34)); s[7] = cap * dry; s[8] = cap * (1 - dry); return 0;
    },
    deep(w, q, s) { (this.shares)(w, q, s); // salts and clays keep a little water, more where the crust is old or dusty
      const damp = 0.022 + 0.018 * smooth(-0.5, 1, noise(q.u[0] * 2.4, q.u[1] * 2.4, q.u[2] * 2.4, 78)); s[8]! += damp * (1 - s[7]! - s[8]!); const lat = Math.abs(Math.asin(clamp(q.u[2], -1, 1))) * 57.3, ice = 0.5 * smooth(52, 68, lat + 5 * noise(q.u[0] * 3, q.u[1] * 3, q.u[2] * 3, 77)), t = 1 - s[7]! - s[8]!; for (let i = 0; i < 7; i++) s[i]! *= 1 - ice; s[8]! += t * ice; } };
}

// ---------------------------------------------------------------- icy moon (Europa-like): the ground of planet-surfaces, its stains named
function iceGeo(): Geo {
  const n = { iron: 0, dust: 0, glass: 0 };
  return { look: [0.5, 0.02, 0.03], comps: [comp('water frost', { waterIce: 1 }, { ...n, d: 120 }), comp('coarse ice', { waterIce: 0.985, epsomite: 0.015 }, { ...n, d: 900 }), comp('magnesium sulphate', { epsomite: 0.6, waterIce: 0.355, tholin: 0.045 }, { ...n, d: 180 }), comp('acid hydrate and sulphur', { acidHydrate: 0.60, waterIce: 0.235, redSulphur: 0.075, sulphur: 0.02, tholin: 0.07 }, { ...n, d: 150 }), comp('irradiated salt', { halite: 0.5, waterIce: 0.395, redSulphur: 0.05, tholin: 0.055 }, { ...n, d: 180 })],
    shares(w, q, s) {
      const st = sat(q.ch[C.a]!), chaos = sat(q.ch[C.b]!), trail = smooth(-0.45, 0.9, dot(q.u, w.axis) + 0.15 * noise(q.u[0] * 3, q.u[1] * 3, q.u[2] * 3, 5)); const band = sat(q.ch[C.c]!);
      s[2] = 0.05 * st + 0.75 * st * (1 - trail) * (1 - 0.6 * chaos); s[3] = trail * (0.2 + 1.0 * st); s[4] = st * chaos * (1 - trail) * 0.8 + 0.5 * st * trail * chaos; const rest = Math.max(0.03, 1 - s[2]! - s[3]! - s[4]!); s[1] = rest * sat(0.35 + 0.4 * band + 0.6 * smooth(0.2, 0.6, q.tan) + 0.1 * q.mot); s[0] = rest - s[1]!; return 0;
    } };
}

// ---------------------------------------------------------------- sulphur world (Io-like)
interface Vent { c: V3; r: number; ring: number; kind: number; id: number }
const vents = new Map<number, Vent[]>();
const ventsOf = (seed: number): Vent[] => { let v = vents.get(seed); if (!v) { v = []; const r = new Rand(seed * 31 + 5); for (let i = 0; i < 330; i++) { const size = Math.min(105e3, 15e3 * Math.exp(0.6 * r.n())), k = r.u(); v.push({ c: r.dir(), r: size, kind: k, ring: k < 0.014 ? 280e3 + 380e3 * r.u() : k < 0.22 ? 90e3 + 110e3 * r.u() : 0, id: i }); } vents.set(seed, v); } return v; };
function ioGeo(): Geo {
  const n = { iron: 0, dust: 0, glass: 0 }, lava = norm({ SiO2: 48, TiO2: 0.6, Al2O3: 8, FeO: 12, MgO: 20, CaO: 9.5, Na2O: 1, K2O: 0.1 });
  return { look: [0.8, 0.04, 0.05], comps: [
    comp('sulphur plains', { sulphur: 0.33, so2Ice: 0.52, redSulphur: 0.06, enstatite: 0.05, tholin: 0.04 }, { ...n, d: 60 }), comp('sulphur dioxide frost', { so2Ice: 0.95, sulphur: 0.05 }, { ...n, d: 120 }), comp('red short-chain sulphur', { redSulphur: 0.6, sulphur: 0.3, so2Ice: 0.1 }, { ...n, d: 36 }),
    comp('silicate lava', blend([lava, 0.88], [{ troilite: 1 }, 0.04], [{ magnetite: 1 }, 0.08]), { ...n, d: 700 }), comp('sulphur stained by iron', { sulphur: 0.62, troilite: 0.06, so2Ice: 0.07, ferrosilite: 0.25 }, { ...n, d: 60 }), comp('polar sulphur, broken by radiation', { sulphur: 0.5, redSulphur: 0.13, so2Ice: 0.17, enstatite: 0.15, tholin: 0.05 }, { ...n, d: 45 })],
    macro(w, d, o, i) {
      const s = w.seed, R = w.R, a = fbm(d, 0.5, 1, 0.6, 0.004, s + 5), b = fbm(d, 0.22, 1, 0.55, 0.004, s + 6); let h = 350 * a + 450 * smooth(0.15, 0.2, a) + 350 * smooth(0.5, 0.54, b) - 200, pit = 0;
      for (const v of ventsOf(s)) { const c = dot(d, v.c); if (c < 0.985) continue; const e = Math.acos(Math.min(1, c)) * R / v.r, r = e * (1 + 0.28 * noise(d[0] * R / v.r * 0.9 + v.id, d[1] * R / v.r * 0.9, d[2] * R / v.r * 0.9, s + 9) + 0.12 * noise(d[0] * R / v.r * 2.7, d[1] * R / v.r * 2.7, d[2] * R / v.r * 2.7, s + 10)); const f = smooth(1.03, 0.93, r); h -= 1300 * f; pit = Math.max(pit, f); }
      const mt = Math.max(0, noise(d[0] * 9, d[1] * 9, d[2] * 9, s + 12) - 1.55), peak = smooth(0, 0.5, mt); h += 9000 * peak * (0.7 + 0.3 * fbm(d, 0.03, 1, 0.7, 0.002, s + 13)); put(o, i, { h, relief: 0.15 + peak, T: 110, aux: pit, n1: 0 });
    },
    shares(w, q, s) {
      const u = q.u, sd = w.seed, R = w.R, px = q.fp / R, pole = smooth(0.6, 0.93, Math.abs(u[2]) + 0.07 * noise(u[0] * 5, u[1] * 5, u[2] * 5, sd + 20)), fr = smooth(0.15, 1.1, fbm([u[0] + 0.2 * noise(u[0] * 2, u[1] * 2, u[2] * 2, sd + 25), u[1], u[2]], 0.55, 0.9, 0.55, px, sd + 21) + 0.5 * (1 - 2.2 * Math.abs(u[2]))) * (1 - 0.8 * pole);
      let red = 0, white = 0, dark = 0, green = 0;
      for (const v of ventsOf(sd)) {
        const c = dot(u, v.c); if (c < 0.9 && !v.ring || c < 0.78) continue; const D = Math.acos(Math.min(1, c)) * R, e = D / v.r, wob = 1 + 0.28 * noise(u[0] * R / v.r * 0.9 + v.id, u[1] * R / v.r * 0.9, u[2] * R / v.r * 0.9, sd + 9) + 0.12 * noise(u[0] * R / v.r * 2.7, u[1] * R / v.r * 2.7, u[2] * R / v.r * 2.7, sd + 10), r = e * wob;
        if (v.ring) { const t = D / v.ring * (1 + 0.13 * noise(u[0] * 7, u[1] * 7, u[2] * 7 + v.id, sd + 30) + 0.05 * noise(u[0] * 30, u[1] * 30, u[2] * 30, sd + 31)); if (t < 2) { if (v.kind < 0.014) red = Math.max(red, 0.85 * Math.exp(-(((t - 0.9) / 0.24) ** 2)) + 0.22 * smooth(1, 0.3, t)); else white = Math.max(white, 0.9 * Math.exp(-(((t - 0.75) / 0.4) ** 2))); } }
        if (r < 1.15) { const f = smooth(1.05, 0.97, r), age = ((v.id * 37) % 100) / 100; dark = Math.max(dark, f * (age < 0.6 ? 0.95 : 0.35)); if (age > 0.75) green = Math.max(green, f * 0.8); }
        if (e < 6 && v.id % 3 === 0) { const lobe = fbm(u, v.r / R * 2.4, 1, 0.6, px, sd + 50 + v.id), f = smooth(0.25, 0.5, lobe + 0.9 - 0.42 * e); dark = Math.max(dark, 0.85 * f); if (f > 0.02) red = Math.max(red, 0.35 * f * (1 - f) * 4); }
      }
      const free = 1 - dark; s[3] = dark; s[4] = free * green; const f2 = free * (1 - green), rd = sat(red); s[2] = f2 * rd; const f3 = f2 - s[2]!, wh = sat(Math.max(fr * 0.85, white)); s[1] = f3 * wh; s[5] = (f3 - s[1]!) * pole; s[0] = f3 - s[1]! - s[5]!; return 0;
    } };
}

// ---------------------------------------------------------------- worlds nobody has seen: theory only
/** Carbon world: silicate mantle capped by floated graphite, diamond and carbide below (Hakim et al. 2019, ABSTRACT). */
function carbonGeo(): Geo {
  const n = { iron: 0.004, dust: 0.0004, glass: 0.2 }, sil = norm({ SiO2: 50, TiO2: 0.1, Al2O3: 6, FeO: 3, MgO: 34, CaO: 5, Na2O: 1, S: 1 });
  return { strata: true, rays: 9, look: [1.2, 0.05, 0.08], comps: [comp('frozen tar', { tar: 0.72, tholin: 0.22, graphite: 0.06 }, { ...n, glass: 0, d: 40 }), comp('graphite crust', { graphite: 0.86, tar: 0.05, carbide: 0.09 }, { ...n, d: 60 }), comp('diamond and carbide', { diamond: 0.44, carbide: 0.34, graphite: 0.0015, enstatite: 0.2185 }, { ...n, d: 170 }, true), comp('reduced mantle', blend([sil, 0.86], [{ carbide: 1 }, 0.1], [{ kamacite: 1 }, 0.04]), { ...n, d: 90 }), comp('organic frost', { tholin: 0.9, tar: 0.1 }, { ...n, d: 30 })],
    macro(w, d, o, i) { const s = w.seed, r = fbm(d, 0.8, 1, 0.8, 0.03, s + 6), h = 1700 * r + 500 * Math.abs(noise(d[0] * 4, d[1] * 4, d[2] * 4, s + 7)), level = -1500 + 700 * noise(d[0] * 1.3, d[1] * 1.3, d[2] * 1.3, s + 8); put(o, i, { h, relief: 1, T: 300, rain: exposure(1.2), sand: 1, n1: exposure(w.age), aux: level, flood: smooth(-200, 300, level - h) }); },
    shares(w, q, s) { const u = q.u, lava = q.ch[C.a]!, low = q.ch[C.lower]!, deep = q.ch[C.deep]!, up = Math.max(0, 1 - lava - low - deep), fr = 0.6 * smooth(1.15, 2.1, 0.22 * fbm(u, 0.2, 1, 0.7, q.fp / w.R, w.seed + 21) + 2.3 * u[2] * u[2] + 0.0003 * surfaceHeight(q, w)) * smooth(0.5, 0.12, q.tan); // belts where the crust is pulled apart or crumpled show the bright rock below; drying shores leave a rim of organics
      const px = q.fp / w.R, sd = w.seed, x = u[0] + 0.05 * noise(u[0] * 6, u[1] * 6, u[2] * 6, sd + 60), y = u[1] + 0.05 * noise(u[0] * 6, u[1] * 6 + 9, u[2] * 6, sd + 61), z = u[2]; let belt = 0; for (const [f, wd, a] of [[1.6, 0.05, 1], [4.1, 0.07, 0.7]] as const) belt = Math.max(belt, a * smooth(wd + px * f, 0, Math.abs(noise(x * f, y * f, z * f, sd + 62 + f))) * smooth(-0.2, 0.7, noise(x * f * 0.6, y * f * 0.6, z * f * 0.6, sd + 70 + f)));
      belt *= 0.75 + 0.35 * fbm(u, 0.03, 1, 0.6, px, sd + 80); const shore = up * smooth(420, 40, Math.abs(surfaceHeight(q, w) - (-1500 + 700 * noise(u[0] * 1.3, u[1] * 1.3, u[2] * 1.3, sd + 8)) - 150)) * 0.6; const br = up * sat(belt) * 0.9;
      s[0] = lava; s[1] = up - br; s[2] = low + br; s[3] = deep; for (let i = 0; i < 4; i++) s[i]! *= 1 - fr * (i === 0 ? 0.35 : 1); s[4] = up * fr + low * fr * 0.6 + lava * fr * 0.35 + shore; s[1] = Math.max(0, s[1]! - shore); return ripeness(q, 4e-4, 0.7); } };
}
/** Metal world: a core stripped of its mantle; sulphide-rich melt, last to freeze, breaks out and floods low ground (Johnson et al. 2020, ABSTRACT). */
function metalGeo(): Geo {
  const n = { iron: 0, dust: 0.0002, glass: 0.1 }, slag = norm({ SiO2: 51, TiO2: 0.05, Al2O3: 3, FeO: 5, MgO: 37, CaO: 3 });
  return { strata: true, rays: 10, look: [1.5, 0.06, 0.09], comps: [comp('sulphide lava', { troilite: 0.66, kamacite: 0.34 }, { ...n, d: 60 }), comp('metal soil', blend([{ kamacite: 1 }, 0.86], [slag, 0.08], [{ troilite: 1 }, 0.06]), { ...n, d: 55 }), comp('solid metal', { kamacite: 0.98, troilite: 0.02 }, { ...n, d: 220 }), comp('mantle remnant', blend([slag, 0.82], [{ kamacite: 1 }, 0.18]), { ...n, d: 70 })],
    macro(w, d, o, i) { const s = w.seed, r = fbm(d, 0.9, 1, 0.8, 0.03, s + 6), h = 1500 * r + 900 * smooth(0.6, 0.9, noise(d[0] * 5, d[1] * 5, d[2] * 5, s + 9)), level = -900 + 500 * noise(d[0] * 1.7, d[1] * 1.7, d[2] * 1.7, s + 8); put(o, i, { h, relief: 1, T: 200, rain: exposure(3.75), sand: 1, n1: exposure(w.age), aux: level, flood: smooth(-200, 300, level - h) }); },
    shares(w, q, s) { const u = q.u, lava = q.ch[C.a]!, low = q.ch[C.lower]!, deep = q.ch[C.deep]!, up = Math.max(0, 1 - lava - low - deep), rem = smooth(900, 1900, surfaceHeight(q, w) + 260 * fbm(u, 0.05, 1, 0.6, q.fp / w.R, w.seed + 21)) * smooth(0.7, 0.35, q.tan); s[0] = lava; s[1] = up * (1 - 0.85 * rem); s[2] = low + deep + 0.35 * up * smooth(0.45, 0.8, q.tan); s[3] = up * 0.85 * rem; return ripeness(q, 6e-4, 0.8); } };
}

// ---------------------------------------------------------------- small bodies
const CHONDRITE = norm({ SiO2: 44, TiO2: 0.12, Al2O3: 2.7, FeO: 17, MgO: 27.5, CaO: 2.1, Na2O: 1.05, K2O: 0.12, Th: 0.04, U: 0.012 });
const VESTA: Bulk = { mass: 4e-5, metal: 0.18, carbon: 0, water: 0, silicate: { SiO2: 45, TiO2: 0.13, Al2O3: 3.1, FeO: 20, MgO: 28.5, CaO: 2.5, Na2O: 0.1, K2O: 0.008, Th: 0.05, U: 0.015 } };
export function rubble(comps: Component[], n0: number, look: [number, number, number], vary = 0.5): Geo {
  return { comps, strata: true, look, macro(w, d, o, i) { const g = w.geo; w.geo = undefined; macroOf(w, d, o, i); w.geo = g; o[i + F.rain] = 0; o[i + F.aux] = -1e9; },
    shares(w, q, s) { const v = sat(0.5 + vary * (0.6 * noise(q.p[0] / w.R * 1.7, q.p[1] / w.R * 1.7, q.p[2] / w.R * 1.7, w.seed + 40) + 0.35 * fbm(q.p, w.R * 0.2, 1, 0.5, q.fp, w.seed + 41, w.R * 1e-4))), low = q.ch[C.lower]!, deep = q.ch[C.deep]!, up = Math.max(0, 1 - low - deep); s[0] = up * (1 - 0.7 * v); s[1] = up * 0.7 * v; if (comps.length > 2) { s[2] = low + deep; } else s[1]! += low + deep; return ripeness(q, n0, 0.85); } };
}
const body = (o: Partial<World>): World => ({ ...BASE.rock, ...o, bottom: -(o.R ?? 9000) * 0.75, top: (o.R ?? 9000) * 1.1 });
export const S = (d: number, iron: number, dust = 0.0002, glass = 0.2): Partial<Soil> => ({ d, iron, dust, glass });
const carbonaceous = (tar: number, wet: number): Mix => blend([{ serpentine: 0.55, cronstedtite: 0.45 }, wet], [CHONDRITE, 1 - wet - tar - 0.13], [{ tar: 1 }, tar], [{ magnetite: 0.6, troilite: 0.4 }, 0.1], [{ calcite: 0.6, magnesite: 0.4 }, 0.03]);

const moonBase = BASE.moon, big = (w: Partial<World>): World => ({ ...moonBase, ...w });
export const GEO: Record<string, World> = {
  'moon': big({ name: 'Moon-like', geo: moonGeo(MOON_BULK) as never, axis: unit([0.86, -0.42, 0.28]) }),
  'mercury': big({ name: 'Mercury-like', R: 2.4397e6, g: 3.7, seed: 14, age: 4.0, star: { T: 5772, flux: 9080, radius: 0.012 }, craters: { g: 3.7, ice: false, mars: false, wear: 1, dmin: 0 }, geo: mercuryGeo(MERCURY_BULK) as never }),
  'mars': { ...BASE.mars, geo: marsGeo(MARS_BULK) as never },
  'ice': { ...BASE.ice, axis: unit([-0.3, 0.9, 0.1]), geo: iceGeo() as never },
  'sulphur': big({ name: 'Sulphur world', R: 1.8216e6, g: 1.796, seed: 6, craters: null, age: 0, top: 18000, bottom: -5000, star: { T: 5772, flux: 50.3, radius: 0.00089 }, geo: ioGeo() as never }),
  'carbon': big({ name: 'Carbon world', R: 5.2e6, g: 8.2, seed: 23, age: 4.0, star: { T: 5300, flux: 1500, radius: 0.0048 }, craters: { g: 8.2, ice: false, mars: false, wear: 1.5, dmin: 0 }, geo: carbonGeo() as never }),
  'metal': big({ name: 'Metal world', R: 1.35e6, g: 3.0, seed: 33, age: 3.95, craters: { g: 3.0, ice: false, mars: false, wear: 0.5, dmin: 0 }, geo: metalGeo() as never }),
  'asteroid-S': body({ name: 'S class', seed: 3, R: 9000, body: [1.6, 0.95, 0.85, 0.16], geo: rubble([comp('chondrite soil', blend([CHONDRITE, 0.86], [{ kamacite: 1 }, 0.08], [{ troilite: 1 }, 0.06]), S(75, 0.0009, 0, 0.05)), comp('fresh chondrite', blend([CHONDRITE, 0.87], [{ kamacite: 1 }, 0.07], [{ troilite: 1 }, 0.06]), S(90, 0.0003, 0, 0))], 2e-4, [1.3, 0.05, 0.1]) as never }),
  'asteroid-C': body({ name: 'C class', seed: 8, R: 26000, body: [1.25, 1.02, 0.9, 0.05], geo: rubble([comp('wet carbonaceous rock', carbonaceous(0.055, 0.7), S(45, 0)), comp('dry carbonaceous rock', carbonaceous(0.045, 0.45), S(55, 0))], 1e-3, [2.2, 0.05, 0.12]) as never }),
  'asteroid-X': body({ name: 'X class, metal', seed: 15, R: 60000, g: 0.06, body: [1.32, 1.05, 0.85, 0.1], geo: rubble([comp('metal and enstatite', { kamacite: 0.62, enstatite: 0.32, ferrosilite: 0.02, troilite: 0.04 }, S(60, 0.002)), comp('silicate-rich', { kamacite: 0.36, enstatite: 0.56, ferrosilite: 0.035, troilite: 0.045 }, S(60, 0.002))], 1e-3, [1.4, 0.05, 0.1]) as never }),
  'asteroid-V': body({ name: 'V class', seed: 27, R: 262000, g: 0.25, age: 3.9, body: [1.12, 1.09, 0.89, 0, 0.012], craters: { g: 0.6, ice: false, mars: false, wear: 0.6, dmin: 0 }, geo: (() => { const L = differentiate(VESTA), hed = norm(melt(VESTA.silicate, 0.2)), dio: Mix = { enstatite: 0.70, ferrosilite: 0.26, diopside: 0.03, anorthite: 0.01 }; void L; const g = rubble([comp('eucrite soil', blend([hed, 0.7], [dio, 0.3]), S(45, 0.0002, 0.00001, 0.1)), comp('eucrite with carbon-rich infall', blend([hed, 0.66], [dio, 0.28], [carbonaceous(0.04, 0.8), 0.06]), S(45, 0.0003, 0.00001, 0.1)), comp('diogenite', dio, S(60, 0.0002, 0.00001, 0.05))], 3e-4, [1.6, 0.06, 0.08], 0.8); return g; })() as never }),
  'asteroid-E': body({ name: 'E class', seed: 41, R: 3200, g: 0.002, body: [1.3, 0.95, 0.85, 0.08], geo: rubble([comp('enstatite rock', { enstatite: 0.85, albite: 0.07, forsterite: 0.05, diopside: 0.02, oldhamite: 0.006, troilite: 0.004 }, S(50, 0, 0.00004, 0)), comp('coarse enstatite', { enstatite: 0.9, albite: 0.05, forsterite: 0.05 }, S(80, 0, 0.00003, 0))], 1e-3, [1.0, 0.04, 0.1]) as never }),
  'asteroid-D': body({ name: 'D class', seed: 52, R: 42000, body: [1.45, 0.95, 0.88, 0.12], geo: rubble([comp('organic-rich rock', blend([carbonaceous(0.16, 0.3), 0.92], [{ tholin: 1 }, 0.08]), S(30, 0)), comp('organic-rich rock, redder', blend([carbonaceous(0.14, 0.3), 0.88], [{ tholin: 1 }, 0.12]), S(30, 0))], 1e-3, [2.4, 0.05, 0.12]) as never }),
  'asteroid-A': body({ name: 'A class', seed: 63, R: 15000, body: [1.35, 1.0, 0.86, 0.1], geo: rubble([comp('mantle olivine', { forsterite: 0.86, fayalite: 0.09, kamacite: 0.03, enstatite: 0.02 }, S(70, 0.004, 0.00005)), comp('fresh olivine', { forsterite: 0.88, fayalite: 0.09, kamacite: 0.03 }, S(85, 0.001, 0.00002))], 3e-4, [1.2, 0.05, 0.1]) as never }),
};
void cross; void scale; void add; void elements; void SUN; void airless;
