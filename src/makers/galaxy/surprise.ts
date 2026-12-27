import { lightFor, absolutePitchOffset, USE_GALAXY_POTENTIAL } from './physics/galaxy-model';
import { ALL_SCENARIOS, ORIGIN_SCENARIOS, type GalaxyScenarioSpec } from './presets';
import { drawnParams } from './catalogue/census-drawn';
import type { Galaxy } from '../../universe/census/galaxy';
import { showcase, trueDraw, type Wish } from '../../universe/census/population';
import { MERGER_DEFAULT_MTIME } from './sim/merger/sim';
import type { MergerGalaxyType, ObsState, ProceduralGalaxyParams } from './types';

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Hart et al. (2016) / Rosse ADR 0130 empirical spiral arm multiplicity distribution. */
export function sampleLitArms(u: number, hasCompanion: boolean): number {
  if (u < 0.18) return 0;

  const v = (u - 0.18) / 0.82;
  return v < (hasCompanion ? .76 : .60) ? 2 : v < 0.83 ? 3 : v < 0.95 ? 4 : 1;
}

/** Comeron et al. (2014, ARRAKIS) / Rosse ADR 0130 empirical resonance ring probability. */
export function sampleLitRingRate(bar: number, bulge: number): number {
  return 0.25 * (bar > 0.05 ? 1.18 : 0.86) * (0.7 + 0.75 * Math.min(1, bulge / 0.4));
}

/** Lambas+92 / Tremblay & Merritt (1996) / Rosse ADR 0131 triangular elliptical apparent b/a law. */
export function sampleEllipticalAxisRatio(u: number): number {
  const lo = 0.45;
  const mode = 0.78;
  const hi = 1.0;
  const fc = (mode - lo) / (hi - lo);
  const q =
    u < fc
      ? lo + Math.sqrt(u * (hi - lo) * (mode - lo))
      : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - mode));
  return round2(Math.min(0.98, q));
}

export function sampleMergerStage(u: number): number {
  return u < 0.24 ? -1.1 + 1.35 * (u / 0.24) : 0.35 + 4.15 * ((u - 0.24) / 0.76);
}

export interface SurpriseGalaxyResult {
  baseScenario: GalaxyScenarioSpec;
  params: ProceduralGalaxyParams;
  camera: {
    inclDeg: number;
    azDeg: number;
    paDeg: number;
    zoom: number;
  };
  obsPatch: Partial<ObsState>;
}

/** `?census=1`: Surprise picks a galaxy that exists in the census (docs/galaxy-census.md). Off until the owner has seen it. */
export const USE_CENSUS = new URLSearchParams(globalThis.location?.search).get('census') === '1';
const NEAREST: Record<Galaxy['kind'], string> = {
  spiral: 'spiral', 'barred spiral': 'barred', lenticular: 'quenched_s0', elliptical: 'elliptical', irregular: 'dwarf_irr', clumpy: 'clumpy_vdi', compact: 'clumpy_vdi', merger: 'antennae_merger', disc: 'spiral',
};
/** A census galaxy with a random view. `mode` "true" draws in proportion to nature. */
export function censusGalaxy(r: () => number, mode: 'showcase' | 'true' = 'showcase', wish: Wish = {}): SurpriseGalaxyResult & { galaxy: Galaxy } {
  const g = (mode === 'true' ? trueDraw : showcase)(Math.floor(r() * 4294967296), wish);
  const baseScenario = ALL_SCENARIOS.find(s => s.id === NEAREST[g.kind]) ?? ALL_SCENARIOS[0]!;
  return {
    galaxy: g, baseScenario, params: drawnParams(g), obsPatch: { artefactMode: 'none' },
    camera: { inclDeg: Math.acos(r()) * 180 / Math.PI, azDeg: Math.round((r() - 0.5) * 180), paDeg: Math.round((r() - 0.5) * 180), zoom: 0.9 },
  };
}

/**
 * Port of Ma1achy/Rosse `src/ui/surprise.ts`: picks from the 45 Rosse + TNG50 astrophysical
 * archetypes and draws fresh physical orientation, chirality, pitch, bar/ring/bulge morphology,
 * KDK dynamical mergers or strong gravitational lenses.
 */
