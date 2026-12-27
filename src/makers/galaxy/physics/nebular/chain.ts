/**
 * Laws that turn a galaxy's star formation into nebulae (docs/objects/nebula-census.md): cloud -> star-forming complex ->
 * star clusters -> single massive stars -> ionising light -> region, bubble, explosion. One set of numbers for every
 * galaxy. Units: Msun, Myr, pc, cm^-3, photons/s. Tags: ABS abstract or search extract, D derived, A assumed, P memory.
 */
import { ALPHA_B, PC_CM } from '../gas/light/ionisation';

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const table = (rows: readonly (readonly [number, number])[], x: number) => {
  if (x <= rows[0]![0]) return rows[0]![1];
  for (let i = 1; i < rows.length; i++) if (x <= rows[i]![0]) {
    const [a, u] = rows[i - 1]!, [b, v] = rows[i]!;
    return u + (v - u) * (x - a) / (b - a);
  }
  return rows[rows.length - 1]![1];
};

// ------------------------------------------------------------ complexes and clusters

/** One slot forms a complex every CYCLE Myr (associationClock in star-clusters.ts). */
export const CYCLE = 72;
/** A cloud waits this long for its first stars, and lives LIFE in all (M33: 4 and 14 Myr, Corbelli+2017 ABS). */
export const CLOUD_WAIT = 4, CLOUD_ALL = 14;
/** Share of the H2 held in clouds; the rest is diffuse [A]. */
export const CLOUD_SHARE = 0.7;
/** Column of a giant cloud, Msun/pc^2 with helium [P: 100-200 in the inner Milky Way]. */
export const CLOUD_COLUMN = 100;
/** Hydrogen atoms per cm^3 in one Msun/pc^3, helium 1.36 by mass [D]. */
export const H_PER_MSUN_PC3 = 1.98847e33 / (1.36 * 1.67356e-24 * PC_CM ** 3);
/** Smallest complex, smallest cluster, Msun [A]. */
export const COMPLEX_MIN = 100, CLUSTER_MIN = 50;
/**
 * Upper mass of a cluster, Msun, by the star formation in 1 kpc^2 round it when it was born, bursts included (Msun/yr/kpc^2).
 * Power 1.1, as found over many galaxies (Johnson+2017, Wainer+2022 ABS); the constant is the one number set on M31 (8.5e3 Msun
 * over its disc) and M33 (1.7e4), whose bursts now carry their heaviest.
 */
export const TOP_AT = 1.5e-3, TOP_MASS = 5.7e3, TOP_POWER = 1.1;
/** A complex holds up to this many times its heaviest cluster [A]. */
export const COMPLEX_OVER_CLUSTER = 10;
export const clusterTop = (sfrPerKpc2: number) => Math.min(1e6, Math.max(500, TOP_MASS * (sfrPerKpc2 / TOP_AT) ** TOP_POWER));

/** dN/dm ~ m^-2 between lo and hi (clouds: -1.6 to -2.2, Rice+2016 ABS; clusters -2, ABS). Inverse of its distribution. */
export const massOf = (u: number, lo: number, hi: number) => 1 / (1 / lo - u * (1 / lo - 1 / hi));
export const meanMass = (lo: number, hi: number) => hi > lo * 1.0001 ? Math.log(hi / lo) / (1 / lo - 1 / hi) : lo;

/** Heaviest cloud, Msun, by the disc's H2 column (Msun/pc^2): 1.5e6 where it is thin, 1e7 where it is thick (outer and inner Milky Way, Rice+2016 ABS). */
export const cloudTop = (column: number) => 1.5e6 * (1e7 / 1.5e6) ** smooth(Math.log(1.5), Math.log(10), Math.log(Math.max(column, 1e-3)));
/** Cloud of a complex: its stars over the usual share, levelling off at the heaviest cloud, which then turns more of its gas into stars. */
export const cloudMass = (stars: number, efficiency: number, top: number) => Math.max(stars / 0.3, 1 / (efficiency / stars + 1 / top));

