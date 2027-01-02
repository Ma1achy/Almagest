import { lightSpeedUmS } from '../../../../../core/physics/constants';
import { E511, H21 } from '../../../../../core/physics/light/gas/lines';
import { H, nuOfUm } from '../../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../../universe/time/clock';
import type { Vec3 } from '../../records';
import type { EmitterRecord, EmitterShape } from './record';

const line = (name: string, um: number, fracSigma: number, watts: number, source: string, basis: 'measured' | 'theory' = 'measured') => {
  const nuCenterHz = lightSpeedUmS / um;
  return { form: 'line' as const, name, nuCenterHz, sigmaHz: nuCenterHz * fracSigma, watts, basis, source };
};

export interface MatterGlowParams {
  readonly address: string;
  readonly areaM2?: number;
  readonly thicknessM?: number;
  readonly powerW?: number;
  readonly temperatureK?: number;
  readonly uvIrradianceWm2?: number;
  readonly seed?: number;
  readonly normal?: Vec3;
}

// source: Hydrothermal black-smoker vent fluid 620-680 K thermal emission + trace mineral chemiluminescence (Van Dover et al. 1996, GRL 23, 2049).
export function hydrothermalVentEmitter(p: MatterGlowParams): EmitterRecord {
  const areaM2 = p.areaM2 ?? 0.25;
  const temperatureK = p.temperatureK ?? 650;
  return {
    id: p.address,
    address: p.address,
    label: 'Hydrothermal vent',
    family: 'ground',
    seed: p.seed,
    areaM2,
    shape: { form: 'surface', normal: p.normal ?? [0, 0, 1] },
    surfaces: [{
      name: 'Superheated vent orifice thermal glow',
      mechanism: 'Kirchhoff thermal radiation of 650 K basalt/sulphide chimney orifice',
      areaShare: 1,
      temperatureK,
      optics: { form: 'substance', substanceId: 'basalt' },
      source: 'Van Dover et al. 1996, GRL 23, 2049 hydrothermal vent near-IR imaging',
      basis: 'measured',
    }],
    volumes: [{
      name: 'Hydrothermal plume water column',
      mechanism: 'Seawater absorption above vent orifice',
      thicknessM: p.thicknessM ?? 2.0,
      temperatureK: 277,
      attenuatesBelow: true,
      optics: { form: 'water-column', siltGM3: 4.0, source: 'Pope & Fry 1997 + hydrothermal sulphide particulate' },
      source: 'Van Dover et al. 1996',
    }],
    source: 'Van Dover et al. 1996, GRL 23, 2049',
  };
}

// source: Molten sulphur burning in air at ~550-630 K emits blue S2* (B3Sigma_u^- -> X3Sigma_g^-) band 380-460 nm (Pearse & Gaydon 1976, Identification of Molecular Spectra).
export function sulphurFlameEmitter(p: MatterGlowParams): EmitterRecord {
  const areaM2 = p.areaM2 ?? 1.0;
  const flameW = p.powerW ?? areaM2 * 45;
  return {
    id: p.address,
    address: p.address,
    label: 'Sulphur blue flame',
    family: 'fires',
    seed: p.seed,
    areaM2,
    shape: { form: 'sphere' },
    course: { form: 'flicker', periodS: 0.35, amplitude: 0.28, windSensitivity: 0.6 },
    surfaces: [{
      name: 'Molten sulphur pool thermal surface',
      mechanism: 'Planck infrared emission of ~560 K molten sulphur',
      areaShare: 1,
      temperatureK: p.temperatureK ?? 560,
      optics: { form: 'constant', reflectance: 0.12, source: 'Molten sulphur IR emissivity ~0.88' },
      shape: { form: 'surface', normal: p.normal ?? [0, 0, 1] },
      source: 'Kawah Ijen molten sulphur thermometry (550-630 K)',
    }],
    volumes: [{
      name: 'Excited S2* blue combustion plume',
      mechanism: 'Chemiluminescent S2* B-X blue-violet emission bands (380-460 nm)',
      thicknessM: p.thicknessM ?? 0.6,
      temperatureK: 620,
      optics: { form: 'clear-gas', source: 'Optically thin SO2/S2 volcanic gas flame' },
      excited: [
        line('S2* 405 nm blue band', 0.405, 0.045, 0.55 * flameW, 'Pearse & Gaydon 1976 S2 B-X system'),
        line('S2* 438 nm blue-violet band', 0.438, 0.045, 0.45 * flameW, 'Pearse & Gaydon 1976 S2 B-X system'),
      ],
      source: 'Pearse & Gaydon 1976',
    }],
    source: 'Pearse & Gaydon 1976',
  };
}

