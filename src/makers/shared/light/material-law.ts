import { normalShare } from '../../../core/physics/light/front.twin';
import { EV, H, evOfNu, umOfNu, type Basis } from '../../../core/physics/light/spectrum/domain';
import { SPECTRA, sample, type Material } from '../../land/surfaces/materials';
import { kleinNishina, pairOnAtom } from '../../../core/physics/light/spectrum/opacity';
import { STEFAN_BOLTZMANN_W_M2_K4, planckRadianceSiWPerM2SrHz } from '../../../core/physics/light/spectrum/bands';

export type SurfaceMaterialId = Material | 'iron-metal' | 'aluminium-metal' | 'gold-metal';

// source: DC electrical conductivities sigma_DC (S/m) at 293 K, CRC Handbook of Chemistry and Physics; converted to electrostatic s^-1 via 1/(4*pi*eps0) -> eps0 = 8.8541878128e-12 F/m.
const EPS0_F_M = 8.8541878128e-12;
const METAL_CONDUCTIVITY_S_M: Readonly<Record<'iron-metal' | 'aluminium-metal' | 'gold-metal', number>> = {
  'iron-metal': 1.0e7,
  'aluminium-metal': 3.77e7,
  'gold-metal': 4.42e7,
};

const METAL_VISIBLE_REFLECTANCE: Readonly<
  Record<'iron-metal' | 'aluminium-metal' | 'gold-metal', readonly [number, number, number]>
> = {
  'iron-metal': [0.54, 0.57, 0.60],
  'aluminium-metal': [0.91, 0.92, 0.90],
  'gold-metal': [0.38, 0.76, 0.93],
};

function isMetal(material: SurfaceMaterialId): material is 'iron-metal' | 'aluminium-metal' | 'gold-metal' {
  return material === 'iron-metal' || material === 'aluminium-metal' || material === 'gold-metal';
}

// source: Ulaby, Moore & Fung 1982, Microwave Remote Sensing Vol. II, real relative permittivity at centimetre-to-metre waves.
function radioPermittivity(material: Material, wetness: number): number {
  const wet = Math.min(1, Math.max(0, wetness));
  const dry =
    material === 'snow' || material === 'oldSnow'
      ? 1.7
      : material === 'blueIce' || material === 'seaIce' || material === 'oldIce' || material === 'co2Ice'
        ? 3.15
        : material === 'basalt' || material === 'granite' || material === 'lavaRock' || material === 'limestone'
          ? 7.2
          : material === 'grass' || material === 'forest'
            ? 12.0
            : 4.4;
  return dry + wet * 24.0;
}

// source: Thermal-infrared (8-25 um) reststrahlen reflectance of natural surfaces (Salisbury & D'Aria 1992, RSE 42, 83).
function thermalIrReflectance(material: Material): number {
  if (
    material === 'snow' ||
    material === 'oldSnow' ||
    material === 'blueIce' ||
    material === 'seaIce' ||
    material === 'oldIce' ||
    material === 'grass' ||
    material === 'forest'
  ) {
    return 0.02;
  }
  if (material === 'sand' || material === 'granite' || material === 'salt') return 0.08;
  return 0.05;
}

// source: Born & Wolf 1999 sec. 14.2 Hagen-Rubens metal reflectance R = 1 - 2*sqrt(2*eps0*omega/sigma) in IR/radio, joined to handbook optical R and Kramers X-ray photoelectric edge.
function metalReflectanceAtNu(
  metal: 'iron-metal' | 'aluminium-metal' | 'gold-metal',
  nuHz: number,
): { readonly reflectance: number; readonly basis: Basis } {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  if (eV > 30) {
    const zEff = metal === 'gold-metal' ? 79 : metal === 'iron-metal' ? 26 : 13;
    const keV = eV / 1e3;
    // source: Kramers photoelectric cross-section ~ 2e-22 * (Z/10)^4 * (keV)^-3 cm^2 per atom vs Z * Klein-Nishina Compton scatter.
    const sigmaPe = 2e-22 * (zEff / 10) ** 4 * Math.max(keV, 0.05) ** -3;
    const sigmaKn = zEff * kleinNishina(eV);
    const sigmaPair = eV > 1.022e6 ? (zEff * zEff) * pairOnAtom(eV, 'H') : 0;
    const singleAlbedo = sigmaKn / (sigmaPe + sigmaKn + sigmaPair + 1e-35);
    return { reflectance: 0.28 * singleAlbedo, basis: 'theory' };
  }
  if (um < 0.35) {
    const [b] = METAL_VISIBLE_REFLECTANCE[metal];
    const drop = Math.max(0.04, b * (um / 0.35) ** 1.2);
    return { reflectance: drop, basis: 'extrapolated' };
  }
  const [bVis, gVis, rVis] = METAL_VISIBLE_REFLECTANCE[metal];
  if (um <= 1.2) {
    const t = Math.min(1, Math.max(0, (um - 0.42) / 0.35));
    const vis = um < 0.55 ? bVis + ((gVis - bVis) * Math.max(0, um - 0.42)) / 0.13 : gVis + (rVis - gVis) * t;
    return { reflectance: Math.min(0.99, Math.max(0.05, vis)), basis: 'extrapolated' };
  }
  const sigma = METAL_CONDUCTIVITY_S_M[metal];
  const omega = 2 * Math.PI * nuHz;
  const delta = Math.sqrt((2 * EPS0_F_M * omega) / sigma);
  const hagenRubens = Math.max(rVis, 1 - 2 * delta / (1 + 2 * delta));
  return { reflectance: Math.min(0.9999, hagenRubens), basis: 'theory' };
}