/** When in that time a cluster forms, 0-1 from the first: ever faster, stars made ~ t^2, as a cloud falling in on itself does (Lee+2016 P). */
export const birthStage = (u: number) => Math.sqrt(u);

/** Radius (pc) and mean density (cm^-3) of a cloud of the column above. */
export const cloudRadius = (msun: number) => Math.sqrt(msun / (Math.PI * CLOUD_COLUMN));
export const cloudDensity = (msun: number) => 3 * CLOUD_COLUMN / (4 * cloudRadius(msun)) * H_PER_MSUN_PC3;
/** A cloud makes its clusters over one crossing at its own turbulent speed (~ R^1/2) [A, D from sigma = 0.7 R^1/2 km/s]. */
export const spreadMyr = (cloudPc: number) => Math.min(CLOUD_ALL - CLOUD_WAIT, 1.0 * Math.sqrt(cloudPc));

// ------------------------------------------------------------ stars

/** Spread of births across an arm, kpc (1 sigma) by radius: 0.34 at the Sun, more outside, less inside (masers, Reid+2019 P). */
export const armSpread = (rKpc: number) => Math.min(0.6, Math.max(0.05, Math.min(0.336 + 0.036 * (rKpc - 8.15), 0.12 * rKpc)));

/** Kroupa's mass function: stars of 8-120 Msun per Msun formed, and their slope [D]. */
export const HEAVY_PER_MSUN = 0.0105, HEAVY_MIN = 8, HEAVY_MAX = 120, IMF_SLOPE = 1.3;
const hiEdge = HEAVY_MAX ** -IMF_SLOPE, loEdge = HEAVY_MIN ** -IMF_SLOPE;
export const starMass = (u: number) => (loEdge - u * (loEdge - hiEdge)) ** (-1 / IMF_SLOPE);
/** log10 photons/s below 912 A of a star on the main sequence (Martins+2005 calibration, P; below 15 Msun B stars, P). */
const Q_ROWS = [[8, 43.8], [10, 45.2], [12, 46.3], [15, 47.3], [18, 47.9], [22, 48.35], [26, 48.63], [31, 48.96], [37, 49.22], [45, 49.45], [58, 49.68], [85, 49.95], [120, 50.15]] as const;
/** Lifetimes, Myr (Ekstroem+2012, P). */
const LIFE_ROWS = [[8, 40], [9, 33], [12, 19.5], [15, 14.5], [20, 9.8], [25, 7.7], [32, 6.2], [40, 5.2], [60, 4.0], [85, 3.4], [120, 3.0]] as const;
/** Tables on an even grid in ln m: the draw asks for them once per massive star. */
const GRID = 512, lnLo = Math.log(HEAVY_MIN), lnStep = Math.log(HEAVY_MAX / HEAVY_MIN) / (GRID - 1);
const qGrid = Float64Array.from({ length: GRID }, (_, i) => 10 ** table(Q_ROWS.map(([m, q]) => [Math.log(m), q] as const), lnLo + i * lnStep));
const lifeGrid = Float64Array.from({ length: GRID }, (_, i) => Math.exp(table(LIFE_ROWS.map(([m, t]) => [Math.log(m), Math.log(t)] as const), lnLo + i * lnStep)));
const onGrid = (g: Float64Array, m: number) => { const x = Math.min(GRID - 1.001, Math.max(0, (Math.log(m) - lnLo) / lnStep)), i = Math.floor(x); return g[i]! + (x - i) * (g[i + 1]! - g[i]!); };
export const starQ = (m: number) => onGrid(qGrid, m);
export const starLife = (m: number) => onGrid(lifeGrid, m);
/** The mass that dies at this age, Msun. */
export function dyingMass(ageMyr: number) {
  let lo = HEAVY_MIN, hi = HEAVY_MAX;
  for (let i = 0; i < 40; i++) { const m = Math.sqrt(lo * hi); if (starLife(m) > ageMyr) lo = m; else hi = m; }
  return Math.sqrt(lo * hi);
}
/**
 * Wolf-Rayet stars: least mass at birth 18, 23 and 37 Msun at the metals of the Milky Way, LMC and SMC (Shenar+2020 ABS:
 * below, a stripped star's wind is too thin to show). The phase takes up to WR_MYR, nothing at that least mass and
 * most of it at twice as much [A: helium burning, a tenth of a life of 4-8 Myr].
 */
