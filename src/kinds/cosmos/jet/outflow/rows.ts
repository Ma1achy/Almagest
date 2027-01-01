import { across, cross, unit, type Vector3 } from '../../../../core/math/vec';
import { draw } from '../../../../core/random/chain';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { grainOptics } from '../../../../core/physics/light/dust/grain';
import { linesSeen } from '../../../../core/physics/light/emission/seen-lines';
import type { NamedRows } from '../../../../engine/render/picture/named-rows';
import type { VolumeBlock } from '../../../../engine/render/picture/volume-store';
import type { Outflow } from '../../../../engine/simulate/worlds/scene';
import { FLOW_SPECTRA } from '../../../../makers/cosmos/galaxy/physics/gas/flow/spectra';
import { phase, rate, type Moment } from '../../../../universe/time/clock';
import type { FlowBricks } from './bricks';

const LIGHT = 5, TABLES = 8, MOST_LEVELS = 8, DRIFT = TABLES + MOST_LEVELS / 4;
export const OUTFLOW_CONSTANTS = [`const OUTFLOW_LIGHT: u32 = ${LIGHT}u;`, `const OUTFLOW_TABLES: u32 = ${TABLES}u;`, `const OUTFLOW_DRIFT: u32 = ${DRIFT}u;`].join('\n');

// source: makers/cosmos/jets/march.ts marchYsoBands, the axes of a stored flow about its star
export function flowAxes({ axis, seed }: Pick<Outflow, 'axis' | 'seed'>): readonly [Vector3, Vector3, Vector3] {
  const along = unit(axis as Vector3), y = across(along), z = cross(along, y), roll = 2 * Math.PI * draw(seed, 'yso.flow.roll'), c = Math.cos(roll), s = Math.sin(roll);
  const side = y.map((v, i) => c * v + s * z[i]!) as Vector3;
  return [along, side, cross(along, side)];
}

// source: OURS, a flow is followed for a tenth of a lobe, some gaps between its knots, and passes into itself a tenth farther back by halves of that time, so that it goes on for ever and never jumps
const FOLLOWED = .1;
export function driftAt({ speedMs, lengthUnit, unitM }: Pick<Outflow, 'speedMs' | 'lengthUnit' | 'unitM'>, moment: Moment): readonly [firstShare: number, secondShare: number, weight: number] {
  if (!speedMs) return [0, 0, 1];
  const wayM = FOLLOWED * lengthUnit * unitM / 2, turn = phase(moment, rate(wayM / speedMs));
  return [FOLLOWED * turn / 2, FOLLOWED * ((turn + .5) % 1) / 2, 1 - Math.abs(2 * turn - 1)];
}

export function flowRows(flow: Outflow, { header, tables, bricks }: FlowBricks, block: VolumeBlock, centre: Vector3, unitM: number, bands: Bands, moment: Moment = 0n): Pick<NamedRows, 'data' | 'points' | 'light'> {
  const out = new Float32Array(4 * (DRIFT + 1)), words = new Uint32Array(out.buffer), cellM = flow.lengthUnit * unitM / header.dims[0];
  flowAxes(flow).forEach((axis, i) => { out.set([...axis, header.star[i]!], 4 * i); });
  out.set([...centre, cellM], 12);
  out.set([...header.dims, header.decades], 16);
  FLOW_SPECTRA[header.spectrum].forEach((lines, group) => {
    // source: Rybicki and Lightman 1.4, thin gas that shines evenly to all sides
    const wattsPerM2 = flow.lineLuminosityW * header.lines[group]! * header.share[group]! / cellM ** 2 / (4 * Math.PI);
    out.set(linesSeen(bands, lines.map(([um, share]) => [um, share * Math.exp(-flow.veiledTauV * grainOptics(um, 3.1).k)] as const), wattsPerM2), 4 * (LIGHT + group));
  });
  const [first, second, weight] = driftAt(flow, moment);
  out.set([first * header.dims[0], second * header.dims[0], weight], 4 * DRIFT);
  words[4 * LIGHT + 3] = bricks;
  words[4 * LIGHT + 7] = tables.length;
  words.set(tables, 4 * TABLES);
  return { data: out, points: [{ word: 4 * LIGHT + 11, key: block.key }], light: [LIGHT, LIGHT + 1, LIGHT + 2] };
}