// source: Quartz triboluminescence / fractoluminescence (650 nm NBOHC + 450 nm oxygen-vacancy bands, ~1e-6 to 1e-4 W per impact, Chapman & Walton 1983 J. Appl. Phys. 54, 5961).
export function shockedStoneEmitter(p: MatterGlowParams & { readonly moment?: Moment }): EmitterRecord {
  const powerW = p.powerW ?? 5e-4;
  return {
    id: p.address,
    address: p.address,
    label: 'Shocked quartz fractoluminescence',
    family: 'ground',
    seed: p.seed,
    areaM2: p.areaM2 ?? 0.04,
    shape: { form: 'surface', normal: p.normal ?? [0, 0, 1] },
    surfaces: [{
      name: 'Shock-heated fracture surface',
      mechanism: 'Transient micro-fracture hot spots and SiO2 defect recombination',
      areaShare: 1,
      temperatureK: p.temperatureK ?? 950,
      optics: { form: 'substance', substanceId: 'quartz' },
      excited: [
        line('Quartz NBOHC 650 nm fracture band', 0.650, 0.06, 0.65 * powerW, 'Chapman & Walton 1983 J. Appl. Phys. 54, 5961'),
        line('Quartz 450 nm defect luminescence', 0.450, 0.08, 0.35 * powerW, 'Chapman & Walton 1983 J. Appl. Phys. 54, 5961'),
      ],
      source: 'Chapman & Walton 1983',
      basis: 'measured',
    }],
    source: 'Chapman & Walton 1983',
  };
}

// source: Mineral UV photoluminescence (calcite Mn2+ 610 nm, willemite Mn2+ 525 nm, fluorite Eu2+ 425 nm; quantum yield 0.05-0.35, Waychunas 2002 Rev. Mineral. Geochem. 48).
export function fluorescentMineralEmitter(
  p: MatterGlowParams & { readonly peakUm?: number; readonly quantumYield?: number },
): EmitterRecord {
  const areaM2 = p.areaM2 ?? 0.1;
  const uvWm2 = p.uvIrradianceWm2 ?? 10;
  const yieldShare = p.quantumYield ?? 0.12;
  const peakUm = p.peakUm ?? 0.525;
  const stokesRatio = 0.32 / Math.max(0.35, peakUm);
  const emittedW = areaM2 * uvWm2 * yieldShare * stokesRatio;
  return {
    id: p.address,
    address: p.address,
    label: 'UV-fluorescent mineral',
    family: 'ground',
    seed: p.seed,
    areaM2,
    shape: { form: 'surface', normal: p.normal ?? [0, 0, 1] },
    surfaces: [{
      name: 'Fluorescent mineral crystal surface',
      mechanism: 'UV-excited transition-metal / rare-earth photoluminescence with Stokes shift',
      areaShare: 1,
      temperatureK: p.temperatureK ?? 290,
      optics: { form: 'substance', substanceId: 'quartz' },
      excited: [line(`Mineral ${Math.round(peakUm * 1000)} nm fluorescence`, peakUm, 0.05, emittedW, 'Waychunas 2002 Rev. Mineral. Geochem. 48')],
      source: 'Waychunas 2002',
      basis: 'measured',
    }],
    source: 'Waychunas 2002',
  };
}

// source: Radioluminescence of irradiated water ice (385 nm OH/H2O* luminescence + beta Cherenkov, Quickenden et al. 1991 J. Chem. Phys. 95, 8843; Gudipati et al. 2020 Nature Astron. 4, 1138).
export function decayInIceEmitter(p: MatterGlowParams): EmitterRecord {
  const areaM2 = p.areaM2 ?? 1.0;
  const thicknessM = p.thicknessM ?? 0.5;
  const powerW = p.powerW ?? 2e-5 * areaM2;
  return {
    id: p.address,
    address: p.address,
    label: 'Radioluminescent ice',
    family: 'ground',
    seed: p.seed,
    areaM2,
    shape: { form: 'surface', normal: p.normal ?? [0, 0, 1] },
    surfaces: [{
      name: 'Cold ice thermal substrate',
      mechanism: 'Kirchhoff thermal emission of water ice',
      areaShare: 1,
      temperatureK: p.temperatureK ?? 120,
      optics: { form: 'substance', substanceId: 'clear ice' },
      source: 'Gudipati et al. 2020 Nature Astron. 4, 1138',
    }],
    volumes: [{
      name: 'Radiolytic glow in water ice',
      mechanism: 'Electron/decay-excited H2O* 385 nm band and Cherenkov continuum in clear ice',
      thicknessM,
      temperatureK: p.temperatureK ?? 120,
      optics: { form: 'constant-slab', kappaAbsPerM: 0.02, kappaScaPerM: 0.15, asymmetryG: 0.8, source: 'Clear glacial ice optics (Warren & Brandt 2008)' },
      excited: [
        line('Ice 385 nm radioluminescence band', 0.385, 0.08, 0.7 * powerW, 'Quickenden et al. 1991 J. Chem. Phys. 95, 8843'),
        { form: 'cerenkov', name: 'Beta-decay Cherenkov continuum in ice', refractiveIndex: 1.31, beta: 0.88, umLo: 0.30, umHi: 0.70, watts: 0.3 * powerW, basis: 'theory', source: 'Frank & Tamm 1937' },
      ],
      source: 'Quickenden et al. 1991 + Gudipati et al. 2020',
      basis: 'measured',
    }],
    source: 'Gudipati et al. 2020',
  };
}