export const WR_MYR = 0.45;
export const wrFrom = (logZ: number) => Math.exp(table([[-0.85, Math.log(37)], [-0.37, Math.log(23)], [0, Math.log(18)]], logZ));
export const wrTime = (msun: number, logZ: number) => { const from = wrFrom(logZ); return msun > from ? WR_MYR * (1 - (from / msun) ** 2) : 0; };

/**
 * Ionising light over a star's life, as a share of its start: whole for 0.3 of it, then falling tenfold as the star swells
 * and cools [A; it brings the tables above to 1.3 times the steady yield of Kennicutt & Evans 2012].
 */
export const starFade = (x: number) => x < 0.3 ? 1 : x < 1 ? 10 ** (-(x - 0.3) / 0.7) : 0;
const FADE_MEAN = 0.3 + 0.7 * 0.9 / Math.LN10;

/**
 * A Wolf-Rayet star's bubble as it crosses the slow wind the star threw off before (runs of nebula-physics.md row 4).
 * x: its radius over the slow wind's. holes: share of the sphere left open; clumped: how far the shell follows clumps.
 */
export const windStage = (x: number) => ({ holes: 0.12 + 0.45 * smooth(0.25, 1.05, x), clumped: 0.21 + 0.56 * smooth(0.25, 0.95, x), spread: 0.02 + 0.4 * smooth(0.2, 1.05, x) });
/** Radius of that bubble (pc) by age (Myr), and of the slow wind round it [A: 12 pc at the end of the phase; 5-10 pc of slow wind]. */
export const windBubble = (myr: number) => Math.max(1.2, 12 * Math.min(1, myr / WR_MYR) ** 0.8);

/** Photons/s times Myr that a Msun of new stars gives over its life, by the tables above [D]. */
export const PHOTON_MYR_PER_MSUN = (() => {
  let sum = 0;
  for (let i = 0; i < 4000; i++) { const m = starMass((i + 0.5) / 4000); sum += starQ(m) * starLife(m); }
  return FADE_MEAN * HEAVY_PER_MSUN * sum / 4000;
})();

// ------------------------------------------------------------ regions

const C_II = 11.4 * 1.0227;   // sound speed of 10^4 K gas, pc/Myr
/** Radius (pc) at which q photons/s keep gas of density n ionised. */
export const stromgren = (q: number, n: number) => Math.cbrt(3 * q / (4 * Math.PI * ALPHA_B * n * n)) / PC_CM;
/** Mean density (cm^-3) of ionised gas that uses q photons/s inside r pc. */
export const ionisedN = (q: number, r: number) => Math.sqrt(3 * q / (4 * Math.PI * ALPHA_B * (r * PC_CM) ** 3));

/** Pressure that holds a cloud up against its own weight, (pi/2) G column^2 [D], dyn/cm^2: 4.6e-11 for 100 Msun/pc^2. */
const G_CGS = 6.674e-8, GRAM_CM2 = 1.98847e33 / PC_CM ** 2;
export const CLOUD_PRESSURE = Math.PI / 2 * G_CGS * (CLOUD_COLUMN * GRAM_CM2) ** 2;
/**
 * Nearer the cluster the gas is denser and holds harder: pressure ~ r^-0.7 round that value at 18.5 pc, so that regions at
 * rest have n_e ~ D^-0.7 through the Galactic law n_e D = 630 at 37 pc (Hunt & Hirashita 2009; slopes from -0.7 to -1.3, ABS) [A].
 */
