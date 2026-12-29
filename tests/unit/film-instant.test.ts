import {it, expect} from 'vitest';
import {createHash} from 'node:crypto';
import instantData from '../../data/parts/instant.json';
import hardware from '../../data/parts/cameras.json';
import {filmDevice, library, stockOptions, type FilmId, type Hardware, type Medium} from '../../src/photometric/film/device';
import {catalogue, check, rigId, rigOf} from '../../src/photometric/film/rig';
import {developAt, development, effectiveAge, transferSigma, filmParameters, transfer, type FilmFrame} from '../../src/photometric/film/parameters';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import leakShader from '../../src/shaders/photometric/leak.wgsl?raw';
import {ejectionTransmission, instantParameters, leakFamilies} from '../../src/photometric/film/instant';

const frame = (id: FilmId, extra: Partial<FilmFrame> = {}): FilmFrame => ({id, cdPerUnit:2, skyCd:.001, seconds:1/125,
  fNumber:Math.max(8, filmDevice(id).lens.fRange![0]!), automatic:false, tracking:false, crop:1, frame:3, ...extra});

it('keeps sealed roll-film bodies bit-identical to the audited parameters', () => {
  // SHA-1 of filmParameters, renewed when Portra got an aim of its own in the last place of row 469. With the .6 it had before, it is the one of before: no other cell changed.
  const d = filmParameters({...frame('portra'),program:'Av',automatic:true} as FilmFrame,640,480);
  expect(createHash('sha1').update(Buffer.from(d.buffer)).digest('hex').slice(0,12)).toBe(BASE_PORTRA);
  d[4*469+3] = .6; expect(createHash('sha1').update(Buffer.from(d.buffer)).digest('hex').slice(0,12)).toBe('c76d692c8716');
  for (const id of ['portra','trix','cinestill','ektar','velvia_50'] as FilmId[]) {
    // The leak flag gates both dispatches in FilmPass.encode.
    expect(instantParameters(frame(id))[0], id).toBe(0);
    expect(instantParameters(frame(id))[7], id).toBe(0);
  }
});
const BASE_PORTRA = '0129ee18a6c1';

it('leaves roll-film parameters untouched by the instant and leak controls', () => {
  // Invariant behind the pinned hash above (re-pin it if portra's data changes).
  for (const id of ['portra','trix','velvia_50'] as FilmId[]) {
    const base = filmParameters(frame(id),640,480);
    const extra = filmParameters(frame(id,{leak:0,spread:3,presentation:'print',temperatureC:30}),640,480);
    expect(extra, id).toEqual(base);
  }
});

it('keeps roll handling and radiation out of instant chemistry, including recovered negatives', () => {
  for (const id of ['instant','fp100c_negative'] as const) {
    const aged = frame(id,{ageYears:4,storageC:30});
    const clean = filmParameters(aged,640,480);
    expect(filmParameters({...aged,doseMRPerYear:300,dust:1,frameNumber:1,pressureMarks:1},640,480)).toEqual(clean);
    expect([...clean.slice(985*4,989*4)]).toEqual(Array(16).fill(0));
    expect(clean[1020*4]! > 0).toBe(id === 'instant');
  }
  const chemistry = filmDevice('instant').stock.instant!;
  expect(effectiveAge({ageYears:4,storageC:30},{...chemistry,storageEa:0})).toBe(4);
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
    const early = transfer(21,0.05,id), late = transfer(21,600,id);
    expect(late[1]!, id).toBeGreaterThan(early[1]!);
    expect(late.every(Number.isFinite), id).toBe(true);
    // Fully developed (or pulled on time) at 21 °C on nominal reagent is
    // the fitted H&D curve, with no veil left.
    const done = transfer(21,undefined,id);
    for (const f of done.slice(0,3)) expect(f, id).toBeCloseTo(1,9);
    expect(done[3], id).toBe(0);
  }
  // Instax AF3-076E time-density: ~49 % at 1 min, ~89 % at 3 min (magenta).
  expect(transfer(21,1,'instax_mini')[1]).toBeCloseTo(.49,1);
  expect(transfer(21,3,'instax_mini')[1]).toBeCloseTo(.89,1);
  // Polaroid B.V. is still developing at 5 min, unlike Time-Zero.
  expect(transfer(21,5,'polaroid_bv_color_600')[1]).toBeLessThan(.8);
  expect(transfer(21,5,'time_zero')[1]).toBeGreaterThan(.93);
});