// source: Frank & Tamm 1937 Cherenkov blue glow in pool-type nuclear reactor water (n = 1.334, relativistic Compton/beta electrons beta ~ 0.92; ~1e-4 of core thermal power escapes as optical Cherenkov).
export function reactorCerenkovEmitter(p: MatterGlowParams): EmitterRecord {
  const areaM2 = p.areaM2 ?? 4.0;
  const thicknessM = p.thicknessM ?? 3.0;
  const coreThermalW = p.powerW ?? 1e6;
  const cerenkovW = 1e-4 * coreThermalW;
  return {
    id: p.address,
    address: p.address,
    label: 'Reactor water Cherenkov glow',
    family: 'ships',
    seed: p.seed,
    areaM2,
    shape: { form: 'sphere' },
    volumes: [{
      name: 'Reactor pool Cherenkov radiation',
      mechanism: 'Superluminal electron Cherenkov continuum in water (n = 1.334, beta = 0.92)',
      thicknessM,
      temperatureK: p.temperatureK ?? 320,
      optics: { form: 'water-column', chlorophyllMgM3: 0, cdomPerM: 0, siltGM3: 0, source: 'Pope & Fry 1997 pure water' },
      excited: [{
        form: 'cerenkov',
        name: 'Water Cherenkov blue-violet continuum',
        refractiveIndex: 1.334,
        beta: 0.92,
        umLo: 0.25,
        umHi: 0.75,
        watts: cerenkovW,
        basis: 'theory',
        source: 'Frank & Tamm 1937 Cherenkov radiation law',
      }],
      source: 'Frank & Tamm 1937',
      basis: 'theory',
    }],
    source: 'Frank & Tamm 1937',
  };
}

export interface MadeGlowParams {
  readonly address: string;
  readonly powerW?: number;
  readonly areaM2?: number;
  readonly temperatureK?: number;
  readonly seed?: number;
  readonly axis?: Vec3;
  readonly halfAngleRad?: number;
  readonly shape?: EmitterShape;
}

// source: Beeswax/paraffin candle flame: ~40-80 W thermal, ~1850 K soot zone, ~0.04 W visible (~12.6 lm = 1 cd * 4pi), Hamins et al. 2005 NIST.
export function candleEmitter(p: MadeGlowParams): EmitterRecord {
  const areaM2 = p.areaM2 ?? 2.5e-4;
  return {
    id: p.address,
    address: p.address,
    label: 'Candle flame',
    family: 'fires',
    seed: p.seed,
    areaM2,
    shape: p.shape ?? { form: 'sphere' },
    course: { form: 'flicker', periodS: 0.22, amplitude: 0.14, windSensitivity: 1.5 },
    volumes: [{
      name: 'Incandescent candle soot flame',
      mechanism: 'Rayleigh-limit incandescent soot particles at 1850 K',
      thicknessM: 0.015,
      temperatureK: p.temperatureK ?? 1850,
      optics: { form: 'soot-power', tauV: 0.42, visibleSingleAlbedo: 0.2, source: 'Hamins et al. 2005 NIST candle radiation' },
      source: 'Hamins et al. 2005 NIST',
      basis: 'measured',
    }],
    source: 'Hamins et al. 2005 NIST',
  };
}

// source: Oil/kerosene wick lantern: ~200-350 W thermal, 2100 K wick flame inside glass chimney (Mills 2005 Science 308, 1263).
export function oilLanternEmitter(p: MadeGlowParams): EmitterRecord {
  return {
    id: p.address,
    address: p.address,
    label: 'Oil wick lantern',
    family: 'fires',
    seed: p.seed,
    areaM2: p.areaM2 ?? 1.2e-3,
    shape: p.shape ?? { form: 'sphere' },
    course: { form: 'flicker', periodS: 0.3, amplitude: 0.09, windSensitivity: 0.5 },
    volumes: [{
      name: 'Oil wick luminous flame',
      mechanism: 'Incandescent soot flame inside glass chimney',
      thicknessM: 0.025,
      temperatureK: p.temperatureK ?? 2100,
      optics: { form: 'soot-power', tauV: 0.55, visibleSingleAlbedo: 0.22, source: 'Mills 2005 Science 308, 1263' },
      source: 'Mills 2005',
      basis: 'measured',
    }],
    source: 'Mills 2005',
  };
}