const HOLD_PC = 18.5, HOLD_POWER = 0.7;
/** Push of a cluster's light and winds, dyn per photon/s: twice the light's own momentum; a star of 40,000 K gives 6e-11 erg per ionising photon [D]. */
const PUSH_PER_Q = 2 * 6e-11 / 2.998e10;
/**
 * Radius of a region's front after t Myr. The gas round a cluster thins as 1/r inside its cloud (constant column, so
 * n x r is the same for small and large regions), and is the disc's own outside.
 *  - Warm gas pushes the front: dR/dt = c sqrt(nII / n), so R^(5/4) = R0^(5/4) + (5/4) c q'^(1/4) K^(-1/2) t, until its
 *    pressure 2 nII k T has fallen to the cloud's own.
 *  - Light and winds push the shell of a big cluster: R^3 = 3 p t^2 / (2 pi column), until p / 4 pi R^2 has.
 * The cloud itself wears away between CLEAR[0] and CLEAR[1] Myr (M33: gone 10 Myr after its first stars, Corbelli+2017 ABS), so
 * an old cluster lights ever thinner gas: its region is larger, emptier and fainter than a young one's.
 * Past the cloud's edge the gas streams out at twice the sound speed until the light runs out (Stromgren's radius in the
 * disc's gas).
 */
const CLEAR = [3, CLOUD_ALL - CLOUD_WAIT] as const;
export function regionRadius(q: number, t: number, cloudPc: number, nCloud: number, nDisc: number) {
  const r = frontIn(q, t, cloudPc, nCloud, nDisc), gone = smooth(CLEAR[0], CLEAR[1], t);
  if (!(r > 0) || !(gone > 0)) return r;
  return Math.max(r, Math.min(stromgren(q, nDisc * (nCloud / nDisc) ** (1 - gone)), frontIn(q, CLEAR[0], cloudPc, nCloud, nDisc) + 2 * C_II * (t - CLEAR[0])));
}
function frontIn(q: number, t: number, cloudPc: number, nCloud: number, nDisc: number) {
  if (!(q > 0) || t <= 0) return 0;
  const K = nCloud * cloudPc, g = Math.sqrt(3 * q / (4 * Math.PI * ALPHA_B * PC_CM ** 3));   // nII = g R^-1.5
  const r0 = Math.max(1e-3, Math.min((g / K) ** 2, cloudPc)), a = 1.25 * C_II * Math.sqrt(g / K);
  const push = PUSH_PER_Q * q, sec = 3.156e13;
  const hold = CLOUD_PRESSURE * HOLD_PC ** HOLD_POWER;
  const warmEnd = (g * 2.2 * 1.38e-16 * 1e4 / hold) ** (1 / (1.5 - HOLD_POWER)), pushEnd = (push / (4 * Math.PI * hold * PC_CM ** 2)) ** (1 / (2 - HOLD_POWER));
  const at = (x: number) => {
    const warm = Math.min((r0 ** 1.25 + a * x) ** 0.8, Math.max(r0, warmEnd));
    const pushed = Math.min(Math.cbrt(3 * push * (x * sec) ** 2 / (2 * Math.PI * CLOUD_COLUMN * GRAM_CM2)) / PC_CM, pushEnd);
    return Math.cbrt(warm ** 3 + pushed ** 3);
  };
  const r = at(t);
  if (r <= cloudPc) return r;
  let lo = 0, hi = t;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (at(m) < cloudPc) lo = m; else hi = m; }
  return Math.max(cloudPc, Math.min(cloudPc + 2 * C_II * (t - hi), stromgren(q, nDisc)));
}

/** Temperature of a massive star, K (Martins+2005 calibration, P). */
export const starKelvin = (m: number) => table([[8, 21000], [12, 27000], [15, 30500], [20, 34000], [26, 37000], [37, 41000], [58, 44600], [120, 48000]], m);
/** log10 of the photons over atoms at the front. */
export const ionParameter = (q: number, rPc: number, n: number) => Math.log10(q / (4 * Math.PI * (rPc * PC_CM) ** 2 * n * 2.998e10));
/** Share of the ionising light left where O++ gives way to O+, by the hottest living star (light tables of nebula-physics.md row 8). */
export const o3Edge = (kelvin: number, logU: number) =>
  Math.min(1, Math.max(0.03, table([[30000, 1], [32000, 0.62], [36000, 0.42], [40000, 0.24], [45000, 0.11], [50000, 0.05]], kelvin) * 10 ** (-0.45 * (logU + 2.3))));

