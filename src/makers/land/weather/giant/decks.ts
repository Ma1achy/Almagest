// source: cloud/giant-descent planet-giants/decks.py and giant-descent/model.py (_decks)
import * as det from '../../../../core/math/det';
import { AMMONIA_VAPOUR, METHANE_VAPOUR, SILICATE_VAPOUR, WATER_VAPOUR, type VapourRecord } from '../../../../core/physics/matter/vapour';
import { GAS_CONSTANT_J_MOL_K } from '../records';
import type { GiantAir } from './mean';

export interface GiantCloudDeck {
  readonly condensate: VapourRecord;
  readonly cloudBasePressurePa: number;
  readonly cloudBaseAltitudeM: number;
  readonly baseWarmthK: number;
  readonly thicknessM: number;
  readonly extinctionPerM: number;
  readonly cover: number;
  readonly scattering: readonly [red: number, green: number, blue: number];
  readonly forward: number;
  readonly grainM: number;
  readonly warmingK: number;
  readonly riseMS: number;
}

export interface Make { readonly metals: number }

// source: Atreya et al. 1999 Planet. Space Sci. 47, 1243 and Li et al. 2017 (Juno): Jupiter holds about three times the Sun's share of what condenses.
export const JUPITER_METALS = 3;

export interface Condensate {
  readonly vapour: VapourRecord;
  readonly molarKg: number;
  readonly densityKgM3: number;
  readonly latentJKg: number;
  readonly grainM: number;
  readonly extinctionEfficiency: number;
  readonly scattering: readonly [red: number, green: number, blue: number];
  readonly forward: number;
  moles(metals: number): number;
  wet(bar: number, warmthK: number, metals: number): boolean;
}

// source: decks.py SOLAR, share of all molecules at the Sun's make-up.
const SOLAR = { water: 1.0e-3, methane: 5.4e-4, ammonia: 1.35e-4, sulphide: 2.75e-5 };
const RGAS = GAS_CONSTANT_J_MOL_K;
const MOST_SHARE = 0.3;
const share = (solar: number, metals: number) => Math.min(solar * metals, MOST_SHARE);
const hydrosulphide = (metals: number) => Math.min(share(SOLAR.ammonia, metals), share(SOLAR.sulphide, metals));
// source: decks.py, ammonium hydrosulphide after Lewis 1969: the product of the two partial pressures against 34.15 - 10834 / T.
const paired = (bar: number, warmthK: number, metals: number) =>
  det.log(Math.max(share(SOLAR.ammonia, metals) * share(SOLAR.sulphide, metals), 1e-30) * bar * bar) > 34.15 - 10834 / warmthK;
function leftOver(of: number, bar: number, warmthK: number, metals: number): number {
  return paired(bar, warmthK, metals) ? of - hydrosulphide(metals) : of;
}

// source: decks.py ICE, ln p(bar) = a - b / T.
function ice(a: number, b: number, moles: (metals: number, bar: number, warmthK: number) => number) {
  return (bar: number, warmthK: number, metals: number) => {
    const x = moles(metals, bar, warmthK);
    return x > 1e-9 && det.log(x * bar) > a - b / warmthK;
  };
}
// source: decks.py ROCK, 10^4 / T = a - b log p - c [M/H], after Visscher, Lodders, Fegley and Morley.
const rock = (a: number, b: number, c: number) => (bar: number, warmthK: number, metals: number) =>
  1e4 / warmthK > a - b * det.log10(bar) - c * det.log10(metals);

// source: a vapour record from a curve ln p(bar) = a - b / T: its heat is b R / M and one bar lies at b / a.
function curve(name: string, a: number, b: number, molarKg: number, densityKgM3: number, refractiveIndex: number): VapourRecord {
  return { name, triplePointK: b / a, triplePressurePa: 1e5, latentHeatJKg: b * RGAS / molarKg, gasConstantJKgK: RGAS / molarKg, liquidDensityKgM3: densityKgM3, refractiveIndex };
}
const rockCurve = (name: string, a: number, molarKg: number, densityKgM3: number, refractiveIndex: number) =>
  curve(name, a * Math.LN10, 1e4 * Math.LN10, molarKg, densityKgM3, refractiveIndex);

const HYDROSULPHIDE = curve('ammonium hydrosulphide', 34.15 / 2, 10834 / 2, 0.051, 1170, 1.65);
const SULPHIDE = curve('hydrogen sulphide', 14.26, 2950, 0.034, 1000, 1.5);

// source: model.py STUFF (molar mass, density, latent heat, particle radius); extinction efficiency at 0.56 um, scattering at 0.69, 0.56 and 0.44 um and the mean g are that file's Mie answers.
function stuff(vapour: VapourRecord, molarKg: number, densityKgM3: number, latentMJ: number, radiusUm: number, efficiency: number,
  scattering: readonly [number, number, number], forward: number, moles: Condensate['moles'], wet: Condensate['wet']): Condensate {
  return { vapour, molarKg, densityKgM3, latentJKg: latentMJ * 1e6, grainM: radiusUm * 1e-6, extinctionEfficiency: efficiency, scattering, forward, moles, wet };
}

