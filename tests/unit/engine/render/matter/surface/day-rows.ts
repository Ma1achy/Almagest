import { packSunlight } from '../../../../../../src/engine/render/matter/surface/sunlight';
import type { Daylight } from '../../../../../../src/makers/shared/light/sources/daylight';

const BARE: Daylight = { radiusM: 1, scaleM: 1, angles: 0, lamps: [], occluders: [] };
const airless = new Float32Array(0);
export const lampAt = (positionM: readonly number[], radiusM: number, flux = 1): Daylight['lamps'][number] =>
  ({ disc: { id: 'lamp', positionM: [positionM[0]!, positionM[1]!, positionM[2]!], radiusM }, fluxNmgy: [flux, flux, flux], air: airless });
/** The daylight of these bodies as the page lays it for the chip, so that `atmosphere(i)` of shaft.wgsl reads the i-th of them. */
export const dayRows = (...skies: readonly Partial<Daylight>[]): Float32Array<ArrayBuffer> => packSunlight(
  skies.map((sky, index) => ({ batch: { address: 'body ' + index, frame: 0, names: [], firstPage: 0, pages: 0, vertices: 0, ranges: [] }, sky: { ...BARE, ...sky }, index, rows: [], age: 0 })),
  skies.length, { exposure: 1 }, Object.assign(() => 0, { inspect() {} }));
