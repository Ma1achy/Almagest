import type { VolumeShelf } from '../../picture/volume-shelf';
import type { LuminousSpace } from '../scene/radiance';

const NO_ROWS = new Float32Array(0);
const nameOf = (base: string) => 'regions/' + base;

export function withoutRows(spaces: readonly LuminousSpace[], shelf: VolumeShelf): LuminousSpace[] {
  return spaces.map(space => {
    const { light } = space;
    if (!light?.regions.base || !light.regions.rows.length) return space;
    shelf.hold({ key: nameOf(light.regions.base), revision: 0, data: light.regions.rows });
    return { ...space, light: { ...light, regions: { ...light.regions, rows: NO_ROWS } } };
  });
}

export function withRows(space: LuminousSpace, shelf: VolumeShelf): LuminousSpace {
  const { light } = space, rows = light?.regions.base && !light.regions.rows.length ? shelf.get(nameOf(light.regions.base))?.data : undefined;
  return light && rows ? { ...space, light: { ...light, regions: { ...light.regions, rows } } } : space;
}
