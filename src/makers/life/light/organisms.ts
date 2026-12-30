import { lightSpeedUmS } from '../../../core/physics/constants';
import { byName, draw } from '../../../core/random/chain';
import type { PlaceWeb } from '../biospheres/web';
import type { Vec3 } from '../../shared/light/records';
import type { EmitterRecord, ExcitedSpectrum, TimeCourse } from '../../shared/light/adapters/emit/record';
import { BIOLUMINESCENCE_PROFILES, type BioluminescenceProfile } from './profiles';

function bioBands(profile: BioluminescenceProfile, totalWatts: number): readonly ExcitedSpectrum[] {
  if (!(totalWatts > 0)) return [];
  const mainShare = 1 - (profile.secondaryShare ?? 0);
  const nu0 = lightSpeedUmS / profile.peakUm;
  const bands: ExcitedSpectrum[] = [{
    form: 'line',
    name: `${profile.label} luciferin (${Math.round(profile.peakUm * 1000)} nm)`,
    nuCenterHz: nu0,
    sigmaHz: nu0 * profile.fracSigma,
    watts: mainShare * totalWatts,
    basis: 'measured',
    source: profile.source,
  }];
  if (profile.secondaryUm && profile.secondaryShare) {
    const nu1 = lightSpeedUmS / profile.secondaryUm;
    bands.push({
      form: 'line',
      name: `${profile.label} secondary band (${Math.round(profile.secondaryUm * 1000)} nm)`,
      nuCenterHz: nu1,
      sigmaHz: nu1 * profile.fracSigma,
      watts: profile.secondaryShare * totalWatts,
      basis: 'measured',
      source: profile.source,
    });
  }
  return bands;
}

function rhythmCourseOf(profile: BioluminescenceProfile, seed: number, periodOverrideS?: number): TimeCourse {
  if (!profile.periodS && !periodOverrideS) return { form: 'steady' };
  const s = byName(seed, 'species', profile.id);
  const basePeriod = periodOverrideS ?? profile.periodS ?? 5.0;
  const periodS = basePeriod * (0.75 + 0.5 * draw(s, 'life.rhythm-period'));
  const pulses = profile.pulsesPerBurst ?? 1;
  return {
    form: 'pulse-train',
    periodS,
    pulseDurationS: profile.pulseDurationS ?? 0.4,
    decayS: profile.decayS ?? 0.2,
    pulsesPerBurst: pulses,
    burstGapS: (profile.pulseDurationS ?? 0.4) * (1.2 + 0.6 * draw(s, 'life.rhythm-gap')),
    baselineShare: profile.baselineShare ?? 0,
    temperatureQ10: profile.temperatureQ10 ?? 1,
    referenceTempK: 293,
  };
}

export interface FungiGlowParams {
  readonly address: string;
  readonly seed: number;
  readonly clusterCount: number;
  readonly areaM2: number;
  readonly temperatureK: number;
  readonly normal?: Vec3;
}

function surfaceBiolumEmitter(spec: {
  readonly address: string;
  readonly seed: number;
  readonly profile: BioluminescenceProfile;
  readonly areaM2: number;
  readonly temperatureK: number;
  readonly totalWatts: number;
  readonly shape: EmitterRecord['shape'];
  readonly course?: TimeCourse;
  readonly surfaceName: string;
  readonly mechanism: string;
  readonly visibleReflectance: number;
  readonly darkBecause: string;
}): EmitterRecord {
  return {
    id: spec.address,
    address: spec.address,
    label: spec.profile.label,
    family: 'living-bodies',
    seed: spec.seed,
    areaM2: Math.max(1e-4, spec.areaM2),
    shape: spec.shape,
    ...(spec.course && { course: spec.course }),
    surfaces: [{
      name: spec.surfaceName,
      mechanism: spec.mechanism,
      areaShare: 1,
      temperatureK: spec.temperatureK,
      optics: { form: 'coat', visibleReflectance: spec.visibleReflectance },
      excited: bioBands(spec.profile, spec.totalWatts),
      basis: 'measured',
      source: spec.profile.source,
    }],
    darkBecause: spec.darkBecause,
    source: spec.profile.source,
  };
}

