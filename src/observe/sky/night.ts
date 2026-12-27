import { BANDS, DEG, RAYLEIGH, SUNLIGHT, WAVES, add, clamp, dex, lines, log10, ofSurface, scaled, spectrum, surfaceMagnitude, through, type Spectrum } from '../light';
import { airMass, depths, transmission, type Air, type Depths } from './air';
import { cos, exp, log, pow, sin } from '../../universe/det';
import { betweenOnSky, centuries, fromHorizontal, half, moonFor, sun, sunFor, toEcliptic, toGalactic, type Horizontal, type Place } from './ephemeris';
import { PIONEER } from '../pioneer';

export interface Town {
  zenithV: number;
  led?: number;
  azDeg?: number; lean?: number;
}
export interface NightInput {
  place: Place; jd: number; air: Air; town?: Town;
  /** The sun's radio flux at 10.7 cm, solar flux units: 70 quiet, 200 at a high maximum. Drives the airglow. */
  solarFlux?: number;
  noMoon?: boolean;
  noStars?: boolean;
  ours?: { sun: Horizontal; moon: Night['moon'] | null;   moonGain: number; /** Air over Earth's, 0 to 1: how much there is to glow and to carry dusk. */ air: number;   from(h: Horizontal): { sunDeg: number; planeDeg: number }; stars: readonly [blue: number, red: number] };
}

/** V surface brightness of one S10 unit: a star of magnitude 10 in a square degree. */
export const S10 = 27.78;
const fromS10 = (n: number) => S10 - 2.5 * log10(n);

/** Airglow straight up in S10 units: 145 at a quiet sun, 275 at 200 units of flux (Benn and Ellison 1998). */
export const airglowS10 = (solarFlux: number) => 145 + 130 * (solarFlux - 80) / 120;
const oh = (nm: number) => nm < 600 ? 0 : clamp((nm - 600) / 400, 0, 1);
// source: ESTIMATE, typical nightglow lines (250/60/100 R) + linear OH
const GLOW: Spectrum = (() => {
  const s = lines([[557.7, 250 * RAYLEIGH], [589.3, 60 * RAYLEIGH], [630, 100 * RAYLEIGH], [636.4, 33 * RAYLEIGH]]);
  // source: Leinert et al. 1998 s.6 (~0.3 R/A at 550 nm)
  return add(s, spectrum(nm => 3 * RAYLEIGH * (.75 + .25 * clamp((nm - 400) / 150, 0, 1)) + 16 * RAYLEIGH * oh(nm)));
})();
// source: van Rhijn formula (90 km emission shell)
const shell = (altDeg: number) => { const s = cos(Math.max(0, altDeg) * DEG) * 6371 / 6461; return 1 / Math.sqrt(1 - s * s); };

// source: Leinert et al. 1998 table 17 (ecliptic S10; 60 at poles)
const ALONG = [[15, 8985], [20, 5000], [25, 3000], [30, 1940], [35, 1290], [40, 925], [45, 710], [60, 395], [75, 264], [90, 202], [105, 166], [120, 147], [135, 140], [150, 140], [165, 153], [180, 180]] as const;
export function zodiacalS10(fromSunLonDeg: number, latDeg: number) {
  const b = Math.abs(latDeg), l = Math.abs(half(fromSunLonDeg)), e = clamp(Math.acos(cos(l * DEG) * cos(b * DEG)) / DEG, 15, 180);
  let q = 180;
  for (let i = 1; i < ALONG.length; i++) { const [x, lo] = ALONG[i - 1]!, [y, hi] = ALONG[i]!; if (e <= y) { q = exp(log(lo) + (log(hi) - log(lo)) * (e - x) / (y - x)); break; } }
  return 60 + (q - 60) * exp(-pow(b / 32, 1.3));
}

