import {it, expect} from 'vitest';
import {filmDevice, presetDocuments, type FilmId} from '../../../../src/engine/film/device';
import {filmParameters} from '../../../../src/engine/film/parameters';
import {catalogue, check, item, normaliseFilm, rigId, rigOf, swap, valid} from '../../../../src/engine/film/rig';

it('round-trips every named device through its four stages', () => {
  for (const {id} of presetDocuments) {
    const rig = rigOf(id as FilmId);
    expect(rigId(rig), id).toBe(id);
    expect(check(rig).filter(i => !i.note), id).toEqual([]);
  }
});

it('composes a new rig through the same compiler', () => {
  const {id, blocked} = swap(rigOf('trix'), 'lens', 'prime1000');
  expect(blocked).toEqual([]);
  expect(id).toBe('rig:prime1000.ae1.trix.scan');
  const device = filmDevice(id);
  expect(device.lens.focalMm).toBe(1000);
  expect(device.stock.id).toBe('trix');
  expect(filmParameters({id, cdPerUnit: 1e-4, skyCd: 1e-3, seconds: 1, fNumber: 10, automatic: false,
    tracking: true, crop: 1, frame: 3}, 64, 48)).toHaveLength(4096);
  // Swapping back lands on the named device, not a composed copy.
  expect(swap(rigOf(id), 'lens', 'fd50').id).toBe('trix');
});

it('explains incompatible stages and offers the nearest valid rig', () => {
  const instant = swap(rigOf('portra'), 'stock', 'instant');
  expect(instant.blocked.map(i => i.message).join()).toMatch(/instant camera/);
  expect(instant.fix).toEqual({lens: 'sx116', body: 'sx70', stock: 'instant', reader: 'print'});

  const imax = swap(rigOf('imax_500t_50'), 'stock', 'portra');
  expect(imax.blocked[0]!.message).toMatch(/65 mm motion-picture/);
  expect(imax.fix?.stock).toBe('portra');
  expect(valid(imax.fix!)).toBe(true);

  const mount = swap(rigOf('portra'), 'lens', 'imax80');
  expect(mount.blocked[0]!.message).toMatch(/IMAX mount/);
  expect(mount.fix?.body).toBe('imax65');

  const lab = swap(rigOf('portra_lab'), 'stock', 'ektar');
  expect(lab.blocked[0]!.slot).toBe('reader');
  expect(lab.fix).toEqual({lens: 'fd50', body: 'ae1', stock: 'ektar', reader: 'scan'});

  // Instax needs an Instax body; the nearest rig keeps the film and swaps the camera.
  const instax = swap(rigOf('instant'), 'stock', 'instax_mini');
  expect(instax.blocked[0]!.message).toMatch(/Instax Mini instant film.*Instax Mini 12/);
  expect(instax.fix).toEqual({lens: 'instax_mini_60', body: 'instax_mini12', stock: 'instax_mini', reader: 'print'});
  expect(rigOf('instax_mini')).toEqual(instax.fix);
  // Leaky bodies take ordinary roll film.
  expect(valid({lens: 'holga_60', body: 'holga', stock: 'portra', reader: 'scan'})).toBe(true);
});

it('keeps IMAX calibrations with the IMAX body only', () => {
  expect(filmDevice('imax_500t_50').stock.times).toEqual(filmDevice(rigId({...rigOf('imax_500t_50'), lens: 'imax80'})).stock.times);
  expect(filmDevice('vision3_500t_remjet').stock.times).not.toEqual(filmDevice('imax_500t_50').stock.times);
});

it('lists every library part with searchable facets', () => {
  const items = catalogue();
  expect(items.filter(i => i.slot === 'stock').length).toBeGreaterThan(50);
  expect(items.find(i => i.id === 'vision3_500t_remjet')!.tags.join(' ')).toMatch(/tungsten.*cine/);
  expect(items.find(i => i.id === 'velvia_50')!.maker).toBe('Fujifilm');
  expect(items.find(i => i.id === 'imax30')!.focal).toBe(30);
});

it('falls back from a damaged or incompatible link', () => {
  expect(normaliseFilm('portra')).toBe('portra');
  expect(normaliseFilm('rig:fd50.ae1.trix.lab2011')).toBe('trix');
  expect(normaliseFilm('rig:nope.ae1.trix.scan')).toBe('trix');
  expect(normaliseFilm('rig:garbage')).toBe('portra');
  expect(normaliseFilm('rig:fd50.ae1.velvia_50.scan')).toBe('velvia_50');
});

it('defaults fresh grain per exposure on cine bodies only', () => {
  expect(item('body','imax65').grainPerExposure).toBe(true);
  expect(item('body','ae1').grainPerExposure).toBe(false);
});
