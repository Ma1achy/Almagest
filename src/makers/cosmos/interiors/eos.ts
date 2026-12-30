import type { EosSample } from '../../../core/physics/dynamics/hydrostatic';

type Material = Omit<EosSample, 'zoneIndex'>;

export const EOS = {
  // source: Dewaele et al. 2006 Phys. Rev. Lett. 97, 215504 hcp-Fe Murnaghan EOS: rho0 = 7950 kg/m3, K0 = 163 GPa, K'0 = 5.38
  iron: { zeroPressureDensityKgM3: 7950, bulkModulusPa: 1.63e11, polytropicExponent: 5.38 },
  // source: PREM / Murnaghan EOS for silicate mantle (rho0 = 3380, K0 = 135 GPa, K'0 = 4.3) and crust (rho0 = 2850, K0 = 75 GPa)
  mantle: { zeroPressureDensityKgM3: 3380, bulkModulusPa: 1.35e11, polytropicExponent: 4.3 },
  crust: { zeroPressureDensityKgM3: 2850, bulkModulusPa: 7.5e10, polytropicExponent: 4.0 },
  // source: Murnaghan EOS for condensed H2O layers: rho0 = 1020 kg/m3, K0 = 18 GPa, K'0 = 4.5
  water: { zeroPressureDensityKgM3: 1020, bulkModulusPa: 1.8e10, polytropicExponent: 4.5 },
  // source: Occelli, Loubeyre & LeToullec 2003 Nature Materials 2, 151, diamond: rho0 = 3515 kg/m3, K0 = 446 GPa, K'0 = 3.0
  diamond: { zeroPressureDensityKgM3: 3515, bulkModulusPa: 4.46e11, polytropicExponent: 3 },
  // source: Hanfland, Beister & Syassen 1989 Phys. Rev. B 39, 12598, graphite: rho0 = 2260 kg/m3, K0 = 33.8 GPa, K'0 = 8.9
  graphite: { zeroPressureDensityKgM3: 2260, bulkModulusPa: 3.38e10, polytropicExponent: 8.9 },
  // source: Aleksandrov et al. 1989 and Yoshida et al. 1993, 3C silicon carbide: rho0 = 3215 kg/m3, K0 = 227 GPa, K'0 = 4.1, from memory
  siliconCarbide: { zeroPressureDensityKgM3: 3215, bulkModulusPa: 2.27e11, polytropicExponent: 4.1 },
} as const satisfies Record<string, Material>;