export function fungiGlowEmitter(p: FungiGlowParams): EmitterRecord {
  const profile = BIOLUMINESCENCE_PROFILES.fungi;
  return surfaceBiolumEmitter({
    address: p.address,
    seed: p.seed,
    profile,
    areaM2: p.areaM2,
    temperatureK: p.temperatureK,
    totalWatts: Math.max(0, p.clusterCount) * (profile.wattsPerUnit ?? 2e-7),
    shape: { form: 'surface', normal: p.normal ?? [0, 0, 1] },
    surfaceName: 'Fungal fruiting body tissue',
    mechanism: 'Hispidin luciferin oxidation and ambient tissue thermal emission',
    visibleReflectance: 0.25,
    darkBecause: 'Dark, because bioluminescent fungi emit only in their 525 nm luciferin band and thermal infrared',
  });
}

export interface SeaSparkleParams {
  readonly address: string;
  readonly seed: number;
  readonly areaM2: number;
  readonly mixedDepthM: number;
  readonly temperatureK: number;
  readonly windMS: number;
  readonly swimmerDisturbance01?: number;
  readonly solarElevationDeg: number;
  readonly densityScale?: number;
}

// source: Dinoflagellate shear threshold ~0.02-0.1 N/m^2 woken by breaking waves (wind > 2.5 m/s) or swimmers, photoinhibited in daylight (Latz et al. 1994; Widder 2010).
export function seaSparkleEmitter(p: SeaSparkleParams): EmitterRecord {
  const profile = BIOLUMINESCENCE_PROFILES['sea-sparkle'];
  const nightGate = p.solarElevationDeg < -4 ? 1 : p.solarElevationDeg < 4 ? (4 - p.solarElevationDeg) / 8 : 0;
  const waveShear01 = Math.min(1, Math.max(0, (p.windMS - 1.5) / 10));
  const swimmer01 = Math.min(1, Math.max(0, p.swimmerDisturbance01 ?? 0));
  const woken01 = Math.min(1, waveShear01 * 0.75 + swimmer01 * (1 - 0.35 * waveShear01));
  const volM3 = Math.max(0, p.areaM2) * Math.max(0.2, Math.min(15, p.mixedDepthM));
  const totalW = volM3 * (profile.wattsPerM3 ?? 6e-4) * Math.max(0, p.densityScale ?? 1) * nightGate * woken01;

  return {
    id: p.address,
    address: p.address,
    label: profile.label,
    family: 'living-bodies',
    seed: p.seed,
    areaM2: Math.max(0, p.areaM2),
    shape: { form: 'surface', normal: [0, 0, 1] },
    course: { form: 'flicker', periodS: 0.45, amplitude: 0.35, windSensitivity: 1.2 },
    volumes: [{
      name: 'Agitated sea-sparkle dinoflagellate layer',
      mechanism: 'Mechanosensitive luciferin 474 nm blue-cyan flashes woken by waves and swimmers in seawater',
      thicknessM: Math.max(0.2, Math.min(15, p.mixedDepthM)),
      temperatureK: p.temperatureK,
      optics: { form: 'water-column', chlorophyllMgM3: 1.2, cdomPerM: 0.04, source: 'Pope & Fry 1997 coastal seawater' },
      excited: bioBands(profile, totalW),
      basis: 'measured',
      source: profile.source,
    }],
    darkBecause:
      nightGate <= 0
        ? 'Dark, because dinoflagellate sea sparkle is photoinhibited during daylight'
        : woken01 <= 0
          ? 'Dark, because calm undisturbed water has not woken the dinoflagellate sparkle'
          : 'Dark, because sea sparkle emits only in the 474 nm blue-cyan band and thermal IR',
    source: profile.source,
  };
}

export interface DeepSeaOrganismParams {
  readonly address: string;
  readonly seed: number;
  readonly count: number;
  readonly depthM: number;
  readonly temperatureK: number;
  readonly farRed?: boolean;
  readonly volumeM3PerBody?: number;
}