// source: Blacksmith coal forge / pottery kiln: glowing coal bed / refractory interior (1350-1550 K) radiating through hearth/door aperture.
export function forgeOrKilnEmitter(p: MadeGlowParams & { readonly apertureHalfAngleRad?: number }): EmitterRecord {
  const areaM2 = p.areaM2 ?? 0.12;
  const tempK = p.temperatureK ?? 1450;
  return {
    id: p.address,
    address: p.address,
    label: 'Forge or kiln hearth',
    family: 'fires',
    seed: p.seed,
    areaM2,
    shape: p.shape ?? (p.apertureHalfAngleRad
      ? { form: 'aperture', axis: p.axis ?? [0, 0, 1], halfAngleRad: p.apertureHalfAngleRad, bipolar: false }
      : { form: 'surface', normal: p.axis ?? [0, 0, 1] }),
    course: { form: 'flicker', periodS: 0.5, amplitude: 0.08, windSensitivity: 0.4 },
    surfaces: [
      {
        name: 'Incandescent coal/refractory core',
        mechanism: 'High-emissivity cavity Planck thermal radiation',
        areaShare: 0.65,
        temperatureK: tempK,
        optics: { form: 'substance', substanceId: 'carbon' },
        source: 'Cavity emissivity of carbon/refractory kiln walls (Modest 2013)',
        basis: 'measured',
      },
      {
        name: 'Warm firebrick surround',
        mechanism: 'Conducted thermal glow of surrounding masonry',
        areaShare: 0.35,
        temperatureK: Math.max(450, tempK * 0.58),
        optics: { form: 'substance', substanceId: 'fired clay' },
        source: 'core/physics/matter/substances fired clay',
        basis: 'measured',
      },
    ],
    source: 'Modest 2013',
  };
}

// source: Lit building window or street lamp: warm continuum + Na-D 589 nm / LED 455 nm lines (Elvidge et al. 2010 Sensors 10, 3961).
export function litWindowOrStreetEmitter(
  p: MadeGlowParams & { readonly sodiumShare?: number; readonly ledShare?: number },
): EmitterRecord {
  const powerW = p.powerW ?? 120;
  const lampK = p.temperatureK ?? 2900;
  const naShare = p.sodiumShare ?? 0.12;
  const ledShare = p.ledShare ?? 0.08;
  const contShare = Math.max(0, 1 - naShare - ledShare);
  return {
    id: p.address,
    address: p.address,
    label: 'Window or street lamp',
    family: 'towns',
    seed: p.seed,
    areaM2: p.areaM2 ?? 1.5,
    shape: p.shape ?? (p.halfAngleRad
      ? { form: 'aperture', axis: p.axis ?? [0, 0, -1], halfAngleRad: p.halfAngleRad, bipolar: false }
      : { form: 'surface', normal: p.axis ?? [0, 0, 1] }),
    surfaces: contShare > 0
      ? [{
          name: 'Warm artificial lamp continuum',
          mechanism: 'Planck thermal/phosphor lamp continuum through window or diffuser',
          powerDrivenW: contShare * powerW,
          temperatureK: lampK,
          emissivityOverride: 1,
          optics: { form: 'substance', substanceId: 'window glass' },
          source: 'Elvidge et al. 2010, Sensors 10, 3961',
          basis: 'measured',
        }]
      : [],
    excitedGroups: [{
      name: 'Sodium and LED discharge peaks',
      mechanism: 'Na I 589.3 nm doublet and white-LED 455 nm InGaN blue pump peak',
      bands: [
        ...(naShare > 0 ? [line('Na I 589.3 nm lamp line', 0.5893, 0.015, naShare * powerW, 'Elvidge et al. 2010')] : []),
        ...(ledShare > 0 ? [line('LED 455 nm pump band', 0.455, 0.03, ledShare * powerW, 'Elvidge et al. 2010')] : []),
      ],
      basis: 'measured',
      source: 'Elvidge et al. 2010',
    }],
    source: 'Elvidge et al. 2010',
  };
}

