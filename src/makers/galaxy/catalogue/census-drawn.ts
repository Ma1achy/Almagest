// From the record to the numbers the renderer draws. Nothing is chosen here:
// each entry is a unit change of a property of the record, or a preset's
// drawing constant (marked).
import { defaultParams } from '../presets/procedural/index';
import { params as laws } from '../physics/data/params';
import { SCENE_RD } from '../../../core/math/dynamics-units';
import type { ProceduralGalaxyParams } from '../types';
import { galaxyInput } from '../physics/galaxy-model';
import { discDustRatio } from '../physics/gas/field';
import { GalaxyPotential } from '../physics/potential';
import { packAges } from '../physics/stars/star-ages';
import { uniform } from '../../../universe/census/chance';
import { recall, type Formation } from '../../../universe/census/formation';
import type { Galaxy } from '../../../universe/census/galaxy';

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** What the present renderer cannot show of this galaxy; empty when it can. */
export function cannotDraw(g: Galaxy): string[] {
  const out: string[] = [];
  if (g.settled < 0.4 && g.stars > 1e9) out.push('thick, bent disc with giant clumps');
  if (g.thickness > 0.3 && g.bulge < 0.7) out.push(`disc ${g.thickness.toFixed(2)} of its length thick`);
  if (g.av > 3) out.push('stars buried in dust');
  if (g.oxygen < 7.6) out.push('nebulae this poor in metals');
  return out;
}