export function generateSurpriseGalaxy(
  r: () => number = Math.random,
  census = USE_CENSUS,
): SurpriseGalaxyResult {
  if (census) return censusGalaxy(r);
  // Exclude pure calibration-only artefact exposures from base draw so Surprise always produces a rich scene.
  // An in-situ observer (the Milky Way from the Sun) or a real galaxy at its
  // measured distance is one measured galaxy, not a population draw.
  const pool = (ORIGIN_SCENARIOS.length > 0 ? ALL_SCENARIOS : ALL_SCENARIOS).filter(
    (s) => s.params.subjectMode !== 'artefact' && !s.camera.pose && s.obsPatch?.distanceMpc === undefined,
  );
  const base = pool[Math.floor(r() * pool.length)] ?? pool[0]!;
  const p: ProceduralGalaxyParams = structuredClone(base.params);
  const cam = { ...base.camera };
  const obsPatch: Partial<ObsState> = { ...(base.obsPatch ?? {}) };

  p.seed = 1 + Math.floor(r() * 99999);
  p.winding = r() < 0.5 ? -1 : 1;
  p.vary = round2(0.32 + 0.68 * r());
  cam.inclDeg = base.params.prolate || base.id === 'edge_on' ? cam.inclDeg : Math.acos(r()) * 180 / Math.PI;
  cam.azDeg = Math.round((r() - 0.5) * 180);
  cam.paDeg = Math.round((r() - 0.5) * 180);

  if (p.subjectMode !== 'star' && !p.mergerActive && !(obsPatch.enableLensing ?? false)) {
    if (r() < 0.18) {
      p.companions = round2(0.4 + 0.55 * r());
    }
    if (p.bulge > 0.82 && p.arms === 0) {
      if (!p.prolate) {
        p.bulgeFlat = sampleEllipticalAxisRatio(r());
      }
    } else {
      // A local, magnitude-selected mixture, not a cosmological mass function.
      // Fixed latent draws keep the rest of Surprise independent of bar/ring incidence.
      const u = Array.from({length: 23}, r);
      const logM = 8.65 + 2.95 * Math.sqrt(u[0]!);
      const massive = 1 / (1 + Math.exp(-3.4 * (logM - 10.3)));
      const tides = Math.min(1, p.companions ?? 0);
      p.lookbackGyr = 1.4 * u[1]!;
      const epoch = p.lookbackGyr / 1.4;
      const gas = p.gasFraction = 1 / (1 + 10 ** (.59 * (logM - 9.25) +
        .85 * (u[2]! - .5) + .25 * tides - .19 * epoch));
      p.bulge = .035 + (.15 + .39 * massive) * u[3]! ** 1.6 + .06 * tides;
      p.sersicN = 1.05 + 3.8 * p.bulge + .5 * u[4]!;
      p.bulgeSize = .09 + .4 * p.bulge + .09 * u[5]!;
      p.arms = sampleLitArms(u[6]!, tides > .1);
      if (p.arms === 2 && u[7]! < .4 * gas) p.arms = 3 + Number(u[7]! < .2 * gas);
      p.armStrength = p.arms ? .46 + .48 * u[8]! : 0;
      p.pitchDeg = 9 + 12 * gas + 14 * u[9]!;
      p.bar = u[10]! < .25 + .14 * massive - .11 * gas - .035 * epoch
        ? .35 + .46 * u[11]! + .12 * massive : 0;
      p.barLen = .55 * (.50 + .34 * massive + .36 * p.bar + .4 * u[12]!);
      p.bpPseudobulge = p.bar * (u[13]! < .05 + .82 * massive ? .8 : 0);
      // Nair & Abraham face-on flags: inner ~37/13 percent barred/unbarred.
      // Separate relic OLR and inner populations with a shared bar history.
      p.ring = u[14]! < .13 + .37 * p.bar ? .5 + .46 * u[15]! : 0;
      p.outerRing = u[16]! < .046 + .045 * p.bar + .095 * Number(p.ring > 0)
        ? .4 + .48 * u[17]! : 0;
      p.nRings = 1;
      p.nuclearRing = u[18]! < .02 + .07 * p.bar * (.4 + gas) ? .8 : 0;
      p.nuclearBar = u[19]! < .22 * massive ? p.bar : 0;
      p.discBreak = u[20]! < .26 + .18 * tides ? -.35 : u[20]! < .72 ? .85 : 0;
      p.flocc = .08 + .46 * gas + .34 * u[21]!;
      p.dust = .35 + .6 * gas + .29 * massive;
      p.knots = (.19 + .71 * gas + .19 * u[22]!) * (p.arms ? 1 : .35);
      p.intrinsicLum1e6LsunR = lightFor(p, 10 ** logM) / 1e6;
    }

    // 18% chance to upgrade into a fresh dynamical two-galaxy KDK encounter!
    if (r() < 0.18) {
      const pickType = (): MergerGalaxyType => {
        const u = r();
        return u < 0.62 ? 'spiral' : u < 0.82 ? 'lenticular' : 'elliptical';
      };
      p.mergerActive = true;
      p.mTime = MERGER_DEFAULT_MTIME;
      p.mergerMassRatio = round2(0.16 + 0.84 * r());
      p.mPeri = round2(0.8 + 1.45 * r());
      p.mStage = round2(sampleMergerStage(r()));
      p.mSpin1 = Math.round(r() * 90);
      p.mSpin2 = Math.round(r() * 175);
      p.mTilt = Math.round(r() < 0.55 ? r() * 28 : r() * 85);
      p.mEcc = round2(0.86 + 0.26 * r());
      p.mFriction = r() < 0.35 ? 0.65 : 0.3;
      p.mType1 = pickType();
      p.mType2 = pickType();
      p.mArms1 = 1 + Math.floor(r() * 4);
      p.mArms2 = 1 + Math.floor(r() * 4);
      p.mBar1 = r() < 0.25 ? 1 : 0;
      p.mBar2 = r() < 0.2 ? 1 : 0;
      cam.zoom = 0.9;
    }
  }

  // Even a named trail/ghost preset contributes only its subject to Surprise.
  obsPatch.artefactMode = 'none';
  if (p.subjectMode !== 'star') {
    // Discard the old overlay draws so seeded artefacts and later Surprise calls stay in sequence.
    if (r() < 0.13) {
      r();
      r();
      r();
    }
    if (r() < 0.06) r();
  }

  if (USE_GALAXY_POTENTIAL && p.arms > 0) p.pitchOffsetDeg = absolutePitchOffset(p);
  return {
    baseScenario: base,
    params: p,
    camera: cam,
    obsPatch,
  };
}