// source: Pioneer 10 map (S10 at 440/640 nm, V > 6.5)
export function starlightS10(lDeg: number, bDeg: number): [blue: number, red: number] {
  const { b, l, blue, red } = PIONEER, at = clamp(bDeg, b[0]!, b.at(-1)!);
  let j = 1;
  while (j < b.length - 1 && b[j]! < at) j++;
  const v = (at - b[j - 1]!) / (b[j]! - b[j - 1]!), x = ((lDeg % 360) + 360) % 360 / 10, i = Math.floor(x) % l.length, u = x - Math.floor(x), k = (i + 1) % l.length;
  const read = (m: readonly (readonly (number | null)[])[]) => {
    let sum = 0, share = 0;
    for (const [row, w] of [[m[i]!, 1 - u], [m[k]!, u]] as const) for (const [q, ww] of [[row[j - 1], 1 - v], [row[j], v]] as const) if (q != null) { sum += w * ww * q; share += w * ww; }
    return share ? sum / share : 0;
  };
  return [read(blue), read(red)];
}
function between2(blue: number, red: number): Spectrum {
  const sun = ofSurface(SUNLIGHT, S10), k = log(Math.max(1e-6, red) / Math.max(1e-6, blue)) / log(640 / 440);
  return sun.map((s, i) => s * blue * pow(WAVES[i]! / 440, k));
}

// ---- Moon (Krisciunas and Schaefer 1991)
const mist = (altDeg: number) => { const c = cos(altDeg * DEG); return 1 / Math.sqrt(1 - .96 * c * c); };
const NL_TO_V = (nl: number) => (20.7233 - log(nl / 34.08)) / .92104;
// source: Mauna Kea reference (2800 m, 0.172 mag/airmass in V)
const MAUNA_KEA = (() => { const d = depths({ heightM: 2800, haze: .06 }); const i = WAVES.indexOf(550), m = 1.0857 * d.molecules[i]!, o = 1.0857 * d.ozone[i]!; return { k: .172, molecules: m, haze: .172 - m - o }; })();
export function moonNanolamberts(phaseDeg: number, apartDeg: number, moonMass: number, skyMass: number, k: number, molecules = 1, haze = 1) {
  const a = Math.abs(phaseDeg), moon = dex(-.4 * (3.84 + .026 * a + 4e-9 * a ** 4)), c = cos(apartDeg * DEG);
  const f = molecules * dex(5.36) * (1.06 + c * c) + haze * (apartDeg < 10 ? 6.2e7 / Math.max(.25, apartDeg * apartDeg) : dex(6.15 - apartDeg / 40));
  return f * moon * dex(-.4 * k * moonMass) * (1 - dex(-.4 * k * skyMass));
}
const MOONLIGHT = (() => ofSurface(SUNLIGHT.map((s, i) => s * pow(WAVES[i]! / 550, .9)), S10))();
// source: ESTIMATE, Rayleigh/aerosol scaling from Mauna Kea
export function moonSky(d: Depths, phaseDeg: number, apartDeg: number, moonAlt: number, skyAlt: number): Spectrum {
  const xm = mist(moonAlt), x = mist(skyAlt), rise = clamp((moonAlt + .8) / 1.5, 0, 1), unit = 1 / through(MOONLIGHT, BANDS.V.through);
  return MOONLIGHT.map((m, i) => {
    const k = 1.0857 * d.all[i]!, K = MAUNA_KEA;
    const nl = moonNanolamberts(phaseDeg, apartDeg, xm, x, k, 1.0857 * d.molecules[i]! / K.molecules * K.k / k, 1.0857 * d.haze[i]! / K.haze * K.k / k);
    return rise * m * unit * surfacePhotonsV(NL_TO_V(nl));
  });
}
const V_AT_S10 = through(ofSurface(SUNLIGHT, S10), BANDS.V.through);
const surfacePhotonsV = (v: number) => V_AT_S10 * dex(-.4 * (v - S10));

// source: Patat et al. 2006 (5-10 deg); ESTIMATE outside
export function twilightV(sunAlt: number) {
  const d = -sunAlt;
  if (d <= 0) return 6.5 - 2.5 * clamp(sunAlt / 30, 0, 1);
  if (d < 5) return 6.5 + (11.84 - 6.5) * d / 5;
  const bare = (x: number) => { const f = x - 5, all = 11.84 + 1.518 * f - .057 * f * f; return -2.5 * log10(dex(-.4 * all) - dex(-.4 * 21.7)); };
  return d < 13 ? bare(Math.min(d, 9)) + .95 * Math.max(0, d - 9) : bare(9) + .95 * (d - 9);
}
const DUSK = SUNLIGHT.map((s, i) => s * pow(WAVES[i]! / 550, -2.3));

