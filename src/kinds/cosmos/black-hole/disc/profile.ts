import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import { makeTables, type HoleDisc } from '../index';
import { HEAD, RADII, ROW } from '../../../../engine/render/volume/holes/rows';

export interface Annulus { readonly radiusM: number; readonly heightM: number; readonly temperatureK: number }

export async function profileOf(disc: HoleDisc, gravityRadiusM: number): Promise<Answer<Annulus[]>> {
  const made = await makeTables(disc);
  if (!made.ok) return failed({ kind: 'not-loaded', face: 'hole-records', why: made.error.message });
  const rows = made.value.rows();
  made.value.free();
  const start = rows[HEAD.indexOf('lr0')]!, step = rows[HEAD.indexOf('dlr')]!;
  const stride = 4 * (ROW.clocks - ROW.radius) / RADII;
  const annuli: Annulus[] = [];
  for (let i = 0; i < RADII; i++) {
    const radiusRg = Math.exp(start + i * step);
    if (radiusRg < rows[HEAD.indexOf('ri')]! || radiusRg > disc.outerRg) continue;
    const base = ROW.radius * 4 + i * stride;
    annuli.push({ radiusM: radiusRg * gravityRadiusM, heightM: Math.exp(rows[base + 1]!) * gravityRadiusM, temperatureK: Math.exp(rows[base]!) });
  }
  return succeeded(annuli);
}
