import { lightSpeedUmS } from '../../../../core/physics/constants';
import { dot, unit } from '../../../../core/math/vec';
import { seconds, steps, type Moment } from '../../../../universe/time/clock';
import type { AuroralOval } from '../../../cosmos/magnetism/records';
import type { Vec3 } from '../../../shared/light/records';
import type { EmitterRecord, ExcitedSpectrum } from '../../../shared/light/adapters/emit/record';

const skyLine = (name: string, um: number, fracSigma: number, watts: number, source: string): ExcitedSpectrum => {
  const nuCenterHz = lightSpeedUmS / um;
  return { form: 'line', name, nuCenterHz, sigmaHz: nuCenterHz * fracSigma, watts, basis: 'measured', source };
};

export interface LocalAuroraParams {
  readonly address: string;
  readonly seed: number;
  readonly oval: AuroralOval;
  readonly direction: Vec3;
  readonly areaM2: number;
}

// source: Auroral curtain emission lines by atmosphere (Vallance Jones 1974 Aurora; Chamberlain 1961; Clarke et al. 2002; Bertaux et al. 2005).
export function localAuroraEmitter(p: LocalAuroraParams): EmitterRecord | null {
  const { oval } = p;
  if (!oval.present || !(oval.energyFluxMwM2 > 0) || !(p.areaM2 > 0)) return null;

  const dir = unit(p.direction);
  let localWeight = 0;

  if (oval.kind === 'global-oval') {
    const axis = unit(oval.magneticAxis);
    const colatDeg = (Math.acos(Math.min(1, Math.abs(dot(dir, axis)))) * 180) / Math.PI;
    const halfW = Math.max(2, 0.5 * oval.widthDeg);
    const delta = (colatDeg - oval.centerColatitudeDeg) / halfW;
    localWeight = Math.exp(-0.5 * delta * delta);
  } else if (oval.kind === 'crustal-patches') {
    for (const patch of oval.crustalPatches) {
      const ang = Math.acos(Math.min(1, Math.max(-1, dot(dir, unit(patch.centerDir)))));
      const r = Math.max(0.02, patch.angularRadiusRad);
      const w = (patch.peakFluxMwM2 / Math.max(1e-6, oval.energyFluxMwM2)) * Math.exp(-0.5 * (ang / r) ** 2);
      if (w > localWeight) localWeight = w;
    }
  }

  if (localWeight < 0.02) return null;

  // source: ~4% of precipitating electron energy flux converts to visible/UV/IR auroral photons (Vallance Jones 1974).
  const opticalTotalW = oval.energyFluxMwM2 * 1e-3 * p.areaM2 * localWeight * 0.04;
  if (!(opticalTotalW > 0)) return null;

  const bands: readonly ExcitedSpectrum[] =
    oval.airSpecies === 'hydrogen'
      ? [
          skyLine('H2 Lyman/Werner 125 nm FUV aurora', 0.125, 0.08, 0.72 * opticalTotalW, 'Clarke et al. 2002 Nature 415'),
          skyLine('H-alpha 656.3 nm auroral curtain', 0.6563, 0.002, 0.20 * opticalTotalW, 'Clarke et al. 2002 Nature 415'),
          skyLine('H3+ 3.42 um infrared aurora', 3.42, 0.04, 0.08 * opticalTotalW, 'Miller et al. 2000'),
        ]
      : oval.airSpecies === 'carbon dioxide'
        ? [
            skyLine('CO2+ 289 nm ultraviolet crustal aurora', 0.289, 0.02, 0.55 * opticalTotalW, 'Bertaux et al. 2005 Nature 435, 790'),
            skyLine('[O I] 557.7 nm green crustal aurora', 0.5577, 0.001, 0.30 * opticalTotalW, 'Bertaux et al. 2005 Nature 435, 790'),
            skyLine('[O I] 630.0 nm red aurora', 0.630, 0.001, 0.15 * opticalTotalW, 'Bertaux et al. 2005 Nature 435, 790'),
          ]
        : [
            skyLine('[O I] 557.7 nm green auroral curtain', 0.5577, 0.001, 0.42 * opticalTotalW, 'Vallance Jones 1974 Aurora'),
            skyLine('N2+ 427.8 nm blue-violet auroral band', 0.4278, 0.005, 0.14 * opticalTotalW, 'Vallance Jones 1974 Aurora'),
            skyLine('[O I] 630.0 nm red upper auroral curtain', 0.630, 0.001, 0.14 * opticalTotalW, 'Vallance Jones 1974 Aurora'),
            skyLine('N2 LBH 145 nm FUV aurora', 0.145, 0.06, 0.30 * opticalTotalW, 'Vallance Jones 1974 Aurora'),
          ];

  const thicknessM = Math.max(1e4, (oval.altitudeRangeKm[1] - oval.altitudeRangeKm[0]) * 1000);
  return {
    id: `${p.address}/aurora`,
    address: `${p.address}/aurora`,
    label: `Auroral curtain (${oval.airSpecies})`,
    family: 'air-windows',
    seed: p.seed,
    areaM2: p.areaM2,
    shape: { form: 'sphere' },
    course: {
      form: 'pulse-train',
      periodS: Math.max(60, oval.substormPeriodS),
      pulseDurationS: Math.max(20, 0.35 * oval.substormPeriodS),
      decayS: Math.max(15, 0.25 * oval.substormPeriodS),
      baselineShare: 0.35,
    },
    volumes: [{
      name: `Local ${oval.airSpecies} auroral emission curtain`,
      mechanism: 'Magnetospheric electron precipitation exciting upper-atmosphere gas lines',
      thicknessM,
      temperatureK: 220,
      optics: { form: 'clear-gas', source: 'Optically thin thermospheric auroral curtain' },
      excited: bands,
      basis: 'measured',
      source: 'Vallance Jones 1974 + Bertaux et al. 2005 + Clarke et al. 2002',
    }],
    darkBecause: 'Dark, because auroral lines emit only at discrete UV, visible and near-IR transitions',
    source: 'Vallance Jones 1974 + makers/cosmos/magnetism/aurora.ts',
  };
}

