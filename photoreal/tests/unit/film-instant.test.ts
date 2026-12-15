import {it, expect} from 'vitest';
import {createHash} from 'node:crypto';
import instantData from '../../data/parts/instant.json';
import hardware from '../../data/parts/cameras.json';
import {filmDevice, library, stockOptions, type FilmId, type Hardware, type Medium} from '../../src/photometric/film/device';
import {catalogue, check, rigId, rigOf} from '../../src/photometric/film/rig';
import {effectiveAge, filmParameters, transfer, type FilmFrame} from '../../src/photometric/film/parameters';
import {instantParameters, leakFamilies} from '../../src/photometric/film/instant';

const frame = (id: FilmId, extra: Partial<FilmFrame> = {}): FilmFrame => ({id, cdPerUnit:2, skyCd:.001, seconds:1/125,
  fNumber:Math.max(8, filmDevice(id).lens.fRange![0]!), automatic:false, tracking:false, crop:1, frame:3, ...extra});

it('keeps sealed roll-film bodies bit-identical to the pre-leak parameters', () => {
  // SHA-1 of filmParameters on feat ad2d5e38 (film-stocks merged; no instant or leak code).
  const d = filmParameters({...frame('portra'),program:'Av',automatic:true} as FilmFrame,640,480);
  expect(createHash('sha1').update(Buffer.from(d.buffer)).digest('hex').slice(0,12)).toBe(BASE_PORTRA);
  for (const id of ['portra','trix','cinestill','ektar','velvia_50'] as FilmId[]) {
    // The leak flag gates both dispatches in FilmPass.encode.
    expect(instantParameters(frame(id))[0], id).toBe(0);
    expect(instantParameters(frame(id))[7], id).toBe(0);
  }
});
const BASE_PORTRA = 'a1211534df9a';

it('leaves roll-film parameters untouched by the instant and leak controls', () => {
  // Invariant behind the pinned hash above (re-pin it if portra's data changes).
  for (const id of ['portra','trix','velvia_50'] as FilmId[]) {
    const base = filmParameters(frame(id),640,480);
    const extra = filmParameters(frame(id,{leak:0,spread:3,ageYears:5,presentation:'print',temperatureC:30}),640,480);
    expect(extra, id).toEqual(base);
  }
});

it('gives every instant type picker metadata and selectable cameras', () => {
  const stocks = library.filter(p => (p as Medium).instant || ['polaroid_665_negative','polaroid_55_negative','fp100c_negative'].includes(p.id)) as Medium[];
  expect(stocks.length).toBeGreaterThanOrEqual(38);
  for (const stock of stocks) {
    for (const key of ['label','maker','era','format','type','frame'] as const) expect(stock[key], stock.id+' '+key).toBeTruthy();
    const item = catalogue().find(i => i.slot === 'stock' && i.id === stock.id)!;
    expect(item.formats!.length, stock.id).toBeGreaterThan(0);
    expect(stock.cameras!.length, stock.id).toBeGreaterThan(0);
    // Every listed camera is a valid rig through the picker rules and the compiler.
    for (const id of stock.cameras!) {
      const body = library.find(p => p.id === id) as Hardware;
      const rig = {lens: body.lens!, body: id, stock: stock.id, reader: stock.impl === 'instant_diffusion_transfer' ? 'print' : 'scan'};
      expect(check(rig).filter(i => !i.note), stock.id+'@'+id).toEqual([]);
      expect(() => filmDevice(rigId(rig)), stock.id+'@'+id).not.toThrow();
    }
    // The stock's default camera is its named device.
    expect(rigOf(stock.id as FilmId).body, stock.id).toBe(stock.cameras![0]);
  }
  // Reclaimed negatives are scanned transmissions in bulb bodies.
  for (const id of ['polaroid_665_negative','polaroid_55_negative','fp100c_negative'] as FilmId[]) {
    const d = filmDevice(id);
    expect(d.reflection).toBe(false);
    expect(d.body.bulb).toBe(true);
  }
  expect(Object.values(stockOptions)).toContain('polaroid_600');
});

it('reads all diffusion-transfer kinetics from data, with no per-stock code', () => {
  for (const id of Object.keys(instantData.stocks) as FilmId[]) {
    if (!filmDevice(id).reflection) continue;
    const early = transfer(21,0.05,id), late = transfer(21,120,id);
    expect(late[1]!, id).toBeGreaterThan(early[1]!);
    expect(late[3]!, id).toBeLessThan(.02);
    expect(late.every(Number.isFinite), id).toBe(true);
  }
  // Instax AF3-076E time-density: ~49 % at 1 min, ~89 % at 3 min.
  expect(transfer(21,1,'instax_mini')[1]).toBeCloseTo(.49,1);
  expect(transfer(21,3,'instax_mini')[1]).toBeCloseTo(.88,1);
  // Polaroid B.V. is still developing at 5 min, unlike Time-Zero.
  expect(transfer(21,5,'polaroid_bv_color_600')[1]).toBeLessThan(.8);
  expect(transfer(21,5,'time_zero')[1]).toBeGreaterThan(.99);
});