export const CONDENSATES: readonly Condensate[] = [
  stuff(HYDROSULPHIDE, 0.051, 1170, 1.8, 3, 2.215, [0.99786, 0.98168, 0.94846], 0.747, hydrosulphide, paired),
  stuff(WATER_VAPOUR, 0.018, 1000, 2.6, 14, 2.068, [0.99976, 0.99971, 0.99942], 0.870, m => share(SOLAR.water, m), ice(17.38, 6140, m => share(SOLAR.water, m))),
  stuff(METHANE_VAPOUR, 0.016, 450, 0.53, 8, 2.098, [1, 1, 1], 0.872, m => share(SOLAR.methane, m), ice(10.73, 1168, m => share(SOLAR.methane, m))),
  stuff(AMMONIA_VAPOUR, 0.017, 820, 1.75, 5, 2.167, [1, 1, 1], 0.816, m => share(SOLAR.ammonia, m) - hydrosulphide(m),
    ice(16.40, 3753, (m, bar, k) => leftOver(share(SOLAR.ammonia, m), bar, k, m))),
  stuff(SULPHIDE, 0.034, 1000, 0.7, 4, 2.161, [0.99602, 0.99485, 0.98880], 0.792, m => share(SOLAR.sulphide, m) - hydrosulphide(m),
    ice(14.26, 2950, (m, bar, k) => leftOver(share(SOLAR.sulphide, m), bar, k, m))),
  // source: model.py ROCKX, shares at the Sun's make-up, times the metals.
  stuff(rockCurve('potassium chloride', 12.479, 0.0746, 1990, 1.49), 0.0746, 1990, 2.9, 2, 2.297, [1, 1, 1], 0.761, m => 2.2e-7 * m, rock(12.479, 0.879, 0.879)),
  stuff(rockCurve('zinc sulphide', 12.527, 0.0975, 4090, 2.37), 0.0975, 4090, 3, 1, 2.323, [0.99977, 0.99971, 0.99143], 0.541, m => 8e-8 * m, rock(12.527, 0.63, 1.26)),
  stuff(rockCurve('sodium sulphide', 10.045, 0.078, 1860, 1.8), 0.078, 1860, 3, 2, 2.252, [0.87474, 0.75344, 0.62919], 0.796, m => 1.7e-6 * m, rock(10.045, 0.72, 1.08)),
  stuff(rockCurve('manganese sulphide', 7.447, 0.087, 4000, 2.4), 0.087, 4000, 3, 2, 2.249, [0.95934, 0.92422, 0.81060], 0.641, m => 4.5e-7 * m, rock(7.447, 0.42, 0.84)),
  stuff(rockCurve('chromium', 6.576, 0.052, 7190, 3), 0.052, 7190, 7, 1, 2.452, [0.69939, 0.70503, 0.71090], 0.665, m => 8.8e-7 * m, rock(6.576, 0.486, 0.486)),
  stuff(SILICATE_VAPOUR, 0.1004, 3190, 5, 2, 2.249, [0.99752, 0.99587, 0.98640], 0.740, m => 6e-5 * m, rock(6.26, 0.35, 0.70)),
  stuff(rockCurve('forsterite', 5.89, 0.1407, 3210, 1.6), 0.1407, 3210, 5, 2, 2.293, [0.99745, 0.99540, 0.98529], 0.734, m => 3e-5 * m, rock(5.89, 0.37, 0.73)),
  stuff(rockCurve('iron', 5.44, 0.0558, 7870, 2.7), 0.0558, 7870, 6.3, 2, 2.330, [0.72960, 0.72060, 0.70978], 0.679, m => 5.4e-5 * m, rock(5.44, 0.48, 0.48)),
];

const PA_PER_BAR = 1e5;
const SCAN_STEPS = 96, HALVINGS = 24;
const SHALLOWEST_BAR = 1e-5, DEEPEST_BAR = 1000;
// source: model.py, a base under 800 bar is left out.
const DEEPEST_DECK_BAR = 800;

// source: decks.py bases, the deepest place where the vapour first saturates going up; a gas wet all the way down has none.
export function cloudBaseBar(wet: (bar: number) => boolean): number | null {
  const barAt = (i: number) => det.pow10(det.log10(DEEPEST_BAR) + i / SCAN_STEPS * det.log10(SHALLOWEST_BAR / DEEPEST_BAR));
  if (wet(DEEPEST_BAR)) return null;
  for (let i = 1; i <= SCAN_STEPS; i++) {
    if (!wet(barAt(i))) continue;
    let deep = barAt(i - 1), high = barAt(i);
    for (let k = 0; k < HALVINGS; k++) {
      const mid = Math.sqrt(deep * high);
      if (wet(mid)) high = mid;
      else deep = mid;
    }
    return high;
  }
  return null;
}