export interface AirglowParams {
  readonly address: string;
  readonly seed: number;
  readonly areaM2: number;
  readonly surfacePressurePa: number;
  readonly o2Share: number;
  readonly co2Share?: number;
  readonly observerAltitudeM?: number;
}

// source: Mesospheric chemiluminescent nightglow: [O I] 557.7 nm (~250 R = 9e-7 W/m^2), [O I] 630.0 nm (~2e-7 W/m^2), Na D 589.3 nm (~1e-7 W/m^2), OH Meinel 1.6 um (~2.5e-3 W/m^2; Chamberlain 1961).
export function airglowEmitter(p: AirglowParams): EmitterRecord | null {
  if (!(p.surfacePressurePa > 10 && p.areaM2 > 0) || (p.observerAltitudeM ?? 0) > 120000) return null;
  const o2Scale = Math.min(2, Math.max(0, p.o2Share / 0.21));
  const co2Scale = Math.min(1.5, Math.max(0, (p.co2Share ?? 0) / 0.95) * 0.35);
  const strength = Math.max(o2Scale, co2Scale);
  if (!(strength > 0.02)) return null;

  const bands: readonly ExcitedSpectrum[] = [
    skyLine('[O I] 557.7 nm green mesospheric nightglow', 0.5577, 1e-4, p.areaM2 * 9e-7 * strength, 'Chamberlain 1961 Physics of the Aurora and Airglow'),
    skyLine('[O I] 630.0 nm red thermospheric nightglow', 0.630, 1e-4, p.areaM2 * 2e-7 * strength, 'Chamberlain 1961'),
    skyLine('Na I 589.3 nm meteoric sodium nightglow', 0.5893, 1e-4, p.areaM2 * 1e-7 * Math.min(1.5, strength), 'Chamberlain 1961'),
    skyLine('OH Meinel 1.6 um mesospheric NIR airglow', 1.60, 0.08, p.areaM2 * 2.5e-3 * o2Scale, 'Chamberlain 1961'),
  ];

  return {
    id: `${p.address}/airglow`,
    address: `${p.address}/airglow`,
    label: 'Upper-atmosphere airglow',
    family: 'air-windows',
    seed: p.seed,
    areaM2: p.areaM2,
    shape: { form: 'surface', normal: [0, 0, -1] },
    volumes: [{
      name: 'Mesospheric airglow emission shell',
      mechanism: 'Chemiluminescent recombination of atomic oxygen, sodium and OH radicals at 85-100 km',
      thicknessM: 12000,
      temperatureK: 200,
      optics: { form: 'clear-gas', source: 'Optically thin mesospheric airglow shell' },
      excited: bands,
      basis: 'measured',
      source: 'Chamberlain 1961 Physics of the Aurora and Airglow',
    }],
    darkBecause: 'Dark, because mesospheric airglow emits only in visible and near-IR chemiluminescent bands',
    source: 'Chamberlain 1961',
  };
}