/** The renderer's dust setting at which its own gas disc carries the dust mass of the record. */
function dustSetting(g: Galaxy, p: ProceduralGalaxyParams) {
  const gas = new GalaxyPotential(galaxyInput(p, true)).profiles;
  if (!gas) return laws.dustRef;
  let mass = 0;
  const n = 60, reach = Math.max(6 * gas.rd, 1.5 * gas.rHI);
  for (let i = 0; i < n; i++) { const r = reach * (i + 0.5) / n; mass += discDustRatio(gas, r, laws.dustRef) * (gas.sigmaHI(r) + gas.sigmaH2(r)) * 2 * Math.PI * r * reach / n * 1e6; }
  return clamp(laws.dustRef * g.dust / Math.max(1, mass), 0.005, 1.6);
}
/** `f`: its light by age; worked out again from the name when left out. `seed`: of its pattern; a galaxy without an address has one of 99,999. */
export function drawnParams(g: Galaxy, f: Formation = recall(g), seed = 1 + (g.name.lo % 99999)): ProceduralGalaxyParams {
  const kpcPerUnit = g.discScale / SCENE_RD, gas = g.hi + g.h2, round = g.bulge > 0.7;
  // a spheroid fills the frame by its own half-light radius
  const scale = round ? g.bulgeRadius / 0.4 : kpcPerUnit, unit = (kpc: number) => kpc / scale;
  const p = defaultParams({
    seed, kpcPerUnit: scale, winding: uniform(g.name, 50) < 0.5 ? -1 : 1, vary: 0.35 + 0.6 * uniform(g.name, 51),
    bulge: g.bulge, bulgeSize: clamp(unit(g.bulgeRadius), 0.03, 0.6), bulgeFlat: round ? g.spheroidAxis : 0.6 + 0.35 * uniform(g.name, 52),
    sersicN: round ? clamp(4 + 1.2 * (Math.log10(g.stars) - 11), 1.5, 6) : 1.05 + 2.6 * g.bulge, halo: round ? 0.12 : 0.05,
    // drawn layer: Gaussian with mean height 0.55 sqrt(2/pi) of `thick`; `thickness` is height over scale length
    thick: clamp(g.thickness * SCENE_RD * 0.55 / (0.55 * Math.sqrt(2 / Math.PI)), 0.05, 0.4),
    arms: g.arms, armStrength: g.armStrength, armWidth: g.flocculence > 0.5 ? 0.36 : 0.28, flocc: clamp(g.flocculence, 0.08, 0.9), pitchDeg: g.pitch,
    bar: g.bar, barLen: g.bar ? clamp(unit(g.barLength), 0.25, 1.1) : 0.55, barAngleDeg: 180 * uniform(g.name, 53), bpPseudobulge: g.bar && g.stars > 2e10 ? 0.8 * g.bar : 0,
    ring: g.ring, ringR: g.bar ? clamp(1.1 * unit(g.barLength), 0.4, 1.2) : 0.7 + 0.5 * uniform(g.name, 54), nRings: 1, outerRing: g.outerRing,
    gasFraction: clamp(gas / (gas + g.stars), 0, 0.95), molecularFraction: gas > 0 ? g.h2 / gas : 0, starFormationRate: g.sfr,
    births: f.births,
    gasOH: [g.oxygen - g.gradient * 1.678 * g.discScale, g.gradient],
    dust: laws.dustRef, knots: clamp(0.84 * 10 ** (0.3 * g.offset), 0.02, 1.6),
    clumpVdi: g.settled < 0.6 || g.clumpy > 0.25 ? g.clumpy : 0, irregularMode: g.kind === 'irregular' ? 1 - 0.6 * g.settled : 0,
    lopsidedM1: clamp(0.35 * (1 - g.settled) * uniform(g.name, 55) + 0.4 * g.disturbed * uniform(g.name, 56), 0, 0.6),
    quenchRadius: g.offset < -0.8 && !round ? 0.5 : 0, agnStrength: g.eddington > 0.02 && g.blackHole > 1e6 ? clamp(0.3 + 0.25 * Math.log10(g.eddington / 0.02), 0, 1) : 0,
    tidalShells: round && g.last && g.t - g.last.t < 2 && g.last.ratio < 0.4 && g.last.ratio > 0.08 ? 0.5 : 0,
    streamStrength: g.last && g.t - g.last.t < 1.5 && g.last.ratio < 0.1 ? 0.4 : 0,
    companions: 0,
  });
  const next = g.next, last = g.last;
  if (g.disturbed > 0.35 && ((next && next.ratio > 0.1) || (last && last.ratio > 0.1))) {
    const m = next && next.ratio > 0.1 && (!last || next.t - g.t < 2 * (g.t - last.t)) ? next : last!, before = m === next;
    const type = (u: number) => g.offset < -0.9 ? 'lenticular' as const : u < 0.8 ? 'spiral' as const : 'lenticular' as const;
    Object.assign(p, { mergerActive: true, mergerMassRatio: clamp(m.ratio, 0.1, 1), mTime: 12, mPeri: 0.8 + 1.4 * uniform(g.name, 57),
      // the renderer's clock: first pass near 0, joined near 4.5
      mStage: before ? clamp(4.2 - 5 * (m.t - g.t), -1.3, 4.2) : clamp(4.5 + 2 * (g.t - m.t), 4.5, 6), mSpin1: 90 * uniform(g.name, 58), mSpin2: 175 * uniform(g.name, 59),
      mTilt: 85 * uniform(g.name, 60) ** 1.5, mEcc: 0.9 + 0.18 * uniform(g.name, 61), mFriction: 0.4, mType1: type(0), mType2: type(uniform(g.name, 62)), mArms1: Math.max(1, g.arms), mArms2: 2,
      mBar1: g.bar > 0 ? 1 : 0, mBar2: 0 });
  }
  // the record's own light and its split by age; mass follows as mass over light
  const total = f.spheroid.light + f.layers.reduce((s, l) => s + l.light, 0), fe = (x: number) => clamp(x, -1.45, 0.25);
  p.intrinsicLum1e6LsunR = g.light.r / 1e6;
  p.ages = packAges({
    massPerLight: g.stars / g.light.r, spheroid: { share: f.spheroid.light / total, logAge: f.spheroid.logAge, metals: fe(f.spheroid.metals) },
    layers: f.layers.map(l => ({ share: l.light / total, logAge: l.logAge, metals: fe(l.metals), slope: l.slope * scale, scale: clamp(unit(l.scale), 0.1, 3) })) as never,
  });
  p.dust = dustSetting(g, p);
  return p;
}