it('follows CHEMISTRY.md: pH clock, veil sigmoid, Instax order, hot 600 loss', () => {
  // θ → a·π/2: development self-terminates.
  const d = development(21,undefined,'polaroid_600');
  const late = developAt({...d, t: 1e7}).fraction, never = developAt(d).fraction;
  never.forEach((f,c) => expect(late[c]!).toBeCloseTo(f,4));
  // 600 at 35 °C: the clock cuts red -7 %, magenta -6 %, yellow -4 %
  // (§4.4); the jointly fitted residual yield stays below 0.5 %/°C.
  const hot = development(35,undefined,'polaroid_600');
  const clock = developAt({...hot, yieldT: [1,1,1]}).fraction;
  [0.928,0.94,0.96].forEach((f,c) => expect(clock[c]!).toBeCloseTo(f,2));
  for (const y of filmDevice('polaroid_600').stock.instant!.tempYield) expect(Math.abs(y)).toBeLessThan(.005);
  // PX 680 veil: blue clears first; half the veil left at its half-times.
  const px = development(21,undefined,'impossible_px680_color_protection');
  [405,285,135].forEach((half,c) => {
    const v = developAt({...px, t: half}).veil[c]!;
    expect(v/px.veil[c]!).toBeCloseTo(.5,6);
  });
  // Instax: no veil, cyan arrives first, then magenta, then yellow.
  const instax = developAt(development(21,1,'instax_mini'));
  expect(instax.veil.every(v => v === 0)).toBe(true);
  expect(instax.fraction[0]!).toBeGreaterThan(instax.fraction[1]!);
  expect(instax.fraction[1]!).toBeGreaterThan(instax.fraction[2]!);
  // Thin reagent clears its veil sooner.
  const mid = development(21,4,'polaroid_bv_color_600');
  expect(developAt(mid,.6).veil[0]!).toBeLessThan(developAt(mid,1).veil[0]!);
  // Peel-apart: on-time pull is the curve; a short pull leaves cyan short.
  const short = transfer(21,0.25,'polacolor_669');
  expect(short[0]!).toBeLessThan(short[2]!);
  // Dye transfer blur: the Gaussian shares the T-600 MTF50 (2.45 lp/mm by the sheet).
  const sigma = transferSigma(filmDevice('polaroid_600').stock.instant!.transferUm!)/1000;
  const f50 = Math.sqrt(Math.LN2/2)/(Math.PI*sigma);
  expect(f50).toBeGreaterThan(2.2); expect(f50).toBeLessThan(2.6);
  expect((1+(2*Math.PI*f50*.083)**2)**-.77).toBeCloseTo(.5,6);
  // Corp opacifier keeps ejection fog far below an early Impossible's.
  const fog = (id: FilmId) => ejectionTransmission(frame(id,{}));
  expect(fog('impossible_px70_color_ff')).toBeGreaterThan(1e3*fog('polaroid_600'));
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

it('fogs a print by the second of its ejection, however long the shutter was open', () => {
  // Counted through a 25 hour exposure, the ejection made every long print white.
  expect(leakFamilies.indexOf('ejection')).toBe(6);
  const from = leakShader.indexOf('fn leak_seconds'), run = (family: number, waits: number, effective: number) => {
    const out = new Float32Array(1);
    new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage,read_write> out: array<f32>;
      ${leakShader.slice(from, leakShader.indexOf('\n', from))}
      @compute @workgroup_size(1) fn main() { out[0] = leak_seconds(${family}, ${waits.toFixed(3)}, ${effective.toFixed(3)}); }`)).dispatchWorkgroups('main', 1, { 0: [out] });
    return out[0];
  };
  expect(run(6, 1, 9192)).toBe(1); expect(run(0, 2, 9192)).toBe(9194);
});