export interface MeteorFallParams {
  readonly address: string;
  readonly seed: number;
  readonly startMoment: Moment;
  readonly kineticEnergyJ: number;
  readonly entrySpeedMS?: number;
  readonly durationS?: number;
  readonly surfacePressurePa: number;
}

// source: Meteoroid ablation luminous efficiency tau_L ~ 0.01-0.08 (Ceplecha et al. 1998 SSR 84, 327; Brown et al. 2002 Nature 420, 294); 4500-7500 K shock plasma + Fe I/Mg I/Na I/O I lines.
export function meteorOrFallEmitter(p: MeteorFallParams): EmitterRecord | null {
  if (!(p.kineticEnergyJ > 0) || !(p.surfacePressurePa > 1)) return null;
  const speedMS = Math.max(5000, p.entrySpeedMS ?? 20300);
  const durationS = Math.max(0.2, p.durationS ?? Math.min(12, 0.8 + 0.5 * Math.log10(Math.max(100, p.kineticEnergyJ))));
  // source: Ceplecha et al. 1998 luminous efficiency rises from ~0.01 for faint meteors to ~0.08 for kiloton bolides.
  const luminousEfficiency = Math.min(0.10, Math.max(0.008, 0.01 * Math.pow(p.kineticEnergyJ / 1e6, 0.08)));
  const peakRadiatedW = (2 * luminousEfficiency * p.kineticEnergyJ) / durationS;
  const shockTempK = Math.min(9500, Math.max(4200, 4000 + 0.18 * speedMS));
  const peakMoment = p.startMoment + steps(0.65 * durationS);
  const endMoment = p.startMoment + steps(durationS);
  const areaM2 = Math.max(0.5, Math.pow(p.kineticEnergyJ / 1e8, 0.45));

  return {
    id: `${p.address}/meteor`,
    address: `${p.address}/meteor`,
    label: p.kineticEnergyJ >= 1e12 ? 'Bolide fall fireball' : 'Ablating meteor trail',
    family: 'air-windows',
    seed: p.seed,
    areaM2,
    shape: { form: 'sphere' },
    course: {
      form: 'dated-window',
      dated: { start: p.startMoment, peak: peakMoment, end: endMoment },
    },
    surfaces: [{
      name: 'Meteor ablation bow-shock plasma',
      mechanism: 'Shock-heated vaporised silicate/iron ablation continuum',
      powerDrivenW: 0.72 * peakRadiatedW,
      temperatureK: shockTempK,
      emissivityOverride: 1,
      optics: { form: 'constant', reflectance: 0, basis: 'measured', source: 'Ceplecha et al. 1998 SSR 84, 327' },
      basis: 'measured',
      source: 'Ceplecha et al. 1998, Space Sci. Rev. 84, 327',
    }],
    excitedGroups: [{
      name: 'Meteoric vapor atomic emission lines',
      mechanism: 'Excited Fe I, Mg I, Na I and atmospheric O I 777.4 nm meteor lines',
      bands: [
        skyLine('Fe I 386 nm meteor ablation line', 0.386, 0.015, 0.08 * peakRadiatedW, 'Borovicka 1993 A&A 279, 627'),
        skyLine('Mg I 518 nm green meteor line', 0.518, 0.012, 0.07 * peakRadiatedW, 'Borovicka 1993 A&A 279, 627'),
        skyLine('Na I 589.3 nm meteor trail line', 0.5893, 0.01, 0.06 * peakRadiatedW, 'Borovicka 1993 A&A 279, 627'),
        skyLine('O I 777.4 nm meteor shock line', 0.7774, 0.01, 0.07 * peakRadiatedW, 'Borovicka 1993 A&A 279, 627'),
      ],
      temperatureK: shockTempK,
      basis: 'measured',
      source: 'Borovicka 1993, A&A 279, 627',
    }],
    takesOptics: { form: 'clear-gas', source: 'Optically thin meteor trail' },
    darkBecause: 'Dark, because the meteor trail has ended or emits no photons in this band',
    source: 'Ceplecha et al. 1998 + Borovicka 1993',
  };
}

