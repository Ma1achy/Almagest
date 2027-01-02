import { makerRequest } from '../../../../core/loading/maker-request';
import { failed, succeeded, type Result } from '../../../../core/result';
import { FINE, type Grown } from '../columns/pages';
import { ACROSS, INNER, RIM, cut, reaches, type Source, type WeatherFault } from '../columns/windows';
import { readStorms, type Core } from '../core';
import type { SheetAt } from '../march/sky';
import { LAND_FIELDS, type WeatherGlobe } from './globe';
import type { SkyInputs } from './inputs';
import { words } from './maker';

type Grids = Pick<SkyInputs, 'fine' | 'land' | 'fineWide' | 'landWide' | 'hours' | 'radiusKm' | 'storms'>;

export function grids(core: Core, globe: WeatherGlobe, hours: number, fineWide: number): Result<Grids, WeatherFault> {
  const landWide = globe.history[0]!;
  const made = makerRequest(core.fine(), 'the weather fields for the cloud pages');
  if (!made.ok) return failed({ kind: 'weather', cause: made.error });
  const fine = words(core);
  if (fine.length !== fineWide ** 2 / 2 * FINE || globe.land.length !== landWide ** 2 / 2 * LAND_FIELDS) {
    return failed({ kind: 'weather', cause: 'The weather grid and land must have their declared widths.' });
  }
  const storms = makerRequest(core.storms(), 'the cyclones over the cloud pages');
  if (!storms.ok) return failed({ kind: 'weather', cause: storms.error });
  return succeeded({ fine, land: globe.land.slice(), fineWide, landWide, hours, radiusKm: globe.radiusM / 1000, storms: readStorms(words(core)) });
}

function stormWindow(core: Core, sheet: SheetAt, x: number, y: number, across: number) {
  const made = makerRequest(core.stormy(...sheet.c, sheet.half, sheet.size, x, y, across), 'the cyclone fields of a window');
  return made.ok ? succeeded({ cyclones: words(core) }) : failed({ kind: 'weather', cause: made.error });
}

export function* cycloneWindows(core: Core, fields: Grids, sheets: readonly SheetAt[]) {
  const windows: SkyInputs['windows'][number][] = [];
  for (const [page, sheet] of sheets.entries()) {
    for (let y = -RIM; y < sheet.size - RIM; y += INNER) for (let x = -RIM; x < sheet.size - RIM; x += INNER) {
      if (!fields.storms.some(storm => reaches(storm, sheet, fields.radiusKm, x, y))) continue;
      const window = stormWindow(core, sheet, x, y, ACROSS);
      if (!window.ok) return window;
      windows.push({ page, x, y, ...window.value });
      yield;
    }
  }
  return succeeded(windows);
}

function fromGrids({ fine, land, ...fields }: Grids, stormy: Source['stormy'], grown?: Grown): Source {
  return { ...fields, ...grown && { grown }, stormy,
    async cut(f, l) {
      return succeeded({ fine: cut(fine, fields.fineWide, FINE, FINE, f), land: cut(land, fields.landWide, LAND_FIELDS, 2, l) });
    },
  };
}

export function fromHand(input: SkyInputs): Source {
  return fromGrids(input, async (sheet, x, y) => {
    const page = input.sheets.indexOf(sheet);
    const window = input.windows.find(w => w.page === page && w.x === x && w.y === y);
    return window ? succeeded(window) : failed({ kind: 'weather', cause: 'Missing cyclone window ' + [page, x, y].join('/') });
  }, input.grown);
}

export function columnFields(core: Core, globe: WeatherGlobe, hours: number, fineWide: number, grown?: Grown): Result<Source, WeatherFault> {
  const fields = grids(core, globe, hours, fineWide);
  return fields.ok ? succeeded(fromGrids(fields.value, async (...args) => stormWindow(core, ...args), grown)) : fields;
}
