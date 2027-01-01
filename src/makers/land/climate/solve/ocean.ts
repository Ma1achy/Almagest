import { fresnel } from '../../../../core/physics/light/fresnel.twin';
import { planckUm } from '../../../../core/physics/light/planck';
import { roughInterfaceReflectance } from '../../../../core/physics/light/within/rough-interface';
import { exitanceWm2 } from '../../../../core/physics/light/stellar';
import { pile } from '../../../../core/physics/matter/substances/pile';
import { makeSea, WATER, waterOptics } from '../../surfaces/sea';
import type { ClimateSky } from '../../../../universe/systems/air/climate/sky';

const ANGLES = 128;
const WINDS = 48;
const WIND_STEP_MS = 0.5;

function makeInterfaceTable(): Float32Array {
  const table = new Float32Array((WINDS + 1) * (ANGLES + 1));
  for (let wind = 0; wind <= WINDS; wind++) {
    const slope = wind === 0 ? 0 : makeSea(wind * WIND_STEP_MS, WATER).mss;
    for (let angle = 0; angle <= ANGLES; angle++) {
      table[wind * (ANGLES + 1) + angle] = roughInterfaceReflectance(angle / ANGLES, WATER.n, slope, 24, 32);
    }
  }
  return table;
}

let interfaceTable: Float32Array | undefined;

export function oceanInterfaceReflectance(cosine: number, windMS: number): number {
  if (windMS === 0) return fresnel(cosine, WATER.n);
  const table = interfaceTable ??= makeInterfaceTable();
  const angle = cosine * ANGLES;
  const wind = Math.min(windMS / WIND_STEP_MS, WINDS);
  const left = Math.min(Math.floor(angle), ANGLES - 1);
  const below = Math.min(Math.floor(wind), WINDS - 1);
  const along = angle - left;
  const up = wind - below;
  const row = below * (ANGLES + 1) + left;
  const next = row + ANGLES + 1;
  return (table[row]! * (1 - along) + table[row + 1]! * along) * (1 - up)
    + (table[next]! * (1 - along) + table[next + 1]! * along) * up;
}

// source: Pope & Fry (1997), pure-water absorption in the visible range tabulated in surfaces/sea; Kubelka–Munk optically deep column.
export function oceanColumnReflectance(sky: ClimateSky): number {
  let reflected = 0;
  let incident = 0;
  for (const sun of sky.suns) {
    const radiance = exitanceWm2(sun.teffK) / Math.PI;
    if (radiance <= 0) continue;
    let returned = 0;
    const stepUm = 0.01;
    for (let band = 0; band < 35; band++) {
      const wavelengthUm = 0.4 + (band + 0.5) * stepUm;
      const { a, bb } = waterOptics(wavelengthUm, 0);
      returned += planckUm(wavelengthUm, sun.teffK) * stepUm * pile(1 + a / bb);
    }
    reflected += sun.fluxWm2 * returned / radiance;
    incident += sun.fluxWm2;
  }
  return incident > 0 ? reflected / incident : 0;
}

const internalReflection = Array.from({ length: 128 }, (_, band) => {
  const cosine = (band + 0.5) / 128;
  return 2 * cosine * fresnel(cosine, 1 / WATER.n) / 128;
}).reduce((sum, value) => sum + value, 0);

// source: adding-method sum of incoherent internal reflections at the water–air interface.
export function oceanReflectance(cosine: number, windMS: number, columnReflectance: number): number {
  const interfaceReflectance = oceanInterfaceReflectance(cosine, windMS);
  return interfaceReflectance + (1 - interfaceReflectance) * columnReflectance
    * (1 - internalReflection) / (1 - internalReflection * columnReflectance);
}