export function deepSeaLureEmitter(p: DeepSeaOrganismParams): EmitterRecord {
  const profile = p.farRed ? BIOLUMINESCENCE_PROFILES['deep-sea-dragonfish'] : BIOLUMINESCENCE_PROFILES['deep-sea-lure'];
  const aphoticShare = p.depthM >= 200 ? 1 : p.depthM >= 80 ? (p.depthM - 80) / 120 : 0;
  return surfaceBiolumEmitter({
    address: p.address,
    seed: p.seed,
    profile,
    areaM2: p.count * 0.002,
    temperatureK: p.temperatureK,
    totalWatts: Math.max(0, p.count) * (profile.wattsPerUnit ?? 4.5e-6) * aphoticShare,
    shape: { form: 'sphere' },
    course: rhythmCourseOf(profile, p.seed),
    surfaceName: 'Deep-sea photophore lure organ',
    mechanism: 'Symbiotic/intrinsic luciferin lure emission in aphotic water',
    visibleReflectance: 0.04,
    darkBecause: aphoticShare <= 0
      ? 'Dark, because deep-sea lures remain concealed in sunlit shallow water'
      : 'Dark, because deep-sea photophores emit only in their visible/far-red luciferin bands and thermal IR',
  });
}

export function deepSeaJellyEmitter(p: DeepSeaOrganismParams): EmitterRecord {
  const profile = BIOLUMINESCENCE_PROFILES['deep-sea-jelly'];
  const volM3 = Math.max(0, p.count) * (p.volumeM3PerBody ?? 0.015);
  const totalW = volM3 * (profile.wattsPerM3 ?? 2.2e-4);
  const areaM2 = Math.max(1e-3, Math.pow(volM3, 2 / 3) * 4);
  return {
    id: p.address,
    address: p.address,
    label: profile.label,
    family: 'living-bodies',
    seed: p.seed,
    areaM2,
    shape: { form: 'sphere' },
    course: rhythmCourseOf(profile, p.seed),
    volumes: [{
      name: 'Translucent bioluminescent jelly bell',
      mechanism: 'Aequorin/coelenterazine 475 nm glowing gelatinous volume beside absorption and scatter',
      thicknessM: Math.max(0.03, volM3 / areaM2),
      temperatureK: p.temperatureK,
      optics: { form: 'constant-slab', kappaAbsPerM: 0.15, kappaScaPerM: 0.85, asymmetryG: 0.78, basis: 'measured', source: 'Haddock et al. 2010 gelatinous tissue optics' },
      excited: bioBands(profile, totalW),
      basis: 'measured',
      source: profile.source,
    }],
    darkBecause: 'Dark, because bioluminescent jellies emit only in their blue-green luciferin band and thermal IR',
    source: profile.source,
  };
}

export interface NocturnalSwarmParams {
  readonly address: string;
  readonly seed: number;
  readonly count: number;
  readonly areaM2: number;
  readonly temperatureK: number;
  readonly solarElevationDeg: number;
}

export interface GlowWormParams extends NocturnalSwarmParams {
  readonly inCave?: boolean;
  readonly normal?: Vec3;
}

export function glowWormEmitter(p: GlowWormParams): EmitterRecord {
  const profile = BIOLUMINESCENCE_PROFILES['glow-worm'];
  const activeGate = p.inCave || p.solarElevationDeg < -2 ? 1 : 0;
  return surfaceBiolumEmitter({
    address: p.address,
    seed: p.seed,
    profile,
    areaM2: p.areaM2,
    temperatureK: p.temperatureK,
    totalWatts: Math.max(0, p.count) * (profile.wattsPerUnit ?? 3.5e-7) * activeGate,
    shape: { form: 'surface', normal: p.normal ?? [0, 0, -1] },
    surfaceName: 'Glow-worm luminous silk threads',
    mechanism: 'Steady 487 nm larval bioluminescent lure in caves and damp banks',
    visibleReflectance: 0.18,
    darkBecause: activeGate <= 0
      ? 'Dark, because exposed glow-worms do not glow in bright daylight'
      : 'Dark, because glow-worms emit only in their 487 nm band and thermal IR',
  });
}

export interface FireflyParams extends NocturnalSwarmParams {
  readonly speciesPeriodS?: number;
}

export function fireflySwarmEmitter(p: FireflyParams): EmitterRecord {
  const profile = BIOLUMINESCENCE_PROFILES.firefly;
  // source: Fireflies flash during twilight and warm nights above ~12 C (285 K; Lloyd 1966; Buck 1988).
  const activeGate = p.solarElevationDeg < 2 && p.temperatureK >= 285 ? 1 : 0;
  return surfaceBiolumEmitter({
    address: p.address,
    seed: p.seed,
    profile,
    areaM2: Math.max(1e-3, p.areaM2),
    temperatureK: p.temperatureK,
    totalWatts: Math.max(0, p.count) * (profile.wattsPerUnit ?? 4.5e-5) * activeGate,
    shape: { form: 'sphere' },
    course: rhythmCourseOf(profile, p.seed, p.speciesPeriodS),
    surfaceName: 'Firefly lantern photophores',
    mechanism: 'Species-rhythmic 565 nm luciferin courtship flashes modulated by temperature Q10',
    visibleReflectance: 0.12,
    darkBecause: activeGate <= 0
      ? 'Dark, because fireflies are inactive in daylight or below 285 K'
      : 'Dark, because fireflies are between rhythm flashes or emit no light in this band',
  });
}