/** Share of a region's photons that its own gas uses; the rest leaves for the diffuse gas. A quarter slips through gaps in the cloud from the start, three quarters once it is open [A, set on the diffuse share]. */
export const heldShare = (r: number, cloudPc: number) => 0.75 - 0.5 * smooth(-1.6, 0.2, Math.log(Math.max(r, 1e-3) / cloudPc));

/**
 * Radius (pc) of the hole that a complex's winds and explosions blow: 267 pc (L38/n)^(1/5) t7^(3/5), one 1e51 erg blast per
 * massive star over 40 Myr. Real holes need about a tenth of that energy (hot gas leaks and cools) [P]. It stops growing
 * when its speed falls to 10 km/s [A].
 */
const BUBBLE_ENERGY = 0.1;
export function bubbleRadius(msun: number, ageMyr: number, n: number) {
  if (ageMyr <= 0) return 0;
  const l38 = BUBBLE_ENERGY * HEAVY_PER_MSUN * msun * 1e51 / (40 * 3.156e13) / 1e38, at = (t: number) => 267 * (l38 / n) ** 0.2 * (t / 10) ** 0.6;
  const stop = 10 * (0.6 * 267 * (l38 / n) ** 0.2 / 10 / 10.2) ** 2.5;
  return at(Math.min(ageMyr, stop, 40));
}

// ------------------------------------------------------------ explosions of old stars

/** Type Ia per Msun formed over 13.7 Gyr and the slope of their delay (Maoz & Graur 2017 ABS), none before 40 Myr. */
const IA_TOTAL = 1.3e-3, IA_SLOPE = 1.1, IA_FROM = 0.04, HUBBLE = 13.7;
const iaNorm = IA_TOTAL * (IA_SLOPE - 1) / (IA_FROM ** (1 - IA_SLOPE) - HUBBLE ** (1 - IA_SLOPE));
/** Explosions per Gyr per Msun of an age range [a, b] (Gyr) formed at an even rate. */
const iaMean = (a: number, b: number) => { a = Math.max(a, IA_FROM); return b > a ? iaNorm * (a ** (1 - IA_SLOPE) - b ** (1 - IA_SLOPE)) / (IA_SLOPE - 1) : 0; };
/** Type Ia per century. Spheroid: one burst 10 Gyr ago. Disc: 10 Gyr of star formation falling to today's rate. living: share of the mass formed that is still in stars [P]. */
export function iaPerCentury(stars: number, bulge: number, sfr: number, living = 0.6) {
  const old = stars * bulge / living * iaNorm * 10 ** -IA_SLOPE, disc = stars * (1 - bulge) / living, now = sfr * 1e9;
  // rate(t back) = now e^(t/tau) with the disc's mass inside 10 Gyr.
  let lo = -1, hi = 3;   // 1/tau
  for (let i = 0; i < 50; i++) { const k = (lo + hi) / 2, m = Math.abs(k) < 1e-6 ? 10 * now : now * Math.expm1(10 * k) / k; if (m < disc) lo = k; else hi = k; }
  const k = (lo + hi) / 2;
  let young = 0;
  for (let i = 0; i < 400; i++) { const a = IA_FROM * (10 / IA_FROM) ** (i / 400), b = IA_FROM * (10 / IA_FROM) ** ((i + 1) / 400); young += now * Math.exp(k * Math.sqrt(a * b)) * iaMean(a, b); }
  // With next to no star formation the disc counts as old as the spheroid.
  if (now * Math.expm1(10 * 3) / 3 < disc) young = disc * iaNorm * 8 ** -IA_SLOPE;
  return (old + young) / 1e7;
}