// source: NIST Atomic Spectra Database Ne I strong red-orange discharge lines (585.2, 614.3, 640.2, 703.2 nm).
export function neonTubeEmitter(p: MadeGlowParams): EmitterRecord {
  const opticalW = p.powerW ?? 18;
  return {
    id: p.address,
    address: p.address,
    label: 'Neon gas-discharge tube',
    family: 'towns',
    seed: p.seed,
    areaM2: p.areaM2 ?? 0.08,
    shape: p.shape ?? { form: 'sphere' },
    volumes: [{
      name: 'Neon positive-column plasma',
      mechanism: 'Electron-impact excited Ne I 3p -> 3s red-orange discharge lines',
      thicknessM: 0.015,
      temperatureK: 330,
      optics: { form: 'clear-gas', source: 'Low-pressure neon discharge tube' },
      excited: [
        line('Ne I 585.2 nm yellow-orange line', 0.5852, 0.004, 0.14 * opticalW, 'NIST ASD Ne I'),
        line('Ne I 614.3 nm orange-red line', 0.6143, 0.004, 0.24 * opticalW, 'NIST ASD Ne I'),
        line('Ne I 640.2 nm red line', 0.6402, 0.004, 0.38 * opticalW, 'NIST ASD Ne I'),
        line('Ne I 703.2 nm deep red line', 0.7032, 0.004, 0.24 * opticalW, 'NIST ASD Ne I'),
      ],
      source: 'NIST ASD Ne I',
      basis: 'measured',
    }],
    source: 'NIST ASD Ne I',
  };
}

// source: Standard sRGB/BT.709 OLED/LCD screen primaries (~460 nm blue, ~532 nm green, ~625 nm red; CIE/ITU-R BT.709).
export function screenEmitter(p: MadeGlowParams & { readonly rgbShare?: readonly [number, number, number] }): EmitterRecord {
  const opticalW = p.powerW ?? 12;
  const [r, g, b] = p.rgbShare ?? [0.34, 0.36, 0.30];
  const sum = Math.max(1e-9, r + g + b);
  return {
    id: p.address,
    address: p.address,
    label: 'Emissive display screen',
    family: 'towns',
    seed: p.seed,
    areaM2: p.areaM2 ?? 0.2,
    shape: p.shape ?? { form: 'surface', normal: p.axis ?? [0, 0, 1] },
    surfaces: [{
      name: 'Display panel thermal substrate',
      mechanism: 'Warm panel infrared emission plus RGB electroluminescent subpixels',
      areaShare: 1,
      temperatureK: p.temperatureK ?? 312,
      optics: { form: 'substance', substanceId: 'window glass' },
      excited: [
        line('Display red primary 625 nm', 0.625, 0.035, (r / sum) * opticalW, 'ITU-R BT.709 OLED/LED primary'),
        line('Display green primary 532 nm', 0.532, 0.04, (g / sum) * opticalW, 'ITU-R BT.709 OLED/LED primary'),
        line('Display blue primary 460 nm', 0.460, 0.035, (b / sum) * opticalW, 'ITU-R BT.709 OLED/LED primary'),
      ],
      source: 'ITU-R BT.709 display emission',
      basis: 'measured',
    }],
    source: 'ITU-R BT.709',
  };
}

// source: Electric arc welding plasma (5500-6500 K + Fe I UV/blue lines) beside cooling molten steel weld bead (1750 K -> ambient, NIST ASD Fe I; ISO 4007).
export function weldingEmitter(p: MadeGlowParams & { readonly arcActive?: boolean; readonly weldAgeS?: number }): EmitterRecord {
  const areaM2 = p.areaM2 ?? 0.002;
  const arcActive = p.arcActive ?? true;
  const weldAgeS = p.weldAgeS ?? 0;
  // source: Newton cooling of a thin steel weld bead on heavy plate (~8 s cooling constant from 1750 K).
  const beadK = 300 + (1750 - 300) * Math.exp(-Math.max(0, weldAgeS) / 8);
  return {
    id: p.address,
    address: p.address,
    label: 'Welding arc and cooling weld bead',
    family: 'ships',
    seed: p.seed,
    areaM2,
    shape: p.shape ?? { form: 'surface', normal: p.axis ?? [0, 0, 1] },
    course: arcActive ? { form: 'flicker', periodS: 0.05, amplitude: 0.35 } : { form: 'steady' },
    surfaces: [
      {
        name: 'Cooling weld bead',
        mechanism: 'Incandescent molten/cooling steel bead Planck emission',
        areaShare: 0.25,
        temperatureK: beadK,
        optics: { form: 'substance', substanceId: 'steel' },
        source: 'core/physics/matter/substances steel + thermal cooling',
        basis: 'measured',
      },
      {
        name: 'Heat-affected steel zone',
        mechanism: 'Conducted thermal band around the weld seam',
        areaShare: 0.75,
        temperatureK: 300 + 0.45 * (beadK - 300),
        optics: { form: 'substance', substanceId: 'steel' },
        source: 'core/physics/matter/substances steel',
        basis: 'measured',
      },
    ],
    ...(arcActive && {
      volumes: [{
        name: 'Electric welding plasma arc',
        mechanism: '6000 K iron-vapour arc plasma continuum and Fe I UV/blue lines',
        areaM2: areaM2 * 0.05,
        thicknessM: 0.008,
        temperatureK: 6000,
        optics: { form: 'constant-slab', kappaAbsPerM: 40, kappaScaPerM: 2, source: 'Electric arc plasma optical depth' },
        excited: [
          line('Fe I 373 nm UV-violet welding line', 0.373, 0.02, 0.15 * (p.powerW ?? 2000), 'NIST ASD Fe I'),
          line('Fe I 438 nm blue welding line', 0.438, 0.02, 0.10 * (p.powerW ?? 2000), 'NIST ASD Fe I'),
        ],
        shape: { form: 'sphere' },
        source: 'NIST ASD Fe I + ISO 4007 welding arc spectroscopy',
        basis: 'measured',
      }],
    }),
    source: 'NIST ASD Fe I + core/physics/matter/substances steel',
  };
}