it('moves cold Corp prints denser and cold B.V. prints lighter, per layer', () => {
  const gain = (id: FilmId, t: number) => filmParameters(frame(id,{temperatureC:t}),400,400).slice(48,51);
  const corp = gain('polaroid_600',13), bv = gain('polaroid_bv_color_600',13);
  expect(corp[0]!).toBeLessThan(1);  // less exposure reaches the red record: denser cyan
  expect(bv[0]!).toBeGreaterThan(1);
  expect(corp[0]!).toBeLessThan(corp[2]!); // bluer
  expect(gain('polaroid_600',21)[0]).toBeCloseTo(1,6);
});

const HOLGA = 'rig:holga_60.holga.portra.scan' as FilmId;
const AGED = (stock: string) => `rig:fd50.ae1_aged.${stock}.scan` as FilmId;

it('draws leaks and pod spread deterministically per exposure seed', () => {
  const a = instantParameters(frame(HOLGA));
  expect(a).toEqual(instantParameters(frame(HOLGA)));
  expect(a[0]).toBe(1);
  expect(instantParameters(frame(HOLGA,{leak:0}))[0]).toBe(0);
  expect(instantParameters(frame(HOLGA,{frame:4}))[3]).toBe(4);
  for (const style of leakFamilies) expect(() => instantParameters(frame('trix',{leak:1,leakStyle:style}))).not.toThrow();
  expect(() => instantParameters(frame('trix',{leak:1,leakStyle:'sunroof'}))).toThrow();
  // Leak colour: base-side stray light is red-heavy on colour negative, grey on silver.
  const colour = instantParameters(frame(AGED('portra'))).slice(12,15);
  expect(colour[0]!).toBeGreaterThan(colour[1]!);
  expect(colour[1]!).toBeGreaterThan(colour[2]!);
  const grey = instantParameters(frame(AGED('trix'))).slice(12,15);
  expect(grey[0]).toBeCloseTo(grey[2]!,6);
  // Ejection fog is attenuated by the opacifier: weaker opacifier, more fog.
  const fog = (id: FilmId) => instantParameters(frame(id))[9]!;
  expect(fog('impossible_px70_color_ff')).toBeGreaterThan(10*fog('polaroid_600'));
  // Aging dries the reagent: a later front, faded dyes.
  const old = instantParameters(frame('polaroid_600',{ageYears:10}));
  expect(old[36]!).toBeGreaterThan(instantParameters(frame('polaroid_600'))[36]!);
  expect(old[48]!).toBeLessThan(1);
});

it('declares every camera body with a lens and keeps physical apertures', () => {
  const ids = new Set(hardware.map(p=>p.id));
  for (const part of hardware as {id:string;kind:string;lens?:string;params?:{fRange?:number[]}}[]) {
    if (part.lens) expect(ids.has(part.lens), part.id).toBe(true);
    if (part.kind==='optics') expect(part.params!.fRange![0]!).toBeGreaterThanOrEqual(1);
  }
});

it('ages with storage heat and exposes each spread defect as a seeded control', () => {
  expect(effectiveAge({ageYears:5,storageC:31})).toBeCloseTo(10,0);
  expect(effectiveAge({ageYears:5})).toBeCloseTo(5,6);
  const id = 'impossible_px70_color_ff' as FilmId;
  const base = instantParameters(frame(id));
  expect(instantParameters(frame(id))).toEqual(base);
  // Each control scales its own row only.
  const none = instantParameters(frame(id,{defects:{roller:0,gaps:0,streak:0,bubbles:0,crystals:0}}));
  expect(none[9*4+2]).toBe(0); expect(none[7*4+3]).toBe(0); expect(none[10*4]).toBe(0);
  expect(none[9*4]).toBe(0);
  // An uneven pull streaks peel-apart prints; aging dries the pod into mottle and slows the film.
  const pulled = instantParameters(frame('fp100c' as FilmId,{pullSpeed:3}));
  expect(pulled[7*4+3]!).toBeGreaterThan(instantParameters(frame('fp100c' as FilmId))[7*4+3]!);
  expect(instantParameters(frame(id,{ageYears:10}))[22*4+2]!).toBeGreaterThan(base[22*4+2]!);
});

it('sizes large-format prints, grain and view from the format', () => {
  // The same 640 px view spans more film on bigger formats: coarser pitch,
  // so grain and dye bloom (fixed in µm) are finer relative to the frame.
  const pitch = (id: FilmId) => filmParameters(frame(id),640,480)[0*4+2]!;
  const p45 = pitch('polacolor_59' as FilmId), p810 = pitch('polacolor_809' as FilmId), p2024 = pitch('polacolor_20x24' as FilmId);
  expect(p810/p45).toBeCloseTo(241/114,1);
  expect(p2024).toBeGreaterThan(2*p810);
  // Real lenses per format: a 300 mm lens is long on 4×5 and normal on 8×10.
  const fov = (id: FilmId) => { const {lens, body} = filmDevice(id); return 2*Math.atan(body.formatMm![0]!/2/lens.focalMm!); };
  expect(fov(rigId({lens:'lf_300',body:'lf_545',stock:'polacolor_59',reader:'print'}))).toBeLessThan(fov(rigId({lens:'lf_300',body:'lf_8x10',stock:'polacolor_809',reader:'print'})));
  // Each 4×5 emulsion sold as 55x pack fits the 550 holder as well as the 545.
  expect(check({lens:'lf_150',body:'lf_550',stock:'polacolor_59',reader:'print'}).filter(i=>!i.note)).toEqual([]);
  expect(check({lens:'lf_150',body:'lf_550',stock:'polaroid_57',reader:'print'}).filter(i=>!i.note)).not.toEqual([]);
});