// source: model.py HELD: the share of an 8.7 kg/m2 column hanging as cloud; scant vapour rains out less, so what is held goes as the column^0.4.
const HELD = 0.005, HELD_COLUMN_KG_M2 = 8.7;
// source: the adiabat of a diatomic gas, c_p = R / (0.30 mu), as decks.py takes it.
const ADIABAT = 0.30;

export interface DeckAt {
  readonly condensate: Condensate;
  readonly bar: number;
  readonly warmthK: number;
  readonly depth: number;
  readonly scaleM: number;
  readonly warmingK: number;
}

function deckAt(condensate: Condensate, air: GiantAir, metals: number, warmthAtBar: (bar: number) => number): DeckAt | null {
  const bar = cloudBaseBar(at => condensate.wet(at, warmthAtBar(at), metals));
  if (bar === null) return null;
  const warmthK = warmthAtBar(bar), gravity = Math.max(air.gravityMS2, 0.5), airMolarKg = Math.max(air.molarKg, 0.002);
  const massShare = condensate.moles(metals) * condensate.molarKg / airMolarKg;
  if (!(massShare > 0)) return null;
  const column = massShare * bar * PA_PER_BAR / gravity;
  const held = Math.min(HELD * det.pow(HELD_COLUMN_KG_M2 / column, 0.6), 0.3) * column;
  // source: model.py, optical depth 3 Q W / (4 rho r) for grains of extinction efficiency Q.
  const depth = 0.75 * condensate.extinctionEfficiency * held / (condensate.densityKgM3 * condensate.grainM);
  return { condensate, bar, warmthK, depth, scaleM: RGAS * warmthK / (airMolarKg * gravity), warmingK: massShare * condensate.latentJKg / (RGAS / airMolarKg / ADIABAT) };
}

interface Heap { readonly of: Condensate; readonly bar: number; readonly warmthK: number; readonly depth: number; readonly thicknessM: number; readonly baseM: number; readonly scattering: readonly [number, number, number]; readonly warmingK: number }

export const MOST_DECKS = 3;

// source: model.py _decks: decks closer than half a thickness act as one; a deck under 6 % of the thickest, or 45 times deeper than the first, is not seen.
export function cloudDecks(air: GiantAir, make: Make, warmthAtBar: (bar: number) => number, altitudeAtBarM: (bar: number) => number, cover: number, storm: number): GiantCloudDeck[] {
  const found = CONDENSATES.map(c => deckAt(c, air, make.metals, warmthAtBar)).filter((d): d is DeckAt => d !== null && d.bar <= DEEPEST_DECK_BAR).sort((a, b) => a.bar - b.bar);
  const heaps: Heap[] = [];
  for (const d of found) {
    const heap: Heap = { of: d.condensate, bar: d.bar, warmthK: d.warmthK, depth: d.depth, thicknessM: 0.52 * d.scaleM, baseM: altitudeAtBarM(d.bar), scattering: d.condensate.scattering, warmingK: d.warmingK };
    const last = heaps[heaps.length - 1];
    if (!last || !(heap.baseM > last.baseM - 0.5 * last.thicknessM)) { heaps.push(heap); continue; }
    const depth = last.depth + heap.depth;
    const mixed = (k: 0 | 1 | 2) => (last.scattering[k] * last.depth + heap.scattering[k] * heap.depth) / depth;
    heaps[heaps.length - 1] = { ...last, depth, scattering: [mixed(0), mixed(1), mixed(2)], baseM: Math.min(last.baseM, heap.baseM), warmingK: Math.max(last.warmingK, heap.warmingK) };
  }
  const thickest = Math.max(0, ...heaps.map(h => h.depth)), seen = heaps.filter(h => h.depth > 0.06 * thickest);
  const kept = seen.filter(h => h.bar < 45 * seen[0]!.bar).slice(0, MOST_DECKS);
  return kept.map(h => {
    const first = kept[0]!, room = Math.max(0.5 * h.thicknessM, first.baseM + 0.9 * first.thicknessM - h.baseM);
    // source: model.py, updraught of half the speed free buoyancy would give over the room above.
    const riseMS = 0.5 * Math.sqrt(2 * air.gravityMS2 * h.warmingK / h.warmthK * room);
    const thicknessM = h.thicknessM * (1 + 3 * storm);
    return {
      condensate: h.of.vapour, cloudBasePressurePa: h.bar * PA_PER_BAR, cloudBaseAltitudeM: h.baseM, baseWarmthK: h.warmthK,
      thicknessM, extinctionPerM: h.depth / thicknessM, cover, scattering: h.scattering, forward: h.of.forward, grainM: h.of.grainM, warmingK: h.warmingK, riseMS,
    };
  });
}

export function deckExtinctionPerM(deck: GiantCloudDeck, altitudeM: number): number {
  const over = altitudeM - deck.cloudBaseAltitudeM;
  // source: what falls from a deck follows it for a share of its depth and boils away, ESTIMATE from the old maker of the deep.
  if (over < 0) return 0.05 * deck.extinctionPerM * det.exp(over / (0.5 * deck.thicknessM)) * deck.cover;
  return deck.extinctionPerM * det.exp(-over / deck.thicknessM) * deck.cover;
}