export interface NoctilucentParams {
  readonly address: string;
  readonly seed: number;
  readonly areaM2: number;
  readonly noctilucentStrength: number;
  readonly solarElevationDeg: number;
  readonly starFluxWm2: number;
  readonly starTemperatureK: number;
}

// source: Noctilucent (polar mesospheric) ice clouds at ~82 km illuminated by below-horizon sun between -5 and -16 deg (Gadsden & Schroder 1989 Noctilucent Clouds).
export function noctilucentCloudEmitter(p: NoctilucentParams): EmitterRecord | null {
  if (!(p.noctilucentStrength > 0.02 && p.areaM2 > 0 && p.starFluxWm2 > 0)) return null;
  if (p.solarElevationDeg > -4 || p.solarElevationDeg < -16.5) return null;
  const twilightWindow = Math.sin(((p.solarElevationDeg + 16.5) / 12.5) * Math.PI);
  if (!(twilightWindow > 0)) return null;
  // source: Typical noctilucent cloud vertical optical depth ~1e-4 to 1e-3 scattering blue-white twilight sunlight (Gadsden & Schroder 1989).
  const scatterTau = 6e-4 * p.noctilucentStrength * twilightWindow;
  const scatteredFluxWm2 = p.starFluxWm2 * scatterTau;

  return {
    id: `${p.address}/noctilucent`,
    address: `${p.address}/noctilucent`,
    label: 'Night-shining noctilucent clouds',
    family: 'air-windows',
    seed: p.seed,
    areaM2: p.areaM2,
    shape: { form: 'surface', normal: [0, 0, -1] },
    surfaces: [{
      name: 'Mesospheric ice crystal twilight scatter',
      mechanism: '50 nm mesospheric ice crystals scattering below-horizon starlight at 82 km',
      areaShare: 1,
      temperatureK: 135,
      optics: { form: 'substance', substanceId: 'fine snow' },
      reflectsIncident: true,
      reflectionName: 'Night-shining cloud scattered twilight',
      reflectionMechanism: 'Sub-micron ice crystal blue-white scatter of below-horizon sunlight',
      reflectionBasis: 'measured',
      reflectionSource: 'Gadsden & Schroder 1989 Noctilucent Clouds',
      basis: 'measured',
      source: 'Gadsden & Schroder 1989',
    }],
    incident: { irradianceWm2: scatteredFluxWm2, starTemperatureK: Math.max(p.starTemperatureK, 7200) },
    takesOptics: { form: 'constant-slab', kappaAbsPerM: 1e-8, kappaScaPerM: scatterTau / 2000, asymmetryG: 0.5, source: 'Gadsden & Schroder 1989' },
    takesDepthM: 2000,
    darkBecause: 'Dark, because noctilucent clouds scatter twilight only in UV/visible/near-IR',
    source: 'Gadsden & Schroder 1989',
  };
}

export function meteorActiveAt(startMoment: Moment, durationS: number, moment: Moment): boolean {
  const dt = seconds(moment - startMoment);
  return dt >= 0 && dt <= durationS;
}