// source: Atmospheric re-entry bow shock (6000-8000 K air plasma + N2+/O I/ablation lines + 2100 K TPS heat shield; Sutton & Hartung 1990 JSR 27).
export function reentryPlasmaEmitter(p: MadeGlowParams): EmitterRecord {
  const areaM2 = p.areaM2 ?? 12;
  const shockW = p.powerW ?? 4e7;
  return {
    id: p.address,
    address: p.address,
    label: 'Atmospheric re-entry plasma',
    family: 'ships',
    seed: p.seed,
    areaM2,
    shape: p.shape ?? { form: 'surface', normal: p.axis ?? [0, 0, 1] },
    surfaces: [{
      name: 'Incandescent carbon-phenolic heat shield',
      mechanism: 'Ablating thermal protection surface at 2100 K',
      areaShare: 1,
      temperatureK: p.temperatureK ?? 2100,
      optics: { form: 'substance', substanceId: 'carbon' },
      source: 'Sutton & Hartung 1990 J. Spacecraft Rockets 27',
      basis: 'measured',
    }],
    volumes: [{
      name: 'Shock-heated re-entry air plasma',
      mechanism: '6500 K bow-shock continuum and N2+ / O I / CN excited bands',
      thicknessM: 0.25,
      temperatureK: 6500,
      optics: { form: 'constant-slab', kappaAbsPerM: 0.6, kappaScaPerM: 0.05, source: 'Shock-layer air plasma emissivity' },
      excited: [
        line('N2+ First Negative 391.4 nm shock band', 0.3914, 0.025, 0.02 * shockW, 'Sutton & Hartung 1990'),
        line('O I 777.4 nm shock plasma triplet', 0.7774, 0.015, 0.03 * shockW, 'Sutton & Hartung 1990'),
      ],
      shape: { form: 'sphere' },
      source: 'Sutton & Hartung 1990',
      basis: 'measured',
    }],
    source: 'Sutton & Hartung 1990',
  };
}

