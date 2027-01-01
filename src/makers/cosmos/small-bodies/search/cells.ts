import { log2, two } from '../../../../core/math/det';
import type { Orbit } from '../../../../universe/systems/record';

export interface OrbitalCells {
  readonly count: number;
  railAt(index: number, radialCell: number, radialCells: number): Orbit;
  withinSector(index: number): number;
}

export function sizeBand(cells: OrbitalCells, index: number) {
  const power = Math.floor(log2(index + 1));
  const lower = two(power);
  const exponent = lower > index + 1 ? power - 1 : power;
  const capacity = two(exponent);
  const first = capacity - 1;
  const count = Math.min(capacity, cells.count - first);
  const radialCells = two(Math.floor(exponent / 2));
  return { first, count, radialCells, sectors: capacity / radialCells };
}

export type SizeBand = ReturnType<typeof sizeBand>;

export function orbitalRail(cells: OrbitalCells, band: SizeBand, radialCell: number) {
  const first = band.first + radialCell;
  const occupiedSectors = Math.ceil((band.count - radialCell) / band.radialCells);
  return { first, occupiedSectors, orbit: cells.railAt(first, radialCell, band.radialCells) };
}

export const phaseInSector = (cells: OrbitalCells, orbit: Pick<Orbit, 'phase'>, index: number, sector: number, sectors: number) =>
  orbit.phase + (sector + cells.withinSector(index)) / sectors;

export function memberOrbit(cells: OrbitalCells, index: number): Orbit {
  const band = sizeBand(cells, index);
  const offset = index - band.first;
  const { orbit } = orbitalRail(cells, band, offset % band.radialCells);
  return { ...orbit, phase: phaseInSector(cells, orbit, index, Math.floor(offset / band.radialCells), band.sectors) };
}
