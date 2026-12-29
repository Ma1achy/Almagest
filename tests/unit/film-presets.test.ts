import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {it, expect} from 'vitest';
import documents from '../../data/devices/film.json';
import {imaxDocuments} from '../../data/devices/imax';
import {filmDevice, stockOptions, trackedSeconds, type FilmId} from '../../src/photometric/film/device';
import {aimOf, filmParameters} from '../../src/photometric/film/parameters';
import {filmCamera} from '../../src/photometric/film/camera';
import {compileBandLut} from '../../src/photometric/spectra';
import {makeDefaultObs} from '../../src/session/defaults';
import {defaultCamera} from '../../src/core/camera';

// Frozen at 4054b87b, before stages became swappable. Every named device
// must reach the GPU with the same parameter block, band LUT and framing.
const golden = new URL('./film-presets.golden.json', import.meta.url);
const ids = [...documents.map(d => d.id), ...imaxDocuments.map(d => d.id), 'cinestill_print',
  ...Object.values(stockOptions)] as FilmId[];
const AIM = 4 * 469 + 3;
const hash = (a: ArrayBufferView) =>
  createHash('sha256').update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);

function fingerprint(id: FilmId) {
  const {lens, body, stock} = filmDevice(id);
  const frames = [
    {automatic: true, program: 'Auto' as const, tracking: true, seconds: trackedSeconds(id), fNumber: lens.fRange![0]!},
    {automatic: false, tracking: false, seconds: 1/60, fNumber: lens.fRange![1]!, temperatureC: 30, developmentMin: 4},
  ].map(f => {
    const p = filmParameters({id, cdPerUnit: 2e-4, skyCd: 3e-3, crop: 1, frame: 7, stackCount: 1, ...f}, 320, 200);
    // Each stock's own aim (film/aims.json) came after the freeze. With the one for all of that time in its place, everything else is as it was.
    expect(p[AIM], id).toBe(Math.fround(aimOf(stock)));
    p[AIM] = stock.impl === 'photochemical_reversal' ? 1.6 : .6;
    return hash(p);
  });
  const camera = filmCamera({...defaultCamera(), width: 320, height: 200}, id, 1);
  const lut = compileBandLut({...makeDefaultObs(), filmDevice: id}, false).lut;
  return {stock: stock.id, focal: lens.focalMm, format: body.formatMm, frames, tracked: trackedSeconds(id),
    fov: Number(camera.fovYDeg!.toPrecision(12)), lut: hash(lut)};
}

it('renders every named film device exactly as before', () => {
  const now = Object.fromEntries(ids.map(id => [id, fingerprint(id)]));
  if (!existsSync(golden) || process.env.FILM_GOLDEN === 'write') writeFileSync(golden, JSON.stringify(now, null, 1) + '\n');
  const frozen = JSON.parse(readFileSync(golden, 'utf8'));
  expect(Object.keys(now).sort()).toEqual(Object.keys(frozen).sort());
  for (const id of ids) expect(now[id], id).toEqual(frozen[id]);
});

it('selects the nearest available aperture by exposure difference', async () => {
  const {filmStop} = await import('../../src/photometric/film/device');
  const go = filmDevice('polaroid_go_color' as FilmId).lens;
  expect(go.stops).toEqual([12,52]);
  expect(filmStop(go,24)).toBe(12);
  expect(filmStop(go,26)).toBe(52);
  expect(filmStop({stops:[11,16,22]},14)).toBe(16);
  expect(filmStop({},5.6)).toBe(5.6);
});

it('bypasses discrete stops in both the exposure and meter when optics are unlocked', () => {
  const parameters = (unlockOptics: boolean) => filmParameters({
    id: 'polaroid_go_color' as FilmId, unlockOptics, fNumber: 24, seconds: 1/60,
    automatic: true, tracking: false, cdPerUnit: 2e-4, skyCd: 3e-3, crop: 1, frame: 7, stackCount: 1,
  }, 320, 200);
  const locked = parameters(false), unlocked = parameters(true);
  expect(locked[2 * 4]).toBe(12);
  expect(unlocked[2 * 4]).toBe(24);
  expect(Array.from(locked.slice(989 * 4, 990 * 4))).toEqual([2, 12, 52, 0]);
  expect(unlocked[989 * 4]).toBe(0);
});

it('accepts roll film in a programmed LC-A without bulb and uses the two Holga stops',()=>{
  const camera=filmDevice('rig:lca_32.lca.trix.scan');
  expect(camera.reflection).toBe(false);
  expect(camera.body).toMatchObject({bulb:false,shutterS:[1/500,2]});
  expect(filmDevice('rig:holga_60.holga.trix.scan').lens.stops).toEqual([8,11]);
});