// source: Hot engine nozzle (patterned throat + skirt) with optional chemical/fusion/pion exhaust plume.
export function engineNozzleEmitter(
  p: MadeGlowParams & { readonly exhaustMode?: 'chemical' | 'fusion' | 'pion'; readonly thrustPowerW?: number },
): EmitterRecord {
  const areaM2 = p.areaM2 ?? 2.5;
  const throatK = p.temperatureK ?? 1650;
  const thrustW = p.thrustPowerW ?? p.powerW ?? 5e7;
  const axis = p.axis ?? [0, 0, -1];
  const mode = p.exhaustMode ?? 'chemical';
  const plumeGroups =
    mode === 'chemical'
      ? [{
          name: 'Chemical exhaust thermal plume',
          mechanism: '3100 K H2O/CO2/soot nozzle and afterburning exhaust plume',
          powerDrivenW: 0.08 * thrustW,
          temperatureK: 3100,
          emissivityOverride: 1,
          optics: { form: 'constant' as const, reflectance: 0, source: 'Sutton & Biblarz Rocket Propulsion Elements' },
          shape: { form: 'aperture' as const, axis, halfAngleRad: 0.45, bipolar: false },
          source: 'Sutton & Biblarz Rocket Propulsion Elements',
          basis: 'measured' as const,
        }]
      : [];
  const excitedGroups =
    mode === 'fusion'
      ? [{
          name: 'Magnetic-nozzle fusion plasma plume',
          mechanism: '2.5e7 K deuterium-helium3 bremsstrahlung exhaust cone',
          bands: [{ form: 'free-free' as const, name: 'Fusion bremsstrahlung', temperatureK: 2.5e7, watts: 0.04 * thrustW, basis: 'theory' as const, source: 'core/physics/light/gas/freefree.ts' }],
          shape: { form: 'aperture' as const, axis, halfAngleRad: 0.35, bipolar: false },
          temperatureK: 2.5e7,
          basis: 'theory' as const,
          source: 'core/physics/light/gas/freefree.ts',
        }]
      : mode === 'pion'
        ? [{
            name: 'Antimatter pion-decay gamma exhaust',
            mechanism: 'Proton-antiproton pi0 -> 2gamma ~135 MeV continuum and 511 keV line',
            bands: [
              { form: 'log-normal-ev' as const, name: 'pi0 gamma continuum', peakEv: 135e6, widthLn: 0.75, evLo: 5e6, evHi: 900e6, watts: 0.38 * thrustW, basis: 'theory' as const, source: 'Kelner et al. 2006' },
              { form: 'line' as const, name: 'Positron annihilation 511 keV line', nuCenterHz: E511 / H, sigmaHz: (E511 / H) * 2e-3, watts: 0.005 * thrustW, basis: 'theory' as const, source: 'core/physics/light/gas/lines.ts E511' },
            ],
            shape: { form: 'aperture' as const, axis, halfAngleRad: 0.5, bipolar: false },
            basis: 'theory' as const,
            source: 'Kelner et al. 2006 + E511',
          }]
        : [];
  return {
    id: p.address,
    address: p.address,
    label: 'Engine nozzle and exhaust',
    family: 'ships',
    seed: p.seed,
    areaM2,
    shape: { form: 'sphere' },
    surfaces: [
      {
        name: 'Incandescent nozzle throat',
        mechanism: 'Radiatively cooled metal nozzle throat thermal emission',
        areaShare: 0.3,
        temperatureK: throatK,
        optics: { form: 'substance', substanceId: 'steel' },
        source: 'Sutton & Biblarz Rocket Propulsion Elements',
        basis: 'measured',
      },
      {
        name: 'Nozzle bell expansion skirt',
        mechanism: 'Cooler expansion-bell thermal gradient',
        areaShare: 0.7,
        temperatureK: Math.max(400, throatK * 0.65),
        optics: { form: 'substance', substanceId: 'steel' },
        source: 'Sutton & Biblarz Rocket Propulsion Elements',
        basis: 'measured',
      },
      ...plumeGroups,
    ],
    excitedGroups,
    source: 'Sutton & Biblarz Rocket Propulsion Elements',
  };
}

// source: First-Law waste-heat radiator panels P = eps * sigma * A * T^4 (eps = 0.92 carbon/oxide).
export function radiatorEmitter(p: MadeGlowParams): EmitterRecord {
  const powerW = p.powerW ?? 5e5;
  const tempK = p.temperatureK ?? 620;
  return {
    id: p.address,
    address: p.address,
    label: 'Waste-heat radiator',
    family: 'ships',
    seed: p.seed,
    areaM2: p.areaM2 ?? 100,
    shape: p.shape ?? { form: 'sphere' },
    surfaces: [{
      name: 'Waste-heat radiator panels',
      mechanism: 'High-emissivity panels rejecting reactor or works waste heat',
      powerDrivenW: powerW,
      temperatureK: tempK,
      emissivityOverride: 0.92,
      optics: { form: 'substance', substanceId: 'carbon' },
      source: 'First-Law radiator balance P = epsilon * sigma * A * T^4',
      basis: 'theory',
    }],
    source: 'First-Law radiator balance',
  };
}

// source: Directed beam emitter (monochromatic laser/radar or collimated white searchlight cone).
export function directedBeamEmitter(
  p: MadeGlowParams & { readonly wavelengthUm?: number; readonly frequencyHz?: number },
): EmitterRecord {
  const powerW = p.powerW ?? 120;
  const axis = p.axis ?? [0, 0, 1];
  const halfAngleRad = p.halfAngleRad ?? 0.05;
  const nuCenterHz = p.frequencyHz ?? (p.wavelengthUm ? nuOfUm(p.wavelengthUm) : undefined);
  return {
    id: p.address,
    address: p.address,
    label: 'Directed beam',
    family: 'ships',
    seed: p.seed,
    areaM2: p.areaM2 ?? 0.05,
    shape: { form: 'aperture', axis, halfAngleRad, bipolar: false },
    surfaces: nuCenterHz === undefined
      ? [{
          name: 'Collimated white searchlight',
          mechanism: 'Collimated thermal/LED continuum beam',
          powerDrivenW: powerW,
          temperatureK: p.temperatureK ?? 5000,
          emissivityOverride: 1,
          optics: { form: 'constant', reflectance: 0, source: 'Collimated beam optics' },
          source: 'CIE Planck beam photometry',
          basis: 'measured',
        }]
      : [],
    excitedGroups: nuCenterHz !== undefined
      ? [{
          name: 'Coherent narrowband beam',
          mechanism: 'Coherent collimated electromagnetic beam',
          bands: [{ form: 'line', name: 'Directed narrowband carrier', nuCenterHz, sigmaHz: nuCenterHz * 1e-4, watts: powerW, basis: 'theory', source: 'Narrowband emitter law' }],
          basis: 'theory',
          source: 'Narrowband emitter law',
        }]
      : [],
    takesOptics: { form: 'substance', substanceId: 'window glass' },
    source: 'Collimated beam law',
  };
}