export interface ImaginedLifeGlowParams {
  readonly address: string;
  readonly seed: number;
  readonly imaginedEnabled: boolean;
  readonly label: string;
  readonly areaM2: number;
  readonly metabolicPowerW: number;
  readonly temperatureK: number;
  readonly volumetric?: boolean;
  readonly thicknessM?: number;
}

export function imaginedLifeEmitter(p: ImaginedLifeGlowParams): EmitterRecord | null {
  if (!p.imaginedEnabled || !(p.metabolicPowerW > 0)) return null;
  const s = byName(p.seed, 'species', 'imagined-glow');
  const peakUm = 0.43 + 0.24 * draw(s, 'life.imagined-um');
  // source: Imagined bioluminescent organisms allocate 0.2-1.5% of field metabolic budget to cold luciferin signalling.
  const lightW = p.metabolicPowerW * (0.002 + 0.013 * draw(s, 'life.imagined-share'));
  const nu0 = lightSpeedUmS / peakUm;
  const band: ExcitedSpectrum = {
    form: 'line',
    name: `${p.label} bioluminescence (${Math.round(peakUm * 1000)} nm)`,
    nuCenterHz: nu0,
    sigmaHz: nu0 * 0.045,
    watts: lightW,
    basis: 'theory',
    source: 'Imagined-life metabolic luminescence scaling (gated off by default)',
  };
  const course: TimeCourse = {
    form: 'pulse-train',
    periodS: 2.5 + 8 * draw(s, 'life.imagined-period'),
    pulseDurationS: 0.6 + 1.2 * draw(s, 'life.imagined-duty'),
    decayS: 0.4,
    baselineShare: 0.35,
  };

  if (p.volumetric) {
    return {
      id: p.address,
      address: p.address,
      label: p.label,
      family: 'living-bodies',
      seed: p.seed,
      areaM2: Math.max(1e-3, p.areaM2),
      shape: { form: 'sphere' },
      course,
      volumes: [{
        name: `${p.label} luminous tissue volume`,
        mechanism: 'Translucent imagined organism volumetric bioluminescence',
        thicknessM: p.thicknessM ?? 0.3,
        temperatureK: p.temperatureK,
        optics: { form: 'constant-slab', kappaAbsPerM: 0.2, kappaScaPerM: 0.6, asymmetryG: 0.7, source: 'Imagined translucent tissue optics' },
        excited: [band],
        basis: 'theory',
        source: 'Imagined-life metabolic luminescence scaling',
      }],
      darkBecause: 'Dark, because this imagined organism emits only in its bioluminescent band and thermal IR',
      source: 'Imagined-life metabolic luminescence scaling',
    };
  }

  return {
    id: p.address,
    address: p.address,
    label: p.label,
    family: 'living-bodies',
    seed: p.seed,
    areaM2: Math.max(1e-3, p.areaM2),
    shape: { form: 'sphere' },
    course,
    surfaces: [{
      name: `${p.label} luminous skin`,
      mechanism: 'Surface bioluminescent organs powered by metabolism',
      areaShare: 1,
      temperatureK: p.temperatureK,
      optics: { form: 'coat', visibleReflectance: 0.15 },
      excited: [band],
      basis: 'theory',
      source: 'Imagined-life metabolic luminescence scaling',
    }],
    darkBecause: 'Dark, because this imagined organism emits only in its bioluminescent band and thermal IR',
    source: 'Imagined-life metabolic luminescence scaling',
  };
}

export interface PlaceLivingLightInput {
  readonly address: string;
  readonly seed: number;
  readonly web: PlaceWeb;
  readonly areaM2: number;
  readonly windMS: number;
  readonly solarElevationDeg: number;
  readonly temperatureK: number;
  readonly swimmerDisturbance01?: number;
  readonly inCave?: boolean;
  readonly imaginedEnabled?: boolean;
  readonly normal?: Vec3;
}