export function surfaceReflectanceAtNu(
  material: SurfaceMaterialId,
  nuHz: number,
  wetness = 0,
  roughness = 0.3,
): { readonly reflectance: number; readonly basis: Basis } {
  if (isMetal(material)) return metalReflectanceAtNu(material, nuHz);
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  const wet = Math.min(1, Math.max(0, wetness));
  const rough = Math.min(1, Math.max(0, roughness));

  if (eV >= 13.6) {
    // source: Silicate/ice bulk Compton back-scatter albedo vs Bethell & Bergin 2011 photoelectric absorption (Z_eff ~ 10 for rock, 7.4 for ice).
    const icy =
      material === 'snow' ||
      material === 'oldSnow' ||
      material === 'blueIce' ||
      material === 'seaIce' ||
      material === 'oldIce';
    const zEff = icy ? 7.4 : 10.5;
    const keV = Math.max(0.0136, eV / 1e3);
    const sigmaPe = 2.4e-22 * (zEff / 10) ** 4 * keV ** -3;
    const sigmaKn = zEff * kleinNishina(eV);
    const sigmaPair = eV > 1.022e6 ? (zEff * zEff) * pairOnAtom(eV, 'H') : 0;
    const omega = sigmaKn / (sigmaPe + sigmaKn + sigmaPair + 1e-35);
    return { reflectance: Math.min(0.35, 0.25 * omega), basis: 'theory' };
  }

  const row = SPECTRA[material];
  if (um < 0.35) {
    const r0 = row[0]!;
    // source: UV charge-transfer drop from 0.35 um toward 0.0912 um (Hapke 2012, Theory of Reflectance and Emittance Spectroscopy).
    const f = Math.max(0, (um - 0.0912) / (0.35 - 0.0912));
    return { reflectance: Math.max(0.015, r0 * (0.25 + 0.75 * f)), basis: 'extrapolated' };
  }

  if (um <= 2.2) {
    const dryR = sample(row, um);
    // source: Lekner & Dorf 1988 internal-reflection darkening of wet porous ground (n_water = 1.33).
    const wetR = dryR / (1.33 ** 2 * (1 - dryR) + dryR);
    return { reflectance: dryR * (1 - wet) + wetR * wet, basis: 'extrapolated' };
  }

  const r22 = sample(row, 2.2);
  const rIr = thermalIrReflectance(material) * (1 - 0.5 * wet) + 0.02 * wet;
  if (um <= 8.0) {
    const f = Math.log(um / 2.2) / Math.log(8.0 / 2.2);
    return { reflectance: r22 * (1 - f) + rIr * f, basis: 'extrapolated' };
  }

  const epsR = radioPermittivity(material, wet);
  const nRadio = Math.sqrt(epsR);
  const fresnelRadio = normalShare(nRadio);
  const roughDamp = 1 - 0.25 * rough;
  const rRadio = Math.min(0.75, Math.max(0.02, fresnelRadio * roughDamp));

  if (um <= 250) {
    return { reflectance: rIr, basis: 'extrapolated' };
  }
  if (um <= 2000) {
    const f = Math.log(um / 250) / Math.log(2000 / 250);
    return { reflectance: rIr * (1 - f) + rRadio * f, basis: 'theory' };
  }
  return { reflectance: rRadio, basis: 'theory' };
}

export function starSpectralShapePerHz(nuHz: number, starTemperatureK: number): number {
  if (!(starTemperatureK > 0)) return 0;
  const exitance = Math.PI * planckRadianceSiWPerM2SrHz(nuHz, starTemperatureK);
  const total = STEFAN_BOLTZMANN_W_M2_K4 * starTemperatureK ** 4;
  return total > 0 ? exitance / total : 0;
}

export function photonEnergyEv(nuHz: number): number {
  return (H * nuHz) / EV;
}