// source: Industrial works warm waste (cooling ponds, stacks, heat exchangers at 315-420 K, Oke 1982).
export function warmWasteEmitter(p: MadeGlowParams): EmitterRecord {
  return {
    id: p.address,
    address: p.address,
    label: 'Warm waste of works',
    family: 'towns',
    seed: p.seed,
    areaM2: p.areaM2 ?? 2500,
    shape: p.shape ?? { form: 'surface', normal: p.axis ?? [0, 0, 1] },
    surfaces: [{
      name: 'Industrial waste-heat rejection',
      mechanism: 'Low-grade mid-infrared thermal radiation from works and heat exchangers',
      powerDrivenW: p.powerW,
      areaShare: 1,
      temperatureK: p.temperatureK ?? 350,
      optics: { form: 'substance', substanceId: 'fired clay' },
      source: 'Oke 1982 urban/industrial heat balance',
      basis: 'theory',
    }],
    source: 'Oke 1982',
  };
}

// source: Brown dwarf substellar cooling photosphere (L/T/Y dwarf 500-2200 K Planck + K I 0.77 um / Na I 0.59 um pressure-broadened alkali bands, Burrows et al. 2001 RMP 73, 719).
export function brownDwarfEmitter(p: {
  readonly address: string;
  readonly radiusM: number;
  readonly temperatureK: number;
  readonly seed?: number;
}): EmitterRecord {
  const areaM2 = 4 * Math.PI * p.radiusM * p.radiusM;
  return {
    id: p.address,
    address: p.address,
    label: 'Brown dwarf',
    family: 'stars-and-corona',
    seed: p.seed,
    areaM2,
    shape: { form: 'sphere' },
    surfaces: [{
      name: 'Brown dwarf substellar photosphere',
      mechanism: 'Contracting degenerate-core thermal photosphere peaking in near/mid-infrared',
      areaShare: 1,
      temperatureK: p.temperatureK,
      optics: { form: 'two-band', visibleReflectance: 0.08, irEmissivity: 0.96, source: 'Burrows et al. 2001 RMP 73, 719' },
      source: 'Burrows et al. 2001, Rev. Mod. Phys. 73, 719',
      basis: 'theory',
    }],
    source: 'Burrows et al. 2001',
  };
}

// source: Hot giant planet nightside thermal glow (1000-2200 K advected atmospheric heat radiating over the night hemisphere, Knutson et al. 2007 Nature 447, 183).
export function hotGiantNightsideEmitter(p: {
  readonly address: string;
  readonly radiusM: number;
  readonly nightTemperatureK: number;
  readonly sunDir?: Vec3;
  readonly seed?: number;
}): EmitterRecord {
  const hemisphereAreaM2 = 2 * Math.PI * p.radiusM * p.radiusM;
  return {
    id: p.address,
    address: p.address,
    label: 'Hot giant nightside',
    family: 'worlds-day-night',
    seed: p.seed,
    areaM2: hemisphereAreaM2,
    shape: { form: 'shaded-hemisphere', sunDir: p.sunDir ?? [1, 0, 0] },
    surfaces: [{
      name: 'Hot giant nightside cloud-deck glow',
      mechanism: 'Advected heat and internal flux radiating through hot giant nightside atmosphere',
      areaShare: 1,
      temperatureK: p.nightTemperatureK,
      optics: { form: 'two-band', visibleReflectance: 0.12, irEmissivity: 0.97, source: 'Knutson et al. 2007 Nature 447, 183' },
      source: 'Knutson et al. 2007, Nature 447, 183',
      basis: 'measured',
    }],
    source: 'Knutson et al. 2007',
  };
}

// source: Cocconi & Morrison 1959 1420 MHz hydrogen-line narrowband beacon.
export function radioBeaconBand(watts: number) {
  return {
    form: 'line' as const,
    name: 'Directed 1420 MHz beacon',
    nuCenterHz: H21.nu,
    sigmaHz: 1e3,
    watts,
    basis: 'theory' as const,
    source: 'Cocconi & Morrison 1959, Nature 184, 844',
  };
}