export function livingLightEmittersAt(input: PlaceLivingLightInput): readonly EmitterRecord[] {
  const { web, areaM2, seed, address, windMS, solarElevationDeg, temperatureK } = input;
  if (!(areaM2 > 0) || web.stage === 'lifeless') return [];
  const out: EmitterRecord[] = [];
  const dry = web.place.dry;
  const wet = web.place.wet;

  const fungiCount = web.species
    .filter(s => s.record.role === 'decomposer' && s.record.cladeId.includes('fungi'))
    .reduce((sum, s) => sum + s.densityPerM2 * areaM2, 0);
  if (fungiCount > 0 && dry && dry.wetness > 0.25) {
    out.push(fungiGlowEmitter({
      address: `${address}/fungi-glow`,
      seed: seed ^ 0x101,
      clusterCount: Math.max(1, Math.min(1e6, fungiCount * 0.04)),
      areaM2: Math.min(areaM2, Math.max(0.05, fungiCount * 0.002)),
      temperatureK,
      normal: input.normal,
    }));
  }

  if (wet) {
    const seaAreaM2 = areaM2 * Math.max(0, 1 - web.place.landShare);
    if (seaAreaM2 > 0) {
      if (wet.depthM < 80) {
        out.push(seaSparkleEmitter({
          address: `${address}/sea-sparkle`,
          seed: seed ^ 0x202,
          areaM2: seaAreaM2,
          mixedDepthM: Math.min(12, Math.max(0.5, wet.depthM)),
          temperatureK,
          windMS,
          swimmerDisturbance01: input.swimmerDisturbance01,
          solarElevationDeg,
          densityScale: Math.min(3, Math.max(0.2, web.energyWm2.producer / 0.2)),
        }));
      } else {
        const deepCount = Math.max(1, Math.min(5000, seaAreaM2 * 0.002));
        out.push(deepSeaLureEmitter({
          address: `${address}/deep-lures`,
          seed: seed ^ 0x303,
          count: deepCount,
          depthM: wet.depthM,
          temperatureK: Math.min(temperatureK, 278),
        }));
        out.push(deepSeaJellyEmitter({
          address: `${address}/deep-jellies`,
          seed: seed ^ 0x404,
          count: Math.max(1, deepCount * 0.4),
          depthM: wet.depthM,
          temperatureK: Math.min(temperatureK, 278),
        }));
      }
    }
  }

  if (dry && (web.stage === 'forest' || web.stage === 'complex')) {
    const landAreaM2 = areaM2 * Math.max(0, web.place.landShare);
    if (landAreaM2 > 0 && dry.wetness > 0.2) {
      if (input.inCave || dry.wetness > 0.45) {
        out.push(glowWormEmitter({
          address: `${address}/glow-worms`,
          seed: seed ^ 0x505,
          count: Math.max(1, Math.min(2e5, landAreaM2 * 0.02)),
          areaM2: landAreaM2,
          temperatureK,
          solarElevationDeg,
          inCave: input.inCave,
          normal: input.normal,
        }));
      }
      if (temperatureK >= 285 && solarElevationDeg < 2) {
        out.push(fireflySwarmEmitter({
          address: `${address}/fireflies`,
          seed: seed ^ 0x606,
          count: Math.max(1, Math.min(1e5, landAreaM2 * 0.015)),
          areaM2: landAreaM2,
          temperatureK,
          solarElevationDeg,
        }));
      }
    }
  }

  if (input.imaginedEnabled) {
    for (const sp of web.species) {
      if (sp.record.origin !== 'imagined') continue;
      const count = sp.densityPerM2 * areaM2;
      if (!(count > 0.01)) continue;
      const metW = count * sp.record.body.metabolicW.value;
      const rec = imaginedLifeEmitter({
        address: `${address}/imagined-${sp.record.id}`,
        seed: sp.record.seed,
        imaginedEnabled: true,
        label: sp.record.name,
        areaM2: Math.max(0.01, count * sp.record.body.lengthM.value ** 2),
        metabolicPowerW: metW,
        temperatureK,
        volumetric: sp.record.media.rests.water > 0.5,
      });
      if (rec) out.push(rec);
    }
  }

  return out;
}