const lamp = (nm: number, at: number, wide: number) => exp(-((nm - at) ** 2) / (2 * wide * wide));
const SODIUM = spectrum(nm => lamp(nm, 590, 18) + .35 * lamp(nm, 569, 6) + .12 * lamp(nm, 616, 8) + .05 * lamp(nm, 498, 5) + .4 * lamp(nm, 819, 6));
const LED = spectrum(nm => .55 * lamp(nm, 450, 10) + .75 * lamp(nm, 575, 55));
// source: ESTIMATE, between published small/large town profiles
export const townRise = (altDeg: number) => 1 + 2.2 * pow(1 - sin(Math.max(0, altDeg) * DEG), 1.5);

// source: Noll et al. 2012 s.3; 0.55 factor ESTIMATE
export const veiled = (d: Depths, mass: number) => transmission({ ...d, all: d.all.map((t, i) => t - .55 * (d.molecules[i]! + d.haze[i]!)) }, mass);

export interface Night { sunAlt: number; moon: { altDeg: number; azDeg: number; phaseDeg: number; lit: number }; depths: Depths;   toward(h: Horizontal): SkyLight }
export interface SkyLight { all: Spectrum; airglow: Spectrum; zodiacal: Spectrum; stars: Spectrum; moon: Spectrum; twilight: Spectrum; town: Spectrum }

export function night(o: NightInput): Night {
  const T = centuries(o.jd), x = o.ours, s = x?.sun ?? sunFor(o.place, o.jd), m = x ? x.moon ?? { altDeg: -90, azDeg: 0, phaseDeg: 180, lit: 0 } : moonFor(o.place, o.jd), d = depths(o.air), sunLon = sun(T).lonDeg;
  const glow = scaled(GLOW, airglowS10(o.solarFlux ?? 130) / dex(-.4 * (surfaceMagnitude(GLOW) - S10)));
  const dusk = ofSurface(DUSK, twilightV(s.altDeg));
  const led = o.town?.led ?? .5, lamps = ofSurface(add(ofSurface(SODIUM, 0).map(x => x * (1 - led)), ofSurface(LED, 0), led), 0);
  return {
    sunAlt: s.altDeg, moon: m, depths: d,
    toward(h) {
      const q = fromHorizontal(h, o.place, o.jd), mass = airMass(h.altDeg), e = toEcliptic(q, T), g = toGalactic(q);
      const kept = veiled(d, mass);
      const lit = (spec: Spectrum) => spec.map((x, i) => x * kept[i]!);
      const airglow = lit(scaled(glow, shell(h.altDeg) * (x?.air ?? 1))), way = x?.from(h);
      const zodiacal = lit(ofSurface(SUNLIGHT, fromS10(way ? zodiacalS10(way.sunDeg, way.planeDeg) : zodiacalS10(e.lonDeg - sunLon, e.latDeg))));
      const stars = o.noStars ? spectrum(() => 0) : lit(between2(...(x?.stars ?? starlightS10(g.lDeg, g.bDeg))));
      const moon = o.noMoon || m.altDeg < -.8 ? spectrum(() => 0) : scaled(moonSky(d, m.phaseDeg, betweenOnSky(h, m), Math.max(0, m.altDeg), h.altDeg), x?.moonGain ?? 1);
      const near = cos(half(h.azDeg - s.azDeg) * DEG) * cos(Math.max(0, h.altDeg) * DEG), twilight = scaled(dusk, (x?.air ?? 1) * exp((.35 + 1.1 * clamp(-s.altDeg / 12, 0, 1)) * near));
      const v = o.town?.zenithV ?? Infinity, side = o.town?.azDeg == null ? 1 : 1 + (o.town.lean ?? 1) * cos(half(h.azDeg - o.town.azDeg) * DEG) * cos(Math.max(0, h.altDeg) * DEG);
      const town = v === Infinity ? spectrum(() => 0) : scaled(lamps, dex(-.4 * v) * townRise(h.altDeg) * Math.max(.1, side));
      const all = spectrum(() => 0);
      for (const part of [airglow, zodiacal, stars, moon, twilight, town]) add(all, part);
      return { all, airglow, zodiacal, stars, moon, twilight, town };
    },
  };
}
export const townFrom = (measuredV: number, naturalV = 22) => measuredV >= naturalV ? Infinity : -2.5 * log10(dex(-.4 * measuredV) - dex(-.4 * naturalV));
// source: Bortle scale (V mag/arcsec2, ~0.5 table spread)
export const BORTLE = [22, 21.95, 21.8, 21.1, 20, 18.9, 18.4, 18, 17.5] as const;
